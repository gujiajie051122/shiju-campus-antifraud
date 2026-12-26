import assert from 'node:assert/strict';
import test from 'node:test';
import {finishJob,jobEvent,makeJobRun} from '../lib/job-workshop.ts';
import {finishTrade,newTradeRun,viewTradeEvidence} from '../lib/trade-simulation.ts';
import {forkRun,recordPoint} from '../lib/story-branches.ts';
import {reviewFeedback,practiceTransfer,earlierMention} from '../lib/review-feedback.ts';
import {conversationMoment} from '../lib/review-journey.ts';
import {reviewSamples} from '../scripts/review-samples.mjs';
import {jobReviewInput} from '../lib/job-reflection.ts';
import {tradeReviewInput} from '../lib/trade-reflection.ts';

const job=(mode,...actions)=>actions.reduce((run,action)=>recordPoint(run,jobEvent(run,action,'查阅')),makeJobRun(mode));
const view=(run,key)=>recordPoint(run,viewTradeEvidence(run,key));
const decide=(run,action,finding,basis)=>finishTrade(run,{action,finding,reason:'',...(basis?{basis}:{})});
const feedback=(run,...history)=>reviewFeedback(run,history);

test('job | a callback, an independent check and a cited check are three different steps',()=>{
 const start=job('authorized','sender','attachment','directory');
 const first=finishJob(start,'pause','','uncertain',[]);
 assert.equal(feedback(first).goal.id,'source');
 assert.match(feedback(first).goal.observed,/回拨/);
 const retry=jobEvent(forkRun(first,0),'contact','核对授权');
 const second=finishJob(retry,'pause','','consistent',['directory','attachment']);
 assert.equal(feedback(second,first).goal.id,'cite-contact');
 assert.match(feedback(second,first).progress,/公开渠道核对授权/);
 const third=finishJob(forkRun(second,0),'pause','','consistent',['directory','attachment','contact']);
 assert.equal(feedback(third,first,second).goal,undefined);
 assert.match(feedback(third,first,second).progress,/授权名单支持身份/);
 assert.equal(feedback(third,first).progress,undefined);
 assert.equal(feedback(third,{...second,mode:'independent'}).progress,undefined);
 // A different claim may no longer need the old citation. It has not been added.
 const uncertain=finishJob(forkRun(second,0),'pause','','uncertain',[]);
 assert.equal(feedback(uncertain,second).progress,undefined);
});

test('job | distinguish simulating an install, checking before acting and redoing only the decision',()=>{
 const start=job('authorizedConflict','attachment','install','directory','contact');
 const original=finishJob(start,'continue','','consistent',['directory','contact','attachment']);
 const first=feedback(original).goal;
 assert.equal(first.id,'install');
 assert.match(first.observed,/之后才补查/);
 const late=finishJob(forkRun(original,0),'pause','','process',['directory','attachment']);
 assert.equal(feedback(late,original).progress,undefined);
 const back=forkRun(original,3);
 assert.equal(back.logs.some(l=>l.action==='install'),false);
 const checked=jobEvent(jobEvent(back,'directory','查目录'),'contact','查名单');
 const safer=finishJob(checked,'pause','','process',['directory','attachment']);
 assert.match(feedback(safer,original).progress,/暂停安装/);
 assert.equal(feedback(safer,original).goal,undefined);
 const noEvidence=finishJob(back,'exit','','uncertain',[]);
 assert.equal(feedback(noEvidence,original).progress,undefined);
});

test('job | track the decision supported by a pair of materials, without inventing a missing check',()=>{
 const checked=job('learning','attachment','directory');
 const first=finishJob(checked,'continue');
 assert.equal(feedback(first).goal.track,'fee');
 assert.match(feedback(first).goal.observed,/预交培训费/);
 const stop=finishJob(forkRun(first,0),'pause');
 assert.match(feedback(stop,first).progress,/暂停原流程/);
 assert.equal(feedback(stop,first).goal.track,'identity');
 const lost=finishJob(forkRun(first,1),'continue');
 assert.equal(feedback(lost,first).progress,undefined);
 const hiring=job('authorizedConflict','contact','directory','attachment');
 assert.equal(feedback(finishJob(hiring,'pause','','process',['contact'])).goal.id,'cite-process');
 assert.equal(feedback(finishJob(hiring,'pause','','identity',['contact'])).goal.id,'finding');
});

