import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob,isJobRun} from '../lib/job-workshop.ts';
import {withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms,jobStoryReview,jobStoryResponse} from '../lib/job-story.ts';
import {advanceJobEvent,advanceTradeEvent,canAdvanceTradeEvent} from '../lib/story-events.ts';
import {jobReviewInput,parseJobReviewInput} from '../lib/job-reflection.ts';
import {newTradeRun,viewTradeEvidence,finishTrade,readTradeHistory} from '../lib/trade-simulation.ts';
import {withTradeSupport,tradeStoryReply,tradeStoryReview} from '../lib/trade-story.ts';
import {tradeReviewInput,parseTradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
test('reapplication requests availability and remains pending, with replay and completion guards',()=>{
 for(const mode of ['independent','authorizedConflict']){
  let run=makeJobRun(mode);assert.equal(advanceJobEvent(run,'applicationReply'),run);
  for(const action of ['directory','contact','attachment'])run=jobEvent(run,action,'checked');
  run={...run,storySteps:['terms','reschedule','schedule','channel']};run=withJobPublicFollowup(withJobStoryMail(run));
  run=advanceJobEvent(run,'applicationReply');assert.equal(advanceJobEvent(run,'applicationReply'),run);
  run=advanceJobEvent(run,'availabilitySent');assert.ok(isJobRun(run));
  assert.match(jobStoryReview(run).map(x=>x.text).join(' '),/起始日期仍未确定/);
  const done=finishJob(run,'pause','','process',['directory','contact','attachment']);assert.ok(parseJobReviewInput(jobReviewInput(done)));
  assert.equal(advanceJobEvent(done,'workPackage'),done);
 }
});
test('first task is only offered after authorized written confirmation and does not imply attendance',()=>{
 let run=makeJobRun('authorized');assert.equal(advanceJobEvent(run,'workPackage'),run);
 for(const action of ['directory','contact','attachment'])run=jobEvent(run,action,'checked');
 run={...run,storySteps:['terms','reschedule','schedule','channel']};run=advanceJobEvent(withJobConfirmedTerms(withJobStoryMail(run)),'workPackage');
 assert.ok(run.storySteps.includes('workPackage'));assert.match(jobStoryResponse(run,'接下来呢').reply,/签到表/);
 const done=finishJob(run,'continue','','consistent',['directory','contact','attachment']);assert.ok(parseJobReviewInput(jobReviewInput(done)));
 const answer=jobStoryResponse(run,'取消排班');assert.ok(answer.removeSteps.includes('workPackage'));
});
test('platform follow-up varies across four states without claiming payment or refund completion',()=>{
 for(const scenario of [undefined,'refund'])for(const alternate of [false,true]){
  let run=newTradeRun(alternate?'unpaid':undefined,scenario,alternate?'processing':undefined);
  assert.equal(advanceTradeEvent(run,'supportFollowup'),run);
  run=withTradeSupport(viewTradeEvidence(run,scenario?'afterSale':'order'));
  run=advanceTradeEvent(run,'supportFollowup');assert.equal(advanceTradeEvent(run,'supportFollowup'),run);
  assert.ok(readTradeHistory(JSON.stringify({version:1,runs:[run]})));
  const done=finishTrade(run,{action:scenario?'contactSupport':'pause',finding:scenario?run.refundStatus:run.payment,reason:'',...(!scenario?{basis:'order'}:{})});
  const input=tradeReviewInput(done);assert.ok(parseTradeReviewInput(input));
  assert.ok(tradeReflectionContext(input).evidence.some(e=>e.id==='trade-story'&&e.text.includes('查询后续')));
 }
});
test('inspection is offered only for a paid order with an agreed location and disappears on withdrawal',()=>{
 let run=viewTradeEvidence(newTradeRun('unpaid'),'order');run={...run,storySteps:['meetingProposed','meetingAgreed']};
 assert.ok(canAdvanceTradeEvent(run,'handoverReady'));run=advanceTradeEvent(run,'handoverReady');
 assert.match(tradeStoryReview(run).join(' '),/书况不符/);assert.equal(run.decision,undefined);
 const reply=tradeStoryReply(run,'取消交接');assert.ok(!reply.steps.includes('handoverReady'));
 assert.equal(canAdvanceTradeEvent({...run,payment:'unpaid'},'handoverReady'),false);
 const done=finishTrade(run,{action:'deliver',finding:'paid',basis:'order',reason:''});assert.ok(parseTradeReviewInput(tradeReviewInput(done)));
 assert.throws(()=>readTradeHistory(JSON.stringify({version:1,runs:[{...run,payment:'unpaid'}]})));
});
