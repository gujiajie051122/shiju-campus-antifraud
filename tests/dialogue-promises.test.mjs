import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,finishJob,jobEvent,isJobRun} from '../lib/job-workshop.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {jobChatInput,jobTurnReply} from '../lib/job-conversation.ts';
import {parseJobChat} from '../lib/job-dialogue.ts';
import {jobReviewInput,jobReflectionContext,parseJobReviewInput} from '../lib/job-reflection.ts';
import {tradeReviewInput,tradeReflectionContext,parseTradeReviewInput} from '../lib/trade-reflection.ts';
import {tradeOutcome,newTradeRun,viewTradeEvidence,finishTrade,readTradeHistory} from '../lib/trade-simulation.ts';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {withTradeSupport} from '../lib/trade-story.ts';
import {respondToEpisode,episodeResult,openEpisode,respondToFreeChat} from '../lib/practice-episodes.ts';
import {holds,validPromises} from '../lib/dialogue-promises.ts';
import {scenarioRecords} from '../lib/scenario-records.ts';
const job=()=>makeJobRun('learning'),interview=()=>makeJobRun('authorized'),book=()=>newTradeRun('unpaid'),refund=()=>newTradeRun(undefined,'refund');
const say=(run,text)=>{const next=respondToEpisode(run,text);assert.ok(next,text);return next};
const last=r=>(r.logs??r.messages).at(-1).text;
const restore=r=>{const copy=JSON.parse(JSON.stringify(r));if(r.logs)assert.ok(isJobRun(copy));else assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[copy]}))[0],copy);return copy};
const decide=r=>finishTrade(viewTradeEvidence(r,'order'),{action:'deliver',finding:'paid',basis:'order',reason:''});
for(const [create,line,key] of [
 [job,'我不交培训费','fee'],[job,'我先核实岗位来源再报名','source'],
 [interview,'只走公开邮箱','channel'],[interview,'等书面确认再决定','terms'],
 [book,'咱们当面验完书再交接','inspect'],[book,'书只交给你本人','owner'],
 [refund,'我不私下转账','original'],[refund,'先问平台客服再决定','support']
]){
 test(key+' is voluntary, persists outside the recent chat, and is summarized without raw text',()=>{
  const run=create();
  for(const s of ['如果'+line+'怎么办','“'+line+'”','我没说'+line,'不是说'+line,'难道'+line+'吗','他说'+line,line+'？','我可没说过'+line])assert.equal(respondToEpisode(run,s),undefined,s);
  let updated=restore(say(run,line));
  assert.equal(holds(updated.promises,key),true);
  const why=say(updated,'为什么？');
  assert.notEqual(last(updated),last(why));
  for(let i=0;i<32;i++){
   if(run.logs)updated=jobEvent(updated,i%2?'actor':'user','不外传'+i);
   else updated={...updated,messages:[...updated.messages,{id:String(i),role:i%2?'buyer':'seller',text:'不外传'+i}]};
  }
  const again=say(restore(updated),'还记得我的条件吗？');
  assert.deepEqual(again.promises,updated.promises);
  const end=run.logs?finishJob(again,'pause'):finishTrade(again,{action:run.scenario?'contactSupport':'pause',finding:'unknown',reason:''});
  const input=run.logs?jobReviewInput(end):tradeReviewInput(end);
  assert.deepEqual((run.logs?parseJobReviewInput:parseTradeReviewInput)(input),input);
  const context=(run.logs?jobReflectionContext:tradeReflectionContext)(input);
  assert.ok(context.candidates.some(x=>x.id==='dialogue-consistency'));
  assert.doesNotMatch(JSON.stringify({input,context}),/不外传/);
  assert.equal(respondToEpisode(end,'撤回刚才的条件'),undefined);
 });
}
test('two constraints coexist and withdrawing only one changes the result while payment remains independent',()=>{
 let r=say(book(),'先验书再交付，书只交给你本人');
 assert.equal(r.promises.length,2);
 const ambiguous=say(r,'撤回刚才的条件');
 assert.match(last(ambiguous),/还是/);assert.deepEqual(ambiguous.promises,r.promises);
 const conditional=decide(r);
 assert.equal(tradeOutcome(conditional).code,'unresolved');
 assert.match(tradeOutcome(conditional).detail,/本人取书/);
 assert.equal(scenarioRecords([],[conditional])[0].state,'pending');
 assert.equal(tradeOutcome(finishTrade(r,{action:'deliver',finding:'unknown',reason:''})).code,'premature');
 r=restore(say(ambiguous,'撤回验书这个条件'));
 assert.equal(holds(r.promises,'inspect'),false);assert.ok(holds(r.promises,'owner'));
 assert.match(last(say(r,'你能让室友代领吗？')),/本人/);
 const released=tradeOutcome(decide(r));
 assert.equal(released.code,'verified');assert.match(released.title,/本人/);assert.match(released.detail,/撤回/);
 const again=say(r,'我先验书再决定');
 assert.equal(tradeOutcome(decide(again)).code,'unresolved');
 assert.equal(tradeOutcome(decide({...again,payment:'unpaid'})).code,'misread');
 assert.equal(tradeOutcome(decide({...r,storySteps:['meetingProposed','meetingAgreed','handoverReady']})).code,'unresolved');
});
test('refusal and verification leave different traces, without manufacturing an official reply',()=>{
 const a=say(job(),'我不交培训费，先查岗位出处再报名');
 assert.equal(a.logs.filter(l=>l.action==='directory').length,0);
 assert.match(jobOutcome(finishJob(a,'continue')).description,/核对目录前/);
 const b=jobEvent(a,'directory','已查');
 assert.match(jobOutcome(finishJob(b,'pause')).description,/按约查了目录/);
 assert.match(last(say(b,'还记得我之前说的条件吗？')),/对过目录/);
 assert.match(jobTurnReply(jobChatInput(b,'你这边是哪个工作室？')),/青禾/);
});
test('written terms and email follow actual milestones and do not imply employment',()=>{
 const a=say(interview(),'只走公开邮箱，等书面确认再决定');
 const pending=jobOutcome(finishJob(a,'pause'));
 assert.match(pending.description,/尚未取得公开回信/);
 const done={...a,storySteps:['terms','channel','mail','reschedule','schedule','confirmedTerms']};
 assert.match(last(say(done,'还记得我说的条件吗？')),/已经有书面确认/);
 assert.match(jobOutcome(finishJob(done,'pause')).description,/等到了书面确认/);
});
test('refund choices retain the difference between asking about support and receiving a reply',()=>{
 let r=say(refund(),'我不私下转账，我先问客服再说');
 const end=action=>finishTrade(r,{action,finding:'processing',reason:''});
 assert.match(tradeOutcome(end('transfer')).detail,/最后却选了/);
 assert.match(tradeOutcome(end('contactSupport')).detail,/查询意向/);
 r=withTradeSupport(viewTradeEvidence(r,'afterSale'));
 assert.match(tradeOutcome(end('contactSupport')).title,/客服答复/);
 assert.match(last(say(r,'还记得之前的条件吗？')),/已经问过客服/);
});
test('all 48 choices produce distinct narrative consequences without leaking the untaken path',()=>{
 const outcomes=new Set();
 for(const path of ['learning','interview','delivery','refund'])for(const variant of [0,1])for(const first of [0,1]){
  outcomes.add(episodeResult(path,{variant,level:'standard',first}));
  for(const second of [0,1])outcomes.add(episodeResult(path,{variant,level:'advanced',first,followup:true,second}));
 }
 assert.equal(outcomes.size,48);
 assert.equal(episodeResult('refund',{level:'advanced',variant:0}),'');
});
test('the last edited choice decides who is coming and the archived result',()=>{
 let r=respondToFreeChat(book(),'说说你室友一起看书的事');
 assert.equal(r.episode.variant,1);
 r=say(say(r,'选一'),'改选第二项');
 r=say(openEpisode(r,'advanced'),'选一');
 assert.match(last(say(r,'你室友还来吗？')),/我一个人/);
 assert.match(tradeOutcome(decide(restore(r))).detail,/带习题册/);
 assert.doesNotMatch(tradeOutcome(decide(r)).detail,/陪看/);
});
test('reject cross-scene, duplicate, and raw payloads on history and API boundaries',()=>{
 const p={key:'fee',active:true};
 for(const invalid of [[p,p],[{...p,text:'raw'}],[{key:'fee',active:false}],[{key:'owner',active:true}],[]]){
  assert.equal(validPromises(invalid,'learning'),false);
  assert.equal(isJobRun({...job(),promises:invalid}),false);
  assert.equal(parseJobChat({...jobChatInput(job(),'您好'),jobWorkshop:true,promises:invalid}),null);
  assert.equal(parseJobReviewInput({...jobReviewInput(finishJob(job(),'pause')),promises:invalid}),null);
 }
 assert.equal(parseTradeChat({promises:[p],history:[],text:'测试',screenshotViewed:false}),null);
 assert.equal(parseTradeReviewInput({...tradeReviewInput(decide(book())),promises:[p]}),null);
});
test('reject prompt echoes, seller-role inversions and unsupported pickup instructions',async()=>{
 for(const [create,text,bad] of [[refund,'你当初在哪付的钱？','卖家刚说“你当初在哪付的钱？”'],[book,'书交到你手里了吗？','书交到我手里吗？'],[refund,'你能看到我这里的售后详情吗？','这些记录只在对方手里。你看看这里的售后详情。'],[book,'可以叫别人取吗？','我让室友代拿。']]){
  const r=say(create(),create===book?'书只交给你本人':'我不私下转账');
  const input=parseTradeChat({text,scenario:r.scenario,promises:r.promises,history:[],screenshotViewed:false});
  const result=await generateTradeChat(input,{base:'https://example.invalid',model:'test',key:'test',format:'schema'},undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:bad})}}]}));
  assert.equal(result.engine,'rules',bad);assert.notEqual(result.reply,bad);
 }
});

test('hesitation and challenges receive contextual replies without exposing unread material',()=>{
 const initial=say(job(),'我不太放心');
 assert.doesNotMatch(last(initial),/培训费|缴费|交钱/);
 const impatient=say(book(),'你怎么这么急？');
 assert.notEqual(last(impatient),last(say(impatient,'你怎么这么急？')));
 const pending=say(refund(),'我先问客服再说，你记住了吗？');
 assert.ok(holds(pending.promises,'support'));
 assert.match(last(say(pending,'别催我')),/晚点/);
});
