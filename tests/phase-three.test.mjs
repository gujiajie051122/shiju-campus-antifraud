import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewSamples} from '../scripts/review-samples.mjs';
import {validateContextSelection,reportFactors} from '../lib/reflection-context.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';
import {lessons} from '../lib/learning.ts';
import {conversationMoment,progressFor,alternatives,saveAnswer} from '../lib/review-journey.ts';
import {tracks,practiceRows,trainingOptions} from '../lib/coaching-plan.ts';
import {describeBranch,forkRun} from '../lib/story-branches.ts';
import {persistJobReflection,JOB_HISTORY_KEY} from '../lib/job-history.ts';
import {persistTradeReflection,tradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
import {jobReviewInput} from '../lib/job-reflection.ts';
import {finishJob,makeJobRun,jobEvent} from '../lib/job-workshop.ts';
import {finishTrade,newTradeRun,tradeHistoryKey} from '../lib/trade-simulation.ts';

const samples=reviewSamples();
for(const [index,{run,body,context,basis,messages}] of samples.entries()){
 const name=['job','interview','delivery','refund'][index];
 test(name+' | 4 turns, grounded recommendations, local-only quotes and model allowlist',async()=>{
  const first=context.training[0].id,focusIds=[context.candidates[0].id];
  const selection={focusIds,factorId:'insufficient',trainingId:first};
  const moment=conversationMoment(run,first);
  assert.ok(moment&&messages[moment.round-1]===moment.quote);
  assert.ok(moment.reply);
  const input=body.jobInput??body.tradeInput;
  assert.equal(validateContextSelection({...selection,trainingId:'invented'},context),null);
  assert.equal(validateContextSelection({...selection,reasonFeedback:{focusId:context.reason.focuses[0].id,quote:'虚构理由'}},context),null);
  let wire;
  const call=async s=>analyzeReflectionContext(input,context,{base:'https://model.example/v1',key:'test',model:'test',format:'json'},undefined,async(_,init)=>{
   wire=init.body;return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(s)}}]});
  });
  assert.deepEqual(await call(selection),{engine:'model',...selection});
  // A canonical promise label can itself be a valid user utterance.
  // Replace every raw chat line and verify that the sent data is identical.
  const changed=structuredClone(run);
  for(const l of changed.logs??changed.messages){
   if(l.role||l.action==='user'||l.action==='actor')l.text='仅本机保留-'+l.id;
  }
  const summary=changed.logs?jobReviewInput(changed):tradeReviewInput(changed);
  assert.deepEqual(summary,input);
  assert.ok(!wire.includes(run.id)&&!wire.includes(messages[2]));
  assert.doesNotMatch(wire,/仅本机保留/);
  assert.match(wire,/trainingId/);
  assert.equal((await call({...selection,trainingId:'other'})).trainingId,undefined);
  assert.equal((await analyzeReflectionContext(input,context,null)).engine,'rules');
 });
 test(name+' | alternate ending uses same rules as a fresh decision and leaves source intact',()=>{
  const before=JSON.stringify(run),paths=alternatives(run);
  assert.ok(paths.length);
  const actions=[['pause','continue','exit','report'],['pause','continue','exit','report'],['pause','deliver','stop'],['contactSupport','waitRefund']][index];
  for(const action of actions){
   if(action===(run.decision.action??run.decision))continue;
   const retry=forkRun(run,0);
   const fresh=run.logs?finishJob(retry,action,run.rationale,run.finding,run.basis):finishTrade(retry,{...run.decision,action});
   const real=describeBranch(fresh);
   assert.deepEqual(paths.find(p=>p.action===real.action),real);
   assert.equal(progressFor(fresh,[run]).count,1);
   assert.equal(progressFor(fresh,[run]).repeated.length,0);
  }
  assert.equal(before,JSON.stringify(run));
 });
 test(name+' | retest only new questions, persist both topic answers with earlier AI feedback',()=>{
  const key=run.logs?JOB_HISTORY_KEY:tradeHistoryKey;
  const data={[key]:JSON.stringify({version:1,runs:[run]})};
  const storage={getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=v};
  const persist=run.logs?persistJobReflection:persistTradeReflection;
  const at=new Date().toISOString();
  let record={basis,createdAt:at,feedback:{status:'reject',note:'我的补充',at},selection:{engine:'model',focusIds:[context.candidates[0].id],factorId:'insufficient',trainingId:context.training[0].id},practice:[]};
  for(const {id} of context.training){
   const [one,two]=practiceRows(id,[]);
   assert.equal(saveAnswer(record,basis,context,id,two.item.id,0),undefined);
   assert.equal(saveAnswer(record,basis,context,id,one.item.id,9),undefined);
   record=saveAnswer(record,basis,context,id,one.item.id,(one.item.correct+1)%3);
   assert.equal(saveAnswer(record,basis,context,id,one.item.id,one.item.correct),undefined);
   record=saveAnswer(record,basis,context,id,two.item.id,two.item.correct);
   persist(storage,run.id,record);
   record=JSON.parse(data[key]).runs[0].reflection;
   assert.deepEqual(practiceRows(id,record.practice).map(r=>r.correct),[false,true]);
   assert.equal(record.feedback.note,'我的补充');
   assert.equal(record.selection.engine,'model');
  }
  assert.throws(()=>persist(storage,run.id,{...record,basis:'stale'}));
 });
}
test('14 distinct exercises have a working course, solution and explanation',()=>{
 const ids=new Set();
 for(const [id,track] of Object.entries(tracks)){
  assert.ok(lessons.some(l=>l.id===track.lesson));
  for(const {item} of practiceRows(id,[])){
   assert.ok(item.options[item.correct]&&item.explanation);
   ids.add(item.id);
  }
 }
 assert.equal(ids.size,14);
});
test('independent comparison filters future, replayed, unfinished and other scenarios',()=>{
 const older=finishJob(makeJobRun('learning'),'pause');
 older.logs.at(-1).at='2020-01-01T00:00:00Z';
 const later=structuredClone(older);later.id='future';later.logs.at(-1).at='2099-01-01T00:00:00Z';
 const retry=finishJob(forkRun(older,0),'exit');retry.logs.at(-1).at='2021-01-01T00:00:00Z';
 const run=samples[0].run;
 const result=progressFor(run,[later,retry,older,makeJobRun('learning'),run,...samples.slice(1).map(s=>s.run)]);
 assert.equal(result.count,1);
 assert.deepEqual(result.repeated.map(c=>c.label),['授权名单']);
 assert.equal(result.rows[0].delta,'本轮补查');
 assert.equal(progressFor(samples[2].run,[]).rows[0].cited,false);
 assert.match(samples[2].context.training[0].why,/引用了买家截图/);
 assert.equal(samples[3].context.hypotheses.length,0);
});
test('projections and plans cannot disclose unseen payment or refund facts',()=>{
 for(const scenario of [undefined,'refund']){
  const run=finishTrade(newTradeRun(undefined,scenario),{action:scenario?'waitRefund':'deliver',finding:'unknown',reason:''});
  const changed=scenario?{...run,refundStatus:'notRequested'}:{...run,payment:'paid'};
  assert.deepEqual(trainingOptions(tradeReviewInput(run)),trainingOptions(tradeReviewInput(changed)));
  assert.deepEqual(alternatives(run),alternatives(changed));
 }
});
test('no fabricated quote when only the other side mentions a topic',()=>{
 const run=jobEvent(jobEvent(makeJobRun('learning'),'user','我再考虑一下'),'actor','还要培训费');
 assert.equal(conversationMoment(run,'fee'),undefined);
 assert.equal(trainingOptions(jobReviewInput(finishJob(run,'pause'))).length,2);
});

