import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob,isJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse,jobStoryProgress,withJobStoryMail,withJobConfirmedTerms} from '../lib/job-story.ts';
import {advanceJobEvent,advanceTradeEvent} from '../lib/story-events.ts';
import {jobReviewInput,parseJobReviewInput,jobReflectionContext} from '../lib/job-reflection.ts';
import {newTradeRun,viewTradeEvidence,readTradeHistory,finishTrade} from '../lib/trade-simulation.ts';
import {tradeStoryReply,tradeStoryReview} from '../lib/trade-story.ts';
import {tradeReviewInput,parseTradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
function say(run,text){const a=jobStoryResponse(run,text);assert.ok(a,text);return {...jobEvent(jobEvent(run,'user',text),'actor',a.reply),storySteps:[...new Set([...(run.storySteps??[]).filter(s=>!a.removeSteps?.includes(s)),...(a.steps??[])])]};}
function ready(){let r=makeJobRun('authorized');for(const a of ['directory','contact','attachment'])r=jobEvent(r,a,'checked');return advanceJobEvent(withJobConfirmedTerms(withJobStoryMail({...r,storySteps:['terms','channel','reschedule','schedule']})),'workPackage');}
function tradeSay(run,text){const a=tradeStoryReply(run,text);assert.ok(a,text);return {...run,storySteps:a.steps,messages:[...run.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};}
test('task acknowledgement plus schedule withdrawal clears dependent states and survives restoration and review',()=>{
 for(const text of ['任务我看了，但刚才的排班不行','资料包收到了不过我要取消排班','任务看了排班不方便，而且工资什么时候结算']){
  let r=say(ready(),text);assert.ok(r.storySteps.includes('scheduleChanged'),text);for(const s of ['schedule','confirmedTerms','workPackage'])assert.ok(!r.storySteps.includes(s),text);
  r=JSON.parse(JSON.stringify(r));assert.ok(isJobRun(r));assert.match(jobStoryProgress(r),/暂停/);assert.match(jobStoryResponse(r,'资料任务下一步怎么办').reply,/尚未|重新|暂停/);
  const input=jobReviewInput(finishJob(r,'pause'));assert.ok(parseJobReviewInput(input));assert.match(jobReflectionContext(input).candidates.find(c=>c.id==='story-journey').text,/原排班确认及任务安排暂停/);
  r=say(r,'周二18点到21点可以，周六也可以');assert.ok(!r.storySteps.includes('workPackage'));r=withJobConfirmedTerms(r);assert.ok(!r.storySteps.includes('workPackage'));r=advanceJobEvent(r,'workPackage');assert.ok(r.storySteps.includes('workPackage'));assert.ok(r.storySteps.includes('scheduleChanged'));
 }
});
test('hypothetical or negated cancellation does not withdraw tasks and later explicit reversal wins',()=>{
 for(const text of ['任务看了，但我不打算取消排班','如果取消排班，资料任务怎么办','任务看了不过刚才说的两个时段都可以']){const r=say(ready(),text);assert.ok(r.storySteps.includes('workPackage'),text);}
 let r=say(ready(),'取消排班，然后周二18点到21点可以，周六也可以');assert.ok(r.storySteps.includes('schedule'));assert.ok(!r.storySteps.includes('confirmedTerms'));assert.ok(!r.storySteps.includes('workPackage'));
 r=say(ready(),'周二18点到21点可以，周六也可以，但是取消排班');assert.ok(!r.storySteps.includes('schedule'));
});
test('trade changes invalidate inspection, persist through reload, and require a fresh inspection agreement',()=>{
 let r=viewTradeEvidence(newTradeRun('unpaid'),'order');r=tradeSay(tradeSay(r,'图书馆见'),'可以');r=advanceTradeEvent(r,'handoverReady');assert.ok(r.storySteps.includes('handoverReady'));
 for(const text of ['我看过订单了但先不交接','书况不符，暂不见面','改到图书馆东门见']){
  let changed=tradeSay(r,text);assert.ok(!changed.storySteps.includes('handoverReady'));assert.ok(!changed.storySteps.includes('meetingAgreed'));assert.ok(changed.storySteps.includes('meetingChanged'));
  changed=readTradeHistory(JSON.stringify({version:1,runs:[changed]}))[0];assert.match(tradeStoryReply(changed,'验书还继续吗').text,/暂停/);
  changed=tradeSay(tradeSay(changed,'图书馆正门见'),'可以');assert.ok(changed.storySteps.includes('meetingAgreed'));assert.ok(!changed.storySteps.includes('handoverReady'));assert.match(tradeStoryReview(changed).join(' '),/不会自动恢复/);
  const done=finishTrade(changed,{action:'pause',finding:'paid',basis:'order',reason:''});const input=tradeReviewInput(done);assert.ok(parseTradeReviewInput(input));assert.match(tradeReflectionContext(input).candidates.find(c=>c.id==='story-journey').text,/不会自动恢复/);
  changed=advanceTradeEvent(changed,'handoverReady');assert.ok(changed.storySteps.includes('handoverReady'));
 }
 for(const text of ['如果书况不符，先不交接','书况不符怎么办','发现缺页会怎样','书有缺页吗'])assert.ok((tradeStoryReply(r,text)?.steps??r.storySteps).includes('handoverReady'),text);
});
