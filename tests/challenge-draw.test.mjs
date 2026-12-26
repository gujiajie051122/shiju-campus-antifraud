import test from 'node:test';
import assert from 'node:assert/strict';
import {nextJobChallenge,makeJobRun,jobEvent,jobStories,finishJob} from '../lib/job-workshop.ts';
import {readJobHistory} from '../lib/job-history.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {jobStoryResponse,withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms} from '../lib/job-story.ts';
import {drawTradeRun,viewTradeEvidence,readTradeHistory,finishTrade,tradeOutcome} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
import {advanceJobEvent,advanceTradeEvent} from '../lib/story-events.ts';
import {forkRun,sameCase,recordPoint} from '../lib/story-branches.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';

const first=()=>0, last=()=>0.99;
const reload=run=>(run.logs?readJobHistory:readTradeHistory)(JSON.stringify({version:1,runs:[run]}))[0];
const checked=['attachment','directory','contact'];
const freshJob=p=>makeJobRun(nextJobChallenge([],()=>p));
const verify=job=>checked.reduce((r,key)=>jobEvent(r,key,jobStories[r.mode][key]),job);
const freshSale=p=>drawTradeRun([drawTradeRun([])],undefined,()=>p);
const message=run=>(run.logs??run.messages).at(-1).text;

// Exercise the local conversation entry before scenario rules, then round-trip
// each accepted turn through the persisted history validator.
function say(run,text){
 const local=respondToFreeChat(run,text);
 if(local)return reload(recordPoint(run,local));
 if(run.logs){
  const a=jobStoryResponse(run,text);assert.ok(a,text);
  const storySteps=[...new Set([...(run.storySteps??[]).filter(s=>!a.removeSteps?.includes(s)),...(a.steps??[])])];
  return reload(recordPoint(run,{...jobEvent(jobEvent(run,'user',text),'actor',a.reply),...a.schedulePatch,storySteps}));
 }
 const a=tradeStoryReply(run,text);assert.ok(a,text);
 const messages=[...run.messages,{role:'seller',id:crypto.randomUUID(),text},{role:'buyer',id:crypto.randomUUID(),text:a.text}];
 return reload(recordPoint(run,{...run,messages,storySteps:a.steps,meetingPlan:a.meetingPlan,meetingProposal:a.meetingProposal}));
}
const play=(run,...turns)=>turns.reduce(say,run);

test('a new independent case can repeat or change, with no tell in the opening',()=>{
 const jobs=[0,.5,.99].map(freshJob);
 assert.deepEqual(jobs.map(r=>r.mode),['independent','authorized','authorizedConflict']);
 assert.equal(new Set(jobs.map(message)).size,1);
 assert.equal(nextJobChallenge([jobs[0]],first),jobs[0].mode);
 assert.notEqual(nextJobChallenge([jobs[0]],last),jobs[0].mode);
 const guided=drawTradeRun([],undefined,()=>assert.fail('guided lesson must not draw'));
 assert.equal(guided.payment,'unpaid');
 const refunds=[first,last].map(random=>drawTradeRun([], 'refund',random));
 assert.deepEqual(refunds.map(r=>r.refundStatus),['processing','notRequested']);
 assert.equal(message(refunds[0]),message(refunds[1]));
 assert.equal(drawTradeRun(refunds,undefined,last).payment,'unpaid');
 assert.deepEqual([first,last].map(random=>drawTradeRun([guided],undefined,random).payment),['unpaid','paid']);
 assert.equal(message(freshSale(0)),message(freshSale(.99)));
});

test('even a biased random source cannot starve a variant and forks do not bias future draws',()=>{
 for(const random of [first,last]){
  const jobs=[],sales=[],refunds=[];
  for(let i=0;i<24;i++){
   jobs.unshift(makeJobRun(nextJobChallenge(jobs,random)));
   sales.unshift(drawTradeRun(sales,undefined,random));
   refunds.unshift(drawTradeRun(refunds,'refund',random));
   if(i>=7){
    assert.equal(new Set(jobs.slice(0,8).map(r=>r.mode)).size,3);
    assert.equal(new Set(sales.slice(0,5).map(r=>r.payment)).size,2);
    assert.equal(new Set(refunds.slice(0,5).map(r=>r.refundStatus)).size,2);
   }
  }
 }
 const original=finishJob(freshJob(0),'pause');
 const replays=Array.from({length:9},()=>forkRun(original,0));
 const sale=finishTrade(freshSale(.99),{action:'pause',finding:'unknown',reason:''});
 const attempts=Array.from({length:9},()=>forkRun(sale,0));
 for(const random of [first,()=>.42,last]){
  assert.equal(nextJobChallenge([...replays,original],random),nextJobChallenge([original],random));
  assert.equal(drawTradeRun([...attempts,sale],undefined,random).payment,drawTradeRun([sale],undefined,random).payment);
 }
});

test('authorized interview remembers custom hours, rejects a conflicting shift and preserves the original on replay',()=>{
 let r=verify(freshJob(.5));
 r=play(r,'请发书面报酬说明','我想通过公开目录的邮箱确认入职意向');
 r=withJobStoryMail(r);
 const pending=say(r,'我想把排班改到周三晚上六点到九点，周五下午两点到五点');
 assert.ok(pending.scheduleProposal);
 assert.ok(!jobStoryResponse(pending,'可以？')?.schedulePatch?.schedulePlan);
 assert.ok(!say(pending,'不行').scheduleProposal);
 const other=say(pending,'工资怎么结算');
 assert.ok(!say(other,'可以').schedulePlan);
 r=say(pending,'可以');
 assert.deepEqual(r.schedulePlan,pending.scheduleProposal);
 r=advanceJobEvent(withJobConfirmedTerms(r),'workPackage');
 r=play(r,'周二有课','周五下午不行？','周五上午不方便','周三晚上六点到九点，周五下午两点到五点','那我周几上班？');
 assert.match(message(r),/书面确认.*周三18:00.*周五14:00/);
 assert.ok(r.storySteps.includes('workPackage')&&!r.scheduleProposal);
 const done=finishJob(r,'continue','','consistent',checked);
 assert.equal(jobOutcome(done).state,'confirmed');
 const alternate=say(forkRun(reload(done),0),'周五下午我去不了');
 assert.ok(!alternate.schedulePlan&&!alternate.storySteps.includes('workPackage')&&!alternate.storySteps.includes('confirmedTerms'));
 const paused=finishJob(alternate,'pause','','consistent',checked);
 assert.ok(sameCase(done,paused));
 assert.equal(jobOutcome(paused).state,'stopped');
 assert.ok(done.storySteps.includes('workPackage'));
});

for(const [p,mode,finding] of [[0,'independent','both'],[.99,'authorizedConflict','process']]){
 test(mode+' distinguishes contact authority from instructions, and a fresh application has its own ending',()=>{
  let r=verify(freshJob(p));
  assert.equal(r.mode,mode);
  r=play(r,'请发书面报酬说明','我不安装软件','我想通过公开目录的邮箱确认入职意向');
  assert.ok(r.storySteps.includes('decline')&&r.storySteps.includes('channel'));
  r=withJobStoryMail(r);
  const stopped=finishJob(r,'pause','只用公开渠道办理',finding,checked);
  assert.equal(jobOutcome(stopped).state,'verified');
  const risk=finishJob(forkRun(stopped,0),'continue','仍按附件继续',finding,checked);
  assert.equal(jobOutcome(risk).state,'risk');
  const applied=advanceJobEvent(withJobPublicFollowup(forkRun(stopped,0)),'applicationReply');
  const renewed=finishJob(reload(applied),'pause','另行申请',finding,checked);
  assert.ok(sameCase(stopped,renewed));
  assert.equal(jobOutcome(renewed).state,'public-application');
 });
}

for(const p of [0,.99]){
 test('pickup plans and changes never overwrite seller payment evidence at draw '+p,()=>{
  let r=viewTradeEvidence(freshSale(p),'order');
  const pending=say(r,'明天下午三点，食堂门口见');
  assert.ok(!tradeStoryReply(pending,'行？')?.meetingPlan);
  r=play(pending,'行','我后天没空','我明天上午有课','明天下午去不了？','那几点见？');
  assert.match(message(r),/食堂门口.*明天15:00/);
  const decision={action:'deliver',finding:r.payment,basis:'order',reason:'我确认了本人订单'};
  const done=finishTrade(r,decision);
  assert.equal(tradeOutcome(done).code,p?'verified':'risk');
  let branch=forkRun(reload(done),0);
  if(p)branch=advanceTradeEvent(branch,'handoverReady');
  branch=play(branch,'换到体育馆门口怎么样','不行','刚才说的是几点？');
  assert.match(message(branch),/食堂门口.*明天15:00/);
  if(p)assert.ok(branch.storySteps.includes('handoverReady'));
  branch=say(branch,'我明天去不了');
  assert.ok(!branch.meetingPlan&&!branch.storySteps.includes('handoverReady'));
  assert.equal(tradeOutcome(finishTrade(branch,decision)).code,p?'unresolved':'risk');
  const paused=finishTrade(branch,{...decision,action:'pause'});
  assert.ok(sameCase(done,paused));
  assert.equal(tradeOutcome(paused).code,p?'stopped':'blocked');
  assert.equal(done.meetingPlan.time,'明天15:00');
 });
}

for(const random of [first,last]){
 test('refund status survives a conversation and replay with a different action, draw '+random(),()=>{
  let r=drawTradeRun([],'refund',random);
  r=play(r,random===first?'我只走平台退款':'我先等平台原路退','你那边到账了吗');
  assert.match(message(r),/还没看到退款入账/);
  r=say(r,'到账后告诉我');
  if(random===first)assert.ok(r.promises.some(p=>p.key==='original'&&p.active));
  else assert.ok(r.storySteps.includes('refundPlatformRoute'));
  const d={action:'waitRefund',finding:r.refundStatus,reason:'通过平台处理'};
  assert.equal(tradeOutcome(finishTrade(r,d)).code,'refund-unverified');
  const done=finishTrade(viewTradeEvidence(r,'afterSale'),d);
  assert.equal(tradeOutcome(done).code,random===first?'refund-verified':'refund-needs-followup');
  const branch=forkRun(reload(done),0);
  const contact=finishTrade(branch,{...d,action:'contactSupport'});
  assert.ok(sameCase(done,contact));
  assert.equal(tradeOutcome(contact).code,'refund-verified');
  assert.equal(tradeOutcome(finishTrade(branch,{...d,action:'transfer'})).code,'refund-risk');
 });
}
