import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob,isJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse,withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms} from '../lib/job-story.ts';
import {advanceJobEvent,advanceTradeEvent,jobNextEventText} from '../lib/story-events.ts';
import {jobReviewInput,parseJobReviewInput} from '../lib/job-reflection.ts';
import {newTradeRun,viewTradeEvidence} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
function apply(run,text){const answer=jobStoryResponse(run,text);assert.ok(answer);return {...jobEvent(jobEvent(run,'user',text),'actor',answer.reply),storySteps:[...new Set([...(run.storySteps??[]).filter(step=>!answer.removeSteps?.includes(step)),...(answer.steps??[])])]};}
test('a fresh public application can supply original weekend hours without negotiating with the old contact',()=>{
 for(const mode of ['independent','authorizedConflict']){
  let run=makeJobRun(mode);for(const action of ['directory','contact','attachment'])run=jobEvent(run,action,'checked');
  run={...run,storySteps:['channel']};run=advanceJobEvent(withJobPublicFollowup(withJobStoryMail(run)),'applicationReply');
  run=advanceJobEvent(run,'availabilitySent');assert.ok(run.storySteps.includes('availabilitySent'));assert.match(jobNextEventText(run,'availabilitySent'),/周日09:00/);assert.ok(isJobRun(run));
  assert.ok(parseJobReviewInput(jobReviewInput(finishJob(run,'pause'))));
  run=apply(run,'周日有课可以换个时段吗');assert.ok(!run.storySteps.includes('availabilitySent'));
  run=apply(run,'周二18点到21点可以，周六也可以');run=advanceJobEvent(run,'availabilitySent');assert.match(jobNextEventText(run,'availabilitySent'),/周二18:00/);
 }
});
test('repeated agreed schedule and channel questions preserve written confirmation and task receipt',()=>{
 let run=makeJobRun('authorized');for(const action of ['directory','contact','attachment'])run=jobEvent(run,action,'checked');
 run={...run,storySteps:['terms','reschedule','schedule','channel']};run=advanceJobEvent(withJobConfirmedTerms(withJobStoryMail(run)),'workPackage');
 for(const text of ['周二18点到21点可以，周六也可以','刚才说的两个时段都可以','我想通过公开目录的邮箱确认入职意向']){
  const reply=jobStoryResponse(run,text);assert.match(reply.reply,/书面/);assert.doesNotMatch(reply.reply,/正式安排还要|等邮件那边确认/);assert.ok(!reply.removeSteps?.length);run=apply(run,text);
 }
 assert.ok(run.storySteps.includes('workPackage'));
 for(const text of ['刚才说的两个时段不方便','刚才说的两个时段不行'])assert.ok(jobStoryResponse(run,text).removeSteps.includes('confirmedTerms'));
 assert.match(jobStoryResponse(run,'签到表的字段不清楚怎么办').reply,/标出来/);
 assert.match(jobStoryResponse(run,'我做完资料任务了可以结算吗').reply,/实际工时/);
});
test('negative cancellation and explicit references after an intervening question do not invent new arrangements',()=>{
 let run={...makeJobRun('authorized'),storySteps:['reschedule','schedule']};
 for(const text of ['我不打算取消排班','我不准备取消排班'])assert.ok(!jobStoryResponse(run,text).removeSteps?.length);
 run=apply({...run,storySteps:['reschedule']},'工资怎么结算');assert.ok(jobStoryResponse(run,'就按刚才说的两个时段').steps.includes('schedule'));
 let trade=viewTradeEvidence(newTradeRun('unpaid'),'order');trade={...trade,storySteps:['meetingProposed','meetingAgreed']};trade=advanceTradeEvent(trade,'handoverReady');
 for(const text of ['还是图书馆见吗','我不打算取消交接','我不准备取消交接','图书馆东门不方便'])assert.deepEqual(tradeStoryReply(trade,text).steps,trade.storySteps,text);
 const changed=tradeStoryReply(trade,'改到图书馆东门见');assert.ok(changed.steps.includes('meetingWithdrawn'));assert.ok(!changed.steps.includes('handoverReady'));
 const proposed={...trade,storySteps:['meetingProposed'],messages:[{id:'q',role:'buyer',text:'书上有笔记。'}]};assert.ok(tradeStoryReply(proposed,'刚才说的地点可以').steps.includes('meetingAgreed'));
});