test('sale | an unopened order stays hidden, and a changed action alone cannot earn credit for reading it',()=>{
 const first=decide(view(newTradeRun(),'screenshot'),'deliver','paid','screenshot');
 assert.deepEqual(feedback(first),feedback({...first,payment:'paid'}));
 const transfer=practiceTransfer(first,'receipt',[true,false]);
 assert.match(transfer.lead,/第 2 题/);
 assert.notEqual(transfer.prompt,feedback(first).goal.next);
 assert.deepEqual(transfer,practiceTransfer({...first,payment:'paid'},'receipt',[true,false]));
 assert.doesNotMatch(transfer.prompt,/待付款|已付款/);
 assert.equal(feedback(first).goal.id,'open');
 const actionOnly=decide(forkRun(first,0),'pause','unknown','insufficient');
 assert.equal(feedback(actionOnly,first).progress,undefined);
 const revised=view(forkRun(first,0),'order');
 const second=decide(revised,'deliver','paid','screenshot');
 assert.match(feedback(second,first).progress,/打开本人卖家订单/);
 assert.equal(feedback(second,first).goal.id,'read');
 assert.doesNotMatch(feedback(second).goal.observed,/截图后/);
 const timed={...second,activity:{screenshot:'2026-01-01T10:00:00Z',order:'2026-01-01T10:01:00Z'}};
 assert.match(feedback(timed).goal.observed,/截图后/);
 const back=decide(forkRun(second,1),'pause','unknown','insufficient');
 assert.equal(back.orderViewed,false);
 assert.equal(feedback(back,second).progress,undefined);
 const third=decide(forkRun(second,0),'deliver','unpaid','screenshot');
 assert.equal(feedback(third,second).goal.id,'hold');
 const fourth=decide(forkRun(third,0),'pause','unpaid','screenshot');
 assert.equal(feedback(fourth,third).goal.id,'cite');
 const fixed=decide(forkRun(fourth,0),'pause','unpaid','order');
 assert.equal(feedback(fixed,fourth).goal,undefined);
 assert.match(feedback(fixed,fourth).progress,/引用自己的收款记录/);
});

test('sale | payment cannot settle a paused meeting or a book with missing pages',()=>{
 const base=view(newTradeRun('unpaid'),'order');
 const choice=storySteps=>decide({...base,storySteps},'deliver','paid','order');
 assert.match(feedback(choice(['meetingWithdrawn'])).goal.observed,/暂停过交接/);
 const held=choice(['bookIssueHold','meetingWithdrawn','missingPages']);
 assert.equal(feedback(held).goal.track,'handover');
 assert.match(feedback(held).goal.next,/缺失的页码/);
 assert.equal(feedback(choice([])).goal,undefined);
});

test('refund | track channel, locating the refund, reading and following up separately',()=>{
 const start=newTradeRun(undefined,'refund','processing');
 start.messages.push({role:'buyer',id:'code',text:'收款码',refundCode:true});
 const original=decide(view(start,'order'),'transfer','unknown');
 assert.equal(feedback(original).goal.id,'channel');
 const changed=decide(forkRun(original,0),'waitRefund','unknown');
 assert.equal(feedback(changed,original).progress,undefined);
 assert.equal(feedback(changed).goal.id,'open');
 assert.deepEqual(feedback(changed),feedback({...changed,refundStatus:'processing'}));
 const checked=view(forkRun(original,0),'afterSale');
 const verify=decide(checked,'waitRefund','processing');
 assert.match(feedback(verify,original).progress,/原订单内/);
 assert.equal(feedback(verify).goal.id,'read');
 const wait=decide(forkRun(verify,0),'waitRefund','notRequested');
 assert.equal(feedback(wait,verify).goal.id,'followup');
 const final=decide(forkRun(wait,0),'contactSupport','notRequested');
 assert.equal(feedback(final,wait).goal,undefined);
 assert.match(feedback(final,wait).progress,/向平台核实/);
});

test('four-turn sessions | earlier quotes and practice feedback stay local, no run or cloud payload changes',()=>{
 const samples=reviewSamples();
 for(const {run,body,context} of samples){
  const before=structuredClone(run);
  const track=feedback(run).goal?.track??context.training[0].id;
  assert.ok(context.training.some(t=>t.id===track));
  const moment=conversationMoment(run,track);
  if(moment)earlierMention(run,track,moment.round);
  const pass=practiceTransfer(run,track,[true,true]);
  const retry=practiceTransfer(run,track,[false,true]);
  assert.match(pass.lead,/两题都答对/);
  assert.match(retry.lead,/第 1 题/);
  assert.ok(retry.prompt.length>10);
  assert.deepEqual(run,before);
  assert.deepEqual(run.logs?jobReviewInput(run):tradeReviewInput(run),body.jobInput??body.tradeInput);
 }
 const {run}=samples[0];
 assert.equal(earlierMention(run,'fee',1),undefined);
 assert.equal(earlierMention(run,'fee',3).round,1);
 assert.equal(reviewFeedback(makeJobRun('learning'),[]),undefined);
});
