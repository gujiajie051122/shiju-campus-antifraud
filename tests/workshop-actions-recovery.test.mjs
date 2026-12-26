import test from 'node:test';
import assert from 'node:assert/strict';
import {jobEvent,makeJobRun,isJobRun} from '../lib/job-workshop.ts';
import {restoreJobApplication,withJobPublicFollowup,withJobStoryMail} from '../lib/job-story.ts';
import {newTradeRun,readTradeHistory,viewTradeEvidence} from '../lib/trade-simulation.ts';
import {advanceJobEvent,advanceTradeEvent,canAdvanceTradeEvent} from '../lib/story-events.ts';
import {pendingJobText,pendingTradeText} from '../lib/workshop-recovery.ts';

function mail(mode){
 let run=makeJobRun(mode);
 for(const action of ['directory','contact'])run=jobEvent(run,action,'已核实');
 return withJobStoryMail({...run,storySteps:['channel']});
}
function asLegacy(run){
 const copy=JSON.parse(JSON.stringify(run));
 copy.logs.at(-1).action='user';
 return copy;
}
for(const mode of ['independent','authorizedConflict']){
 test(mode+' | public application is a directory action, never a recruiter question',()=>{
  const submitted=withJobPublicFollowup(mail(mode));
  assert.equal(submitted.logs.at(-1).action,'directory');
  assert.equal(pendingJobText(submitted),undefined);
  const old=asLegacy(submitted);
  assert.ok(isJobRun(old));
  assert.equal(pendingJobText(old),undefined);
  assert.equal(pendingJobText(advanceJobEvent(old,'applicationReply')),undefined);
  const restored=restoreJobApplication(old);
  assert.deepEqual(restored,submitted);
  assert.equal(old.logs.at(-1).action,'user');
  assert.equal(restoreJobApplication(restored),restored);
  // A later manually typed message still counts, even if it quotes the receipt.
  const typed=jobEvent(old,'user',old.logs.at(-1).text);
  const turn=pendingJobText(typed);
  assert.equal(turn.messageId,typed.logs.at(-1).id);
  assert.ok(!turn.input.history.some(row=>row.content.includes('登记重新申请')));
 });
 test(mode+' | a stopped question before the application keeps its original retry target',()=>{
  const sent=jobEvent(mail(mode),'user','后续怎么联系你？');
  const original=pendingJobText(sent);
  const submitted=withJobPublicFollowup(sent);
  for(const run of [submitted,asLegacy(submitted)]){
   const recovered=pendingJobText(advanceJobEvent(run,'applicationReply'));
   assert.equal(recovered.messageId,original.messageId);
   assert.equal(recovered.input.text,original.input.text);
   assert.ok(!recovered.input.history.some(row=>row.content.includes('登记重新申请')));
  }
 });
}

function meeting(){
 return {...viewTradeEvidence(newTradeRun('unpaid'),'order'),storySteps:['meetingProposed','meetingAgreed','support']};
}
const row=(role,text)=>({id:crypto.randomUUID(),role,text});
test('an order update cannot supersede a stopped seller message or image',()=>{
 for(const image of [false,true]){
  const run=meeting();
  const last={...row('seller','方便联系吗？'),...(image?{hasImage:true}:{})};
  run.messages.push(last);
  assert.equal(canAdvanceTradeEvent(run,'handoverReady'),false);
  assert.equal(advanceTradeEvent(run,'handoverReady'),run);
  const checked=advanceTradeEvent(run,'supportFollowup');
  assert.ok(checked.storySteps.includes('supportFollowup'));
  assert.equal(checked.messages.at(-1).id,last.id);
  assert.equal(pendingTradeText(checked)?.messageId,image?undefined:last.id);
  const answered={...checked,messages:[...checked.messages,row('buyer','在这儿聊就行。')]};
  assert.ok(advanceTradeEvent(answered,'handoverReady').storySteps.includes('handoverReady'));
 }
});
test('a handover message may fill the last history slot but must never overflow it',()=>{
 const run=meeting();
 while(run.messages.length<99)run.messages.push(row('seller','在吗？'),row('buyer','在。'));
 const full=advanceTradeEvent(run,'handoverReady');
 assert.equal(full.messages.length,100);
 const atLimit={...run,messages:full.messages};
 assert.equal(canAdvanceTradeEvent(atLimit,'handoverReady'),false);
 const saved=advanceTradeEvent(atLimit,'handoverReady');
 assert.equal(saved,atLimit);
 assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[saved]})),[saved]);
});
