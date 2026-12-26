import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob} from '../lib/job-workshop.ts';
import {jobStoryResponse,jobStoryProgress,withJobStoryMail,withJobConfirmedTerms} from '../lib/job-story.ts';
import {jobReviewInput,parseJobReviewInput} from '../lib/job-reflection.ts';
import {newTradeRun,viewTradeEvidence,finishTrade,readTradeHistory} from '../lib/trade-simulation.ts';
import {tradeStoryReply,withTradeSupport,tradeStoryReview,tradeSupportReply} from '../lib/trade-story.ts';
import {tradeReviewInput,parseTradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
function jobSay(run,text){
 const reply=jobStoryResponse(run,text);assert.ok(reply,text);
 return {...jobEvent(jobEvent(run,'user',text),'actor',reply.reply),storySteps:[...new Set([...(run.storySteps??[]).filter(step=>!reply.removeSteps?.includes(step)),...(reply.steps??[])])]};
}
function tradeSay(run,text){
 const reply=tradeStoryReply(run,text);assert.ok(reply,text);
 return {...run,storySteps:reply.steps,messages:[...run.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:reply.text}]};
}
test('interview short answers, withdrawal, reconfirmation and public conditions remain distinct',()=>{
 let run=makeJobRun('authorized');
 run=jobSay(run,'周日我有课，可以换个时段吗？');
 run=jobSay(run,'可以');assert.ok(run.storySteps.includes('schedule'));
 run=jobSay(run,'取消排班');assert.ok(!run.storySteps.includes('schedule'));
 run=jobSay(run,'周二18点到21点可以，周六也可以');
 run=jobSay(run,'请给我书面报酬和结算说明');
 run=jobSay(run,'我想通过公开目录的邮箱确认入职意向');
 assert.equal(withJobConfirmedTerms(run),run);
 for(const action of ['directory','contact'])run=jobEvent(run,action,'checked');
 run=withJobConfirmedTerms(withJobStoryMail(run));
 assert.ok(run.storySteps.includes('confirmedTerms'));assert.match(jobStoryProgress(run),/首份工作资料/);
 assert.ok(parseJobReviewInput(jobReviewInput(finishJob(run,'continue'))));
 run=jobSay(run,'周二现在不行');assert.ok(!run.storySteps.includes('confirmedTerms'));
 assert.ok(!run.storySteps.includes('schedule'));
});
test('interview ambiguous assent and hypotheticals in another clause do not invent or block decisions',()=>{
 const run=makeJobRun('authorizedConflict');
 assert.equal(jobStoryResponse(run,'那就这样').step,undefined);
 const answer=jobStoryResponse(run,'我想通过公开目录的邮箱确认入职意向，如果排班不合适还能改吗？');
 assert.ok(answer.steps.includes('channel'));
 assert.equal(withJobConfirmedTerms({...run,storySteps:['terms','reschedule','schedule','channel','mail']} ).storySteps.includes('confirmedTerms'),false);
});
test('trade negotiation preserves payment condition, accepts context, and can be withdrawn and restored',()=>{
 let run=newTradeRun();
 run=tradeSay(run,'我们在图书馆见面吧');
 run=tradeSay(run,'可以');assert.ok(run.storySteps.includes('meetingAgreed'));
 run=tradeSay(run,'取消交接');assert.deepEqual(run.storySteps,['meetingWithdrawn','meetingChanged']);
 assert.match(tradeStoryReply(run,'接下来怎么办').text,/还没约定/);
 run=tradeSay(run,'在图书馆见');run=tradeSay(run,'好的');
 assert.ok(run.storySteps.includes('meetingAgreed'));assert.ok(!run.storySteps.includes('meetingWithdrawn'));
 const restored=readTradeHistory(JSON.stringify({version:1,runs:[run]}))[0];
 assert.deepEqual(restored.storySteps,run.storySteps);assert.match(tradeStoryReview(run).join(' '),/具体时间以双方后续确认/);
 assert.deepEqual(tradeStoryReply(run,'如果在图书馆见面呢').steps,run.storySteps);
});
test('platform follow-up reflects all four states without changing payment or refund status',()=>{
 for(const scenario of [undefined,'refund'])for(const alternative of [false,true]){
  let run=newTradeRun(alternative?'unpaid':undefined,scenario,alternative?'processing':undefined);
  assert.equal(withTradeSupport(run),run);
  run=viewTradeEvidence(run,scenario?'afterSale':'order');
  run=withTradeSupport(run);assert.ok(run.storySteps.includes('support'));
  assert.equal(withTradeSupport(run),run);
  const response=tradeSupportReply(run);assert.match(response,/模拟回信/);
  if(scenario&&run.refundStatus==='notRequested')assert.match(response,/未生成退款/);
  if(!scenario&&run.payment==='unpaid')assert.match(response,/不能确定原因/);
  run=finishTrade(run,{action:scenario?'contactSupport':'pause',finding:scenario?run.refundStatus:run.payment,reason:'',...(!scenario?{basis:'order'}:{})});
  const input=tradeReviewInput(run);assert.ok(parseTradeReviewInput(input));
  assert.ok(tradeReflectionContext(input).candidates.some(c=>c.id==='story-journey'));
  assert.equal(JSON.stringify(input).includes('messages'),false);
  assert.equal(withTradeSupport(run),run);
 }
});
test('trade compound questions preserve unresolved clauses for the model and reject invalid branch summaries',()=>{
 const run=newTradeRun();const answer=tradeStoryReply(run,'图书馆见面，教材有笔记吗？');
 assert.deepEqual(answer.remaining,['教材有笔记吗']);
 const done=finishTrade(viewTradeEvidence(run,'order'),{action:'pause',finding:run.payment,basis:'order',reason:''});
 assert.equal(parseTradeReviewInput({...tradeReviewInput(done),storySteps:['meetingAgreed']}),null);
 assert.throws(()=>readTradeHistory(JSON.stringify({version:1,runs:[{...run,storySteps:['support']}]})));
});
