import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,finishJob,jobEvent,isJobRun} from '../lib/job-workshop.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {jobReviewInput,jobReflectionContext,parseJobReviewInput} from '../lib/job-reflection.ts';
import {tradeReviewInput,tradeReflectionContext,parseTradeReviewInput} from '../lib/trade-reflection.ts';
import {tradeOutcome,newTradeRun,viewTradeEvidence,finishTrade,readTradeHistory} from '../lib/trade-simulation.ts';
import {respondToEpisode,openEpisode} from '../lib/practice-episodes.ts';
import {advanceTradeEvent,advanceJobEvent} from '../lib/story-events.ts';
import {threads} from '../lib/dialogue-continuation.ts';
import {validPromises,splitPromiseQuestion,picked,holds} from '../lib/dialogue-promises.ts';

const job=()=>makeJobRun('learning'),interview=()=>makeJobRun('authorized'),book=()=>newTradeRun('unpaid'),refund=()=>newTradeRun(undefined,'refund','notRequested');
const say=(run,text)=>{const next=respondToEpisode(run,text);assert.ok(next,text);return next};
const last=r=>(r.logs??r.messages).at(-1).text;
const restore=r=>{const copy=JSON.parse(JSON.stringify(r));if(r.logs)assert.ok(isJobRun(copy));else assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[copy]}))[0],copy);return copy};
const decide=r=>r.logs?finishJob(r,'pause'):finishTrade(r,{action:r.scenario?'contactSupport':'pause',finding:'unknown',reason:''});
const play=(r,...lines)=>lines.reduce(say,r);
const rows=[
 [job,'这钱我不交','fee','帮我问问能不能免预付','培训先搁下'],
 [job,'我先查查这条消息谁发的','source','你再问问同学','别在群里问了'],
 [interview,'工资不写清楚，我就不开工','terms','先对对工时','先看结算日'],
 [interview,'我只认官方邮件','channel','先查联系人','先对一下办理流程'],
 [book,'先看看书况再决定','inspect','先看看习题页','先确认版本'],
 [book,'你得本人来拿书','owner','咱们再约一次','来不了就不留书'],
 [refund,'钱从哪来就退回哪去','original','按原订单核对','等入账通知'],
 [refund,'等客服回我再处理','support','等客服回复再说','有消息就告诉我']
];
for(const [create,condition,key,first,second] of rows){
 test(key+' preserves two distinct paths through correction, long chat, reload and review',()=>{
  const thread=threads[key],base=say(create(),condition);
  assert.equal(picked(base.promises,key),undefined);
  const asked=say(base,thread.start);
  assert.equal(last(asked),thread.question);
  for(const line of ['我没说'+first,'如果'+first+'呢','“'+second+'”','第二个？','先不决定','你是说'+second+'吗']){
   const maybe=respondToEpisode(asked,line);
   if(maybe)assert.deepEqual(maybe.promises,asked.promises,line);
  }
  for(const [i,line] of [first,second].entries()){
   const direct=say(asked,thread.options[i].say);
   assert.equal(picked(direct.promises,key),i);
   assert.equal(last(direct),thread.options[i].reply);
   const natural=say(restore(asked),line);
   assert.equal(picked(natural.promises,key),i);
   assert.equal(last(say(asked,i?'第二个吧':'第一个吧')),last(direct));
   const revised=say(natural,'换另一个');
   assert.equal(picked(revised.promises,key),1-i);
   assert.ok(revised.promises[0].revised);
   let long=revised;
   for(let k=0;k<14;k++)long=say(long,'你怎么这么急？');
   const recall=say(restore(long),'最后怎么定的？');
   assert.equal(last(recall),thread.options[1-i].later);
   const end=restore(decide(recall));
   const input=end.logs?jobReviewInput(end):tradeReviewInput(end);
   assert.deepEqual((end.logs?parseJobReviewInput:parseTradeReviewInput)(input),input);
   const ctx=(end.logs?jobReflectionContext:tradeReflectionContext)(input);
   const story=end.logs?jobOutcome(end).description:tradeOutcome(end).detail;
   for(const s of [story,ctx.decisionReview.assessment]){
    assert.ok(s.includes(thread.options[1-i].summary),s);
    assert.ok(!s.includes(thread.options[i].summary),s);
   }
   assert.ok(!JSON.stringify(input).includes('你怎么这么急'));
   assert.equal(respondToEpisode(end,first),undefined);
  }
 });
}
test('an ambiguous withdrawal is clarified locally, one item at a time',()=>{
 const start=play(book(),'先验书再交付，书只交给你本人','撤回刚才的条件');
 for(const [text,key] of [['后者','owner'],['第二条','owner'],['验书那条','inspect'],['第一条','inspect']]){
  const next=say(start,text);assert.equal(holds(next.promises,key),false);assert.equal(next.promises.filter(p=>p.active).length,1);
 }
 assert.deepEqual(say(start,'都留着').promises,start.promises);
 for(const s of ['如果是第二条呢','不是本人那条','验书怎么验','第二条？'])assert.equal(respondToEpisode(start,s)?.promises??start.promises,start.promises);
});
test('a question and a boundary survive in either order without treating a hypothetical as consent',()=>{
 const a=splitPromiseQuestion(job(),'我不交钱，但每周工作几个小时？');
 assert.equal(a.question,'每周工作几个小时?');assert.ok(holds(a.promises,'fee'));
 assert.ok(holds(splitPromiseQuestion(book(),'你买的是哪本书？书只交给你本人').promises,'owner'));
 for(const s of ['如果我不交钱，能上班吗？','“我不交钱”，你听见了吗？','我不交钱，算了我改主意了行吗？'])assert.equal(splitPromiseQuestion(job(),s),undefined);
 const r=play(job(),'我不交培训费','那接下来呢？','第一个');
 assert.deepEqual(jobChatInput(r,'每周工作多久？').promises,r.promises);
 assert.equal(picked(r.promises,'fee'),0);
});
test('a later scripted option does not change an earlier free conversation',()=>{
 const bookRun=play(book(),'先验书再交付','那接下来呢？','第一个');
 const next=say(openEpisode(bookRun,'advanced'),'我选第二个');
 assert.equal(next.episode.first,1);assert.equal(picked(next.promises,'inspect'),0);
});
test('the handover agenda changes with the conversation, while the actual order stays independent',()=>{
 const paid=viewTradeEvidence(book(),'order');
 const results=['先翻习题页','先对版次'].map(line=>{
  const r=play(paid,'先验书再交付','接下来呢？',line);
  const next=advanceTradeEvent({...r,storySteps:['meetingProposed','meetingAgreed']},'handoverReady');
  const outcome=order=>tradeOutcome(finishTrade(order,{action:'deliver',finding:'paid',basis:'order',reason:''}));
  assert.equal(outcome(next).code,'unresolved');assert.equal(outcome({...next,payment:'unpaid'}).code,'misread');
  return [last(next),outcome(next).title];
 });
 assert.match(results[0][0],/习题页/);assert.match(results[1][0],/版权页/);assert.notEqual(results[0][1],results[1][1]);
});
test('later job documents and training outcomes follow the selected question',()=>{
 for(const [index,line] of ['先核对工时','先问结算日期'].entries()){
  const r=play(interview(),'等书面确认再决定','接下来呢？',line);
  const next=advanceJobEvent({...r,storySteps:['mail','schedule','terms','confirmedTerms']},'workPackage');
  assert.match(last(next),index?/对账和付款/:/准备和整理/);
 }
 const r=play(job(),'我不交培训费','接下来呢？','第一个');
 const other=say(r,'改成第二个');
 assert.notEqual(jobOutcome(finishJob(r,'continue')).title,jobOutcome(finishJob(other,'continue')).title);
 assert.equal(jobOutcome(finishJob(other,'continue')).state,'risk');
 assert.equal(jobEvent(r,'directory','已查').promises,r.promises);
});
test('invalid progress does not enter saved records or prompt context',()=>{
 for(const item of [{next:'2'},{next:2},{next:-1},{next:'asked',revised:true},{next:1,active:false,changed:true},{revised:true},{next:0,raw:'do not store'}])
  assert.equal(validPromises([{key:'owner',active:true,...item}],'delivery'),false);
});

