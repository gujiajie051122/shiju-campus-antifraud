import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {newTradeRun,viewTradeEvidence,readTradeHistory,finishTrade} from '../lib/trade-simulation.ts';
import {tradeStoryReply,tradeStoryReview} from '../lib/trade-story.ts';
import {normalizeStoryTime} from '../lib/story-negotiation.ts';
import {tradeReviewInput,parseTradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
function say(r,text){const a=tradeStoryReply(r,text);assert.ok(a,text);return {...r,storySteps:a.steps,meetingPlan:a.meetingPlan,meetingProposal:a.meetingProposal,messages:[...r.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};}
const ready=()=>({...viewTradeEvidence(newTradeRun('unpaid'),'order'),storySteps:['meetingProposed','meetingAgreed','handoverReady']});
test('explicit reference preserves the negotiated place after another topic',()=>{
 let r=say(say(ready(),'改到食堂门口见'),'确认新安排');r=say(r,'明天下午三点见');r=say(r,'可以');r=say(r,'书上有笔记');
 const a=tradeStoryReply(r,'刚才说的地点可以');assert.match(a.text,/食堂门口/);assert.doesNotMatch(a.text,/图书馆正门|具体时间还没定/);assert.equal(a.meetingPlan.time,'明天15:00');
 r=say(r,'换到宿舍楼下怎么样');r=say(r,'取消新提议');assert.ok(!r.meetingProposal);assert.equal(r.meetingPlan.place,'食堂门口');assert.ok(r.storySteps.includes('meetingAgreed'));
 r=readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];const done=finishTrade(r,{action:'pause',finding:'paid',basis:'order',reason:''});assert.doesNotMatch(tradeStoryReview(done).join(' '),/可以提交/);const input=tradeReviewInput(done);assert.ok(parseTradeReviewInput(input));assert.match(tradeReflectionContext(input).candidates.find(x=>x.id==='story-journey').text,/食堂门口/);
});
test('withdrawing an unaccepted question keeps a legacy agreement and a direct change stays suspended',()=>{
 let r=say(ready(),'换到食堂门口怎么样');r=say(r,'不改了');assert.match(r.messages.at(-1).text,/保留原/);assert.ok(r.storySteps.includes('handoverReady'));assert.ok(!r.meetingProposal);
 r=say(ready(),'改到食堂门口');r=say(r,'撤回新安排');assert.ok(!r.meetingProposal);assert.ok(r.storySteps.includes('meetingWithdrawn'));assert.match(r.messages.at(-1).text,/仍|重新/);
});
test('alternative places, multiple clocks and malformed clocks require clarification without replacing arrangements',()=>{
 for(const text of ['食堂门口还是宿舍楼下','食堂门口，还是宿舍楼下','明天下午三点，或者四点','明天下午三点或四点见','明天下午三点到四点','明天100点在食堂门口见']){
  const a=tradeStoryReply(ready(),text);assert.ok(a,text);assert.ok(!a.meetingProposal,text);assert.ok(a.steps.includes('handoverReady'),text);assert.match(a.text,/明确|具体|哪|一个|选择/);
 }
});
test('clock periods cannot leak across different weekdays',()=>{
 assert.equal(normalizeStoryTime('周二晚上六点到九点，周六两点到五点'),'周二18:00到21:00，周六2:00到5:00');
 assert.equal(normalizeStoryTime('明天100点'),'明天100点');
 const r={...makeJobRun('authorized'),storySteps:['reschedule']};assert.ok(!jobStoryResponse(r,'周二晚上六点到九点可以，周六两点到五点也可以').steps?.includes('schedule'));
});
test('schedule questions do not withdraw tasks while actual refusals still do',()=>{
 const r={...makeJobRun('authorized'),storySteps:['terms','channel','mail','reschedule','schedule','confirmedTerms','workPackage']};
 for(const text of ['周二不方便吗','取消排班会怎么办','你说取消排班是什么意思'])assert.ok(!jobStoryResponse(r,text).removeSteps?.length,text);
 assert.ok(jobStoryResponse(r,'周二我不方便').removeSteps.includes('workPackage'));
});