test('repeated unsupported findings and subsequent correction are distinguished',()=>{
 const old=structuredClone(samples[2].run);
 old.completedAt='2020-01-02T00:00:00Z';old.id='old';const run=samples[2].run;
 assert.match(progressFor(run,[old]).note,/有 2 次/);
 const corrected={...run,decision:{...run.decision,finding:'unpaid',action:'pause',basis:'order'}};
 const result=progressFor(corrected,[old]);
 assert.match(result.note,/这次提交的判断有材料支持/);
 assert.equal(result.rows[0].delta,'本轮补引');
 assert.equal(progressFor({...corrected,orderViewed:false},[old]).note,'');
});
test('a quoted pitch, sarcasm and denials cannot supply a personal motivation',()=>{
 for(const text of ['买家说“就这一个，名额要没了，赶紧啊”。','我没受时间压力影响','难道有头衔，我就要相信老师吗？','如果是朋友转发，我也不信']){
  assert.deepEqual(reportFactors({id:'reason',text}),[]);
 }
 assert.equal(reportFactors({id:'reason',text:'我担心错过名额，虽然还没核实。'})[0].id,'time');
});

test('a stated preference after a contrast takes priority over a source merely viewed',async()=>{
 for(const [text,guess,expected] of [
  ['我看了订单，但我更相信买家发的付款截图。','trade-platform','trade-buyer'],
  ['对方把截图发我了，不过我还是以本人订单为准。','trade-buyer','trade-platform'],
  ['我看过订单，但我不相信买家截图。','trade-platform','trade-platform']
 ]){
  const input=tradeReviewInput({...samples[2].run,decision:{...samples[2].run.decision,reason:text}});
  const context=tradeReflectionContext(input);
  const raw={focusIds:[context.candidates[0].id],factorId:'insufficient',trainingId:'receipt',reasonFeedback:{focusId:guess,quote:text}};
  const answer=await analyzeReflectionContext(input,context,{base:'https://model.example/v1',key:'test',model:'test',format:'json'},undefined,
   async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(raw)}}]}));
  assert.equal(answer.reasonFeedback.focusId,expected);
  assert.ok(text.includes(answer.reasonFeedback.quote));
 }
});

test('denying pressure excludes it from the prompt and prevents an unsupported reason citation',async()=>{
 const {body,context}=samples[3];let payload;
 const raw={focusIds:[context.candidates[0].id],factorId:'insufficient',trainingId:'refund',reasonFeedback:{focusId:'trade-pressure',quote:'我没被催促影响'}};
 const result=await analyzeReflectionContext(body.tradeInput,context,{base:'https://model.example/v1',key:'test',model:'test',format:'json'},undefined,
  async(_,init)=>{payload=JSON.parse(JSON.parse(init.body).messages[1].content);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(raw)}}]});});
 assert.ok(!payload.reasonFocuses.some(f=>f.id==='trade-pressure'));
 assert.equal(result.reasonFeedback,undefined);
 assert.equal(result.trainingId,'refund');
});