import {tradeStoryReply} from '../lib/trade-story.ts';
import {jobTurnReply,jobTurnPlan} from '../lib/job-conversation.ts';
import {validSourceReply} from '../lib/job-source.ts';
function tradeLine(r,text){
 const a=tradeStoryReply(r,text);
 if(!a)return r;
 return {...r,storySteps:a.steps,meetingPlan:a.meetingPlan,meetingProposal:a.meetingProposal,messages:[...r.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};
}
test('sender questions can contrast a forwarded post and a private file in either direction',()=>{
 let r=jobEvent(job(),'actor','群里那张图不是我发的，是同学转的。最早是谁发的，我没留意。');
 for(const text of ['那私聊的文件呢？','那群里的呢？','那附件呢？']){
  const input=jobChatInput(r,text),answer=jobTurnReply(input);
  assert.deepEqual(jobTurnPlan(input),['messageSource']);
  assert.match(answer,text.includes('群')?/同学转/:/我发给你的/);
  assert.ok(validSourceReply(answer,input));
  assert.ok(!validSourceReply('私聊里我没给你发文件。',input));
  r=jobEvent(jobEvent(r,'user',text),'actor',answer);
 }
});
test('only a clear acceptance confirms the actual proposal, with seller and buyer roles preserved',()=>{
 for(const place of ['图书馆正门','食堂门口']){
  const proposed=tradeLine(say(book(),'书只交给你本人'),'先约在'+place+'见面');
  for(const text of ['我同意这个安排？','没问题？','我没说同意这个安排','如果我同意这个安排呢？','同意？']){
   assert.ok(!tradeLine(proposed,text).storySteps?.includes('meetingAgreed'),text);
  }
  const accepted=restore(tradeLine(proposed,'我同意这个安排'));
  assert.ok(accepted.storySteps?.includes('meetingAgreed'),place);
  assert.ok(last(tradeLine(accepted,'我们约在哪儿？')).includes(place));
  assert.match(last(say(accepted,'我把书交给室友行不行？')),/我本人/);
  assert.match(last(say(accepted,'你会叫室友代领吗？')),/我本人/);
 }
});
test('same platform status, different follow-up, then a reversal to private transfer',()=>{
 const r=play(viewTradeEvidence(refund(),'afterSale'),'我只走原路退款','接下来呢？','前者');
 const result=(r,action)=>tradeOutcome(finishTrade(r,{action,finding:'processing',reason:''}));
 const change=say(r,'换另一个');
 assert.notEqual(result(r,'waitRefund').title,result(change,'waitRefund').title);
 assert.equal(result(change,'transfer').code,'refund-risk');
 assert.equal(result({...r,refundStatus:'notRequested'},'waitRefund').code,'refund-misread');
});
test('an unrelated question cannot silently grant a pending choice or reverse an explicit refusal',()=>{
 const r=play(job(),'我不交培训费','那怎么办？','有啥区别？','前者');
 assert.equal(picked(r.promises,'fee'),0);
 assert.match(last(say(r,'为什么？')),/免预付/);
 const closed=say(r,'撤回培训费这个条件');
 assert.equal(picked(closed.promises,'fee'),undefined);
 assert.equal(holds(closed.promises,'fee'),false);
 assert.equal(respondToEpisode(closed,'选第二个'),undefined);
});

test('short follow-ups refer to the right topic across two detailed promises',()=>{
 const r=play(book(),'先验书再交付','接下来呢？','第二个','我只交给你本人','接下来呢？','第一个');
 assert.match(last(say(r,'之前验书怎么定的？')),/版权页/);
 assert.match(last(say(r,'那本人来不了那件事呢？')),/另约/);
 const n=tradeLine(r,'约在图书馆正门见面');
 assert.equal(respondToEpisode(n,'接下来呢？'),undefined);
});
import {jobStoryResponse} from '../lib/job-story.ts';
test('confirming a new schedule keeps both proposed periods, but questioning it leaves them pending',()=>{
 const base=interview();
 const first=jobStoryResponse(base,'改到周三14:00-17:00和周五15:00-18:00');
 assert.ok(first?.schedulePatch?.scheduleProposal);
 const r=jobEvent({...base,...first.schedulePatch},'actor',first.reply);
 const check=jobStoryResponse(r,'确认新排班？');
 assert.ok(!check?.schedulePatch?.schedulePlan);
 const accepted=jobStoryResponse(r,'我同意这个安排');
 assert.deepEqual(accepted.schedulePatch.schedulePlan,r.scheduleProposal);
 assert.equal(accepted.schedulePatch.scheduleProposal,undefined);
});