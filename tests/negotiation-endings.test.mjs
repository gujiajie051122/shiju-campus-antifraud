import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStoryTime} from '../lib/story-negotiation.ts';
import {makeJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {newTradeRun,viewTradeEvidence,readTradeHistory,finishTrade} from '../lib/trade-simulation.ts';
import {tradeStoryReply,tradeStoryReview} from '../lib/trade-story.ts';
import {advanceTradeEvent} from '../lib/story-events.ts';
import {tradeReviewInput,parseTradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
import {jobChapterEnding,tradeChapterEnding} from '../lib/story-endings.ts';
function say(r,text){const a=tradeStoryReply(r,text);assert.ok(a,text);return {...r,storySteps:a.steps,meetingPlan:a.meetingPlan,meetingProposal:a.meetingProposal,messages:[...r.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};}
function ready(){let r=viewTradeEvidence(newTradeRun('unpaid'),'order');r=say(say(r,'在图书馆见'),'可以');return advanceTradeEvent(r,'handoverReady');}
test('negated book defects and cancellation preserve agreed inspection',()=>{
 const r=ready();for(const text of ['没有发现缺页','没发现有缺页','未发现书况不符','不是书况不符','不是要取消交接','我没有打算取消交接','我没有打算换到食堂','有没有缺页']){const a=tradeStoryReply(r,text);assert.ok(a.steps.includes('handoverReady'),text);}
 assert.doesNotMatch(tradeStoryReply(r,'没有笔记').text,/笔记主要在/);assert.doesNotMatch(tradeStoryReply(r,'有没有缺页').text,/你说明目前没有/);
 assert.ok(!tradeStoryReply(r,'发现有缺页').steps.includes('handoverReady'));
});
test('Chinese and numeric schedule clocks agree without swallowing weekday numerals',()=>{
 assert.equal(normalizeStoryTime('周二晚上六点到九点，周六下午两点到五点'),'周二18:00到21:00，周六14:00到17:00');
 const r={...makeJobRun('authorized'),storySteps:['reschedule']};
 for(const text of ['周二晚上六点到九点可以，周六下午两点到五点也可以','周二18:00到21:00可以，周六14:00到17:00也可以'])assert.ok(jobStoryResponse(r,text).steps.includes('schedule'),text);
 assert.ok(!jobStoryResponse(r,'周二晚上六点半到九点可以，周六也可以').steps?.includes('schedule'));
 const confirmed={...r,storySteps:['reschedule','schedule']};assert.ok(!jobStoryResponse(confirmed,'周二不是不方便').removeSteps);
});
test('location questions keep old agreement until accepted, and confirmed place survives reload and review',()=>{
 let r=ready();r=say(r,'换到食堂门口怎么样');assert.ok(r.storySteps.includes('handoverReady'));assert.equal(r.meetingProposal.place,'食堂门口');
 r=say(r,'可以');assert.equal(r.meetingPlan.place,'食堂门口');assert.ok(!r.meetingProposal);assert.ok(!r.storySteps.includes('handoverReady'));
 r=say(r,'明天下午三点见');r=say(r,'可以');assert.equal(r.meetingPlan.time,'明天15:00');
 r=readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];assert.match(tradeStoryReply(r,'下一步呢').text,/食堂门口.*明天15:00/);
 r=advanceTradeEvent(r,'handoverReady');assert.match(tradeStoryReview(r).join(' '),/食堂门口/);
 const input=tradeReviewInput(finishTrade(r,{action:'pause',finding:'paid',basis:'order',reason:''}));assert.ok(parseTradeReviewInput(input));assert.match(tradeReflectionContext(input).candidates.find(x=>x.id==='story-journey').text,/食堂门口/);
 assert.equal(parseTradeReviewInput({...input,meetingPlan:{place:'陌生地点'}}),null);
});
test('direct changes pause old inspection and pending proposal cannot be silently accepted after another topic',()=>{
 let r=say(ready(),'改到图书馆东门见');assert.ok(r.storySteps.includes('meetingWithdrawn'));assert.equal(r.meetingProposal.place,'图书馆东门');
 r=say(r,'不取消交接');assert.equal(r.meetingProposal.place,'图书馆东门');
 r=say(r,'确认新安排');assert.equal(r.meetingPlan.place,'图书馆东门');assert.ok(r.storySteps.includes('meetingAgreed'));
 r=say(r,'明天六点见');r={...r,messages:[...r.messages,{id:'other',role:'buyer',text:'笔记主要在哪里？'}]};assert.ok(!tradeStoryReply(r,'可以')?.meetingPlan?.time);
 assert.equal(say(r,'按新安排').meetingPlan.time,'明天06:00');
});
test('unclear and impossible clocks do not replace an agreed plan',()=>{
 const r=ready();for(const text of ['下午三点见','明天25点见','明天18点70分见']){const a=tradeStoryReply(r,text);assert.ok(a.steps.includes('handoverReady'));assert.ok(!a.meetingProposal,text);}
});
test('chapter endings distinguish waiting for application, records, payment, and refund without inventing completion',()=>{
 assert.notEqual(jobChapterEnding({...makeJobRun('independent'),storySteps:['availabilitySent']}),jobChapterEnding({...makeJobRun('authorizedConflict'),storySteps:['availabilitySent']}));
 assert.match(jobChapterEnding({...makeJobRun('authorized'),storySteps:['workPackage','taskIssueExplained']}),/待核对/);
 const a={...newTradeRun(undefined,'refund','processing'),storySteps:['supportFollowup']};const b={...newTradeRun(undefined,'refund','notRequested'),storySteps:['supportFollowup']};assert.notEqual(tradeChapterEnding(a),tradeChapterEnding(b));assert.match(tradeChapterEnding(ready()),/尚未交书/);
});
