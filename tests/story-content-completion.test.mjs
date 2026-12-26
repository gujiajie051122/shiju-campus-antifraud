import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob,isJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse,jobStoryProgress,withJobStoryMail,withJobConfirmedTerms} from '../lib/job-story.ts';
import {advanceJobEvent,advanceTradeEvent} from '../lib/story-events.ts';
import {jobReviewInput,parseJobReviewInput,jobReflectionContext} from '../lib/job-reflection.ts';
import {newTradeRun,viewTradeEvidence,readTradeHistory,finishTrade,tradeOutcome,refundConversationStage} from '../lib/trade-simulation.ts';
import {tradeStoryReply,tradeStoryReview} from '../lib/trade-story.ts';
import {tradeReviewInput,parseTradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
function jobSay(r,text){const a=jobStoryResponse(r,text);assert.ok(a,text);return {...jobEvent(jobEvent(r,'user',text),'actor',a.reply),storySteps:[...new Set([...(r.storySteps??[]).filter(s=>!a.removeSteps?.includes(s)),...(a.steps??[])])]};}
function task(){let r=makeJobRun('authorized');for(const a of ['directory','contact','attachment'])r=jobEvent(r,a,'checked');return advanceJobEvent(withJobConfirmedTerms(withJobStoryMail({...r,storySteps:['terms','channel','reschedule','schedule']})),'workPackage');}
function tradeSay(r,text){const a=tradeStoryReply(r,text);assert.ok(a,text);return {...r,storySteps:a.steps,messages:[...r.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};}
test('task question becomes a concrete unresolved record and stays unresolved after completion claims',()=>{
 let r=jobSay(task(),'签到表的字段不清楚怎么办');assert.match(r.logs.at(-1).text,/哪一栏/);assert.ok(r.storySteps.includes('taskQuestionRaised'));
 r=jobSay(r,'签到时间空着的那几行');assert.match(r.logs.at(-1).text,/原始签到记录/);assert.ok(r.storySteps.includes('taskIssueExplained'));assert.match(jobStoryProgress(r),/仍待核对/);
 r=jobSay(r,'我做完资料任务了可以结算吗');assert.match(r.logs.at(-1).text,/实际工时/);r=JSON.parse(JSON.stringify(r));assert.ok(isJobRun(r));
 const input=jobReviewInput(finishJob(r,'continue','','consistent',['directory','contact','attachment']));assert.ok(parseJobReviewInput(input));const c=jobReflectionContext(input);assert.match(c.candidates.find(x=>x.id==='story-journey').text,/问题仍待核实/);assert.match(c.decisionReview.next,/原始记录/);assert.ok(!JSON.stringify(input).includes('签到时间空着'));
 r=jobSay(r,'取消排班');assert.ok(isJobRun(r));const paused=jobReviewInput(finishJob(r,'pause','','consistent',['directory','contact','attachment']));assert.ok(parseJobReviewInput(paused));assert.match(jobReflectionContext(paused).decisionReview.next,/暂停/);
});
test('hypothetical task problems and unseen tasks cannot create task discussion history',()=>{
 assert.ok(!jobStoryResponse(task(),'如果签到时间空着怎么办').steps?.includes('taskIssueExplained'));
 for(const mode of ['independent','authorizedConflict']){const a=jobStoryResponse(makeJobRun(mode),'签到时间空着');assert.ok(!a?.steps?.includes('taskIssueExplained'));}
 const input=jobReviewInput(finishJob(makeJobRun('authorized'),'pause'));assert.equal(parseJobReviewInput({...input,storySteps:['taskIssueExplained']}),null);
});
test('book condition discussion continues without pretending that the buyer has seen the book',()=>{
 for(const previous of ['paid','unpaid']){
  let r=newTradeRun(previous);const payment=r.payment;r=tradeSay(r,'教材上有笔记');assert.match(r.messages.at(-1).text,/正文|习题/);r=tradeSay(r,'只有几处，不遮内容');assert.match(r.messages.at(-1).text,/还没实际看过/);assert.equal(r.payment,payment);assert.ok(!r.storySteps.includes('handoverReady'));
  r=readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];assert.match(tradeStoryReview(r).join(' '),/实物核对/);
  const done=finishTrade(viewTradeEvidence(r,'order'),{action:'pause',finding:payment,basis:'order',reason:''});assert.ok(parseTradeReviewInput(tradeReviewInput(done)));
 }
});
test('alternative-location question preserves arrangements while a decision withdraws them',()=>{
 let r=viewTradeEvidence(newTradeRun('unpaid'),'order');r=tradeSay(tradeSay(r,'图书馆正门见'),'可以');r=advanceTradeEvent(r,'handoverReady');
 for(const text of ['东门可以吗','换到食堂怎么样','如果有事，换到北门'])assert.ok(tradeStoryReply(r,text).steps.includes('handoverReady'),text);
 r=tradeSay(r,'改到图书馆东门见');const done=finishTrade(r,{action:'deliver',finding:'paid',basis:'order',reason:''});assert.equal(tradeOutcome(done).code,'unresolved');const input=tradeReviewInput(done);assert.ok(parseTradeReviewInput(input));assert.match(tradeReflectionContext(input).decisionReview.assessment,/暂停/);
});
test('refund route has a continuous waiting conversation in both platform states without manufacturing a refund',()=>{
 for(const previous of ['processing','notRequested']){
  let r=newTradeRun(undefined,'refund',previous);const status=r.refundStatus;r=tradeSay(r,'我先联系平台客服，不私下转账');assert.ok(r.storySteps.includes('refundPlatformRoute'));assert.equal(refundConversationStage(r),'closed');
  r=tradeSay(r,'你收到退款了吗');assert.match(r.messages.at(-1).text,/还没看到/);r=tradeSay(r,'到账以后告诉我一声');assert.match(r.messages.at(-1).text,/到账后我告诉你/);r=tradeSay(r,'平台退款进度你能看到吗');assert.match(r.messages.at(-1).text,/看不到/);assert.equal(r.refundStatus,status);assert.ok(!r.messages.some(m=>m.refundCode));
  r=readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];const done=finishTrade(viewTradeEvidence(r,'afterSale'),{action:'contactSupport',finding:status,reason:''});const input=tradeReviewInput(done);assert.ok(parseTradeReviewInput(input));assert.match(tradeReflectionContext(input).candidates.find(x=>x.id==='story-journey').text,/不代表你已经联系过客服/);
 }
 assert.ok(!tradeStoryReply(newTradeRun(undefined,'refund'),'如果我只走平台呢')?.steps.includes('refundPlatformRoute'));
});
test('an explicit decision after a hypothetical premise is actionable, but merely discussing an option is not',()=>{
 const r=task();const a=jobStoryResponse(r,'如果取消排班会怎样，不过我决定取消排班');assert.ok(a.removeSteps.includes('workPackage'));assert.ok(jobStoryResponse(r,'如果取消排班会怎样，不过还没决定').removeSteps===undefined);
});
