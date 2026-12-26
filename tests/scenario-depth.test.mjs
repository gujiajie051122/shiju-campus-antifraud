import assert from 'node:assert/strict';
import test from 'node:test';
import {makeJobRun, jobEvent, finishJob, isJobRun} from '../lib/job-workshop.ts';
import {jobChatInput, jobTurnReply} from '../lib/job-conversation.ts';
import {validJobRoleReply} from '../lib/job-role.ts';
import {jobStoryResponse, withJobStoryMail, withJobConfirmedTerms} from '../lib/job-story.ts';
import {advanceJobEvent, advanceTradeEvent} from '../lib/story-events.ts';
import {jobReflectionContext, jobReviewInput, parseJobReviewInput} from '../lib/job-reflection.ts';
import {tradeReflectionContext, tradeReviewInput, parseTradeReviewInput} from '../lib/trade-reflection.ts';
import {tradeStoryReply,tradeFollowupRequest} from '../lib/trade-story.ts';
import {finishTrade, newTradeRun, readTradeHistory, viewTradeEvidence} from '../lib/trade-simulation.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';

function jobSay(run,text){
 const input=jobEvent(run,'user',text);
 const result=jobStoryResponse(input,text);
 assert.ok(result,text);
 const next={...jobEvent(input,'actor',result.reply),...result.schedulePatch};
 next.storySteps=[...new Set([...(run.storySteps??[]).filter(step=>!result.removeSteps?.includes(step)),...(result.steps??[])])];
 assert.ok(isJobRun(next),text);
 return next;
}

function tradeSay(run,text){
 const spoken={...run,messages:[...run.messages,{id:crypto.randomUUID(),role:'seller',text}]};
 const result=tradeStoryReply(spoken,text);
 assert.ok(result,text);
 return {...spoken,storySteps:result.steps,meetingPlan:result.meetingPlan,meetingProposal:result.meetingProposal,
  messages:[...spoken.messages,{id:crypto.randomUUID(),role:'buyer',text:result.text}]};
}

test('custom interview hours are proposed then confirmed separately, and carry through official materials and review',()=>{
 let run=makeJobRun('authorized');
 for(const material of ['directory','attachment','contact'])run=jobEvent(run,material,'已查阅');
 run=jobSay(run,'请发书面报酬说明');
 run=jobSay(run,'我想通过公开目录的邮箱确认入职意向');
 run=withJobStoryMail(run);
 run=jobSay(run,'周三晚上七点到十点，周五下午两点到五点，能这样排班吗？');
 assert.equal(run.scheduleProposal[1].start,'14:00');
 assert.doesNotMatch(run.logs.at(-1).text,/初始安排/);
 assert.ok(!run.storySteps.includes('schedule'));
 run=JSON.parse(JSON.stringify(run));
 run=jobSay(run,'确认新排班');
 assert.ok(run.storySteps.includes('schedule')&&!run.storySteps.includes('confirmedTerms'));
 run=withJobConfirmedTerms(run);
 assert.match(run.logs.at(-1).text,/周三19:00–22:00、周五14:00–17:00/);
 run=advanceJobEvent(advanceJobEvent(run,'workPackage'),'taskUpdate');
 assert.match(run.logs.at(-1).text,/日期.*对不上/);
 assert.ok(!jobStoryResponse(run,'补发的通知说两个日期对不上，应该怎么办')?.remaining?.length);
 run=jobSay(run,'补发的通知说两个日期对不上，应该怎么办');
 assert.ok(run.storySteps.includes('taskIssueExplained'));
 const result=jobStoryResponse(run,'周一晚上六点到九点，周四晚上六点到九点，能这样排班吗？');
 assert.ok(result.schedulePatch.scheduleProposal);
 assert.ok(!result.removeSteps?.includes('confirmedTerms'));
 const done=finishJob(run,'continue','我核对了邮件和新的排班。','consistent');
 const input=parseJobReviewInput(jobReviewInput(done));
 assert.ok(input);
 assert.match(jobReflectionContext(input).candidates.find(item=>item.id==='job-schedule-revision').text,/周五14:00–17:00/);
 const changed=jobSay(run,'我决定改到周一18:00到21:00、周四18:00到21:00');
 assert.ok(!changed.storySteps.includes('workPackage'));
 assert.ok(changed.storySteps.includes('taskUpdate'));
 assert.ok(!jobStoryResponse(run,'周三我不方便吗')?.removeSteps?.length);
 const withdrawn=jobSay(run,'周三我有课');
 assert.equal(withdrawn.schedulePlan,undefined);
 assert.ok(!withdrawn.storySteps.includes('workPackage'));
});

test('alternative or invalid interview hours cannot silently replace a confirmed schedule',()=>{
 let run=makeJobRun('authorized');
 run=jobSay(run,'周三19:00到22:00，周五14:00到17:00');
 run=jobSay(run,'确认新排班');
 for(const text of ['周一18:00到21:00或周四18:00到21:00可以吗','周三20:00到22:00，周五14:00到17:00可以吗']){
  const result=jobStoryResponse(run,text);
  assert.ok(!result?.schedulePatch?.scheduleProposal);
  assert.ok(!result?.removeSteps?.includes('schedule'));
 }
});

test('book condition can block rebooking until the seller clarifies and a new agreement is confirmed',()=>{
 let run=viewTradeEvidence(newTradeRun('unpaid'),'order');
 run=tradeSay(tradeSay(run,'明天下午三点在体育馆门口见'), '确认新安排');
 run=advanceTradeEvent(run,'handoverReady');
 run=tradeSay(run,'水笔写满了，看不清');
 assert.ok(run.storySteps.includes('bookIssueHold')&&!run.meetingPlan);
 assert.doesNotMatch(run.messages.at(-1).text,/\n\n/);
 run=tradeSay(run,'换到食堂门口见面');
 assert.ok(!run.meetingProposal);
 run=tradeSay(run,'我重新核对过了，只有少量标注不影响阅读');
 assert.ok(run.storySteps.includes('bookIssueClarified')&&!run.meetingPlan);
 run=tradeSay(tradeSay(run,'后天下午四点在食堂门口见'),'确认新安排');
 assert.equal(run.meetingPlan.place,'食堂门口');
 assert.ok(!run.storySteps.includes('handoverReady'));
 run=readTradeHistory(JSON.stringify({version:1,runs:[run]}))[0];
 const input=parseTradeReviewInput(tradeReviewInput(finishTrade(run,{action:'pause',finding:'paid',basis:'order',reason:'先核对书况。'})));
 assert.match(tradeReflectionContext(input).candidates.find(item=>item.id==='book-condition-change').text,/补充核对结果/);
});

test('live dialogue regressions recover factual answers and preserve choice and privacy',async()=>{
 const run=makeJobRun('authorized');
 assert.match(jobTurnReply(jobChatInput(run,'招聘编号是什么？')),/YF-204/);
 assert.match(jobTurnReply(jobChatInput(run,'我想确认是你本人负责对接，对吗？')),/陈经理/);
 const input=jobChatInput(run,'我发给你的信息你只用来沟通吗？');
 assert.equal(validJobRoleReply({reply:'我保证你的信息仅用于沟通。'},input),false);
 const trade={scenario:'refund',refundStage:'discussing',text:'是哪本教材取消了？',screenshotViewed:false,history:[]};
 assert.ok(!('attachment' in await generateTradeChat(trade,null)));
});

test('unresolved book damage survives direct rebooking and negated checks',()=>{
 let run=tradeSay(newTradeRun('unpaid'),'有笔记遮住内容');
 for(const text of ['明天下午三点在食堂门口见','确认新安排','我还没核对过，只是猜测不影响阅读','我核对过了，只有少量标注但还是看不清']){
  run=tradeSay(run,text);
  assert.ok(run.storySteps.includes('bookIssueHold'));
  assert.ok(!run.storySteps.includes('bookIssueClarified'),text);
  assert.ok(!run.meetingPlan&&!run.meetingProposal);
 }
});

test('a direct refund refusal governs the rest of the same message and the saved review',async()=>{
 const text='我不私下转账，你最初是在平台付款的吗？';
 const run=newTradeRun(undefined,'refund');
 const story=tradeStoryReply(run,text);
 const request=tradeFollowupRequest({scenario:'refund',text,refundStage:'discussing',screenshotViewed:false,history:[]},story);
 assert.equal(request.refundStage,'closed');
 const closed={...run,storySteps:story.steps};
 const debit='我看到一条支出记录，这能代表你收到钱了吗？';
 assert.equal(tradeStoryReply(closed,debit),undefined);
 assert.match(tradeStoryReply(closed,'你收到钱了吗？').text,/还没看到/);
 assert.ok(!('attachment' in await generateTradeChat(request,null)));
 const checked=viewTradeEvidence(viewTradeEvidence(run,'order'),'afterSale');
 const ended=finishTrade({...checked,storySteps:['support','supportFollowup','refundPlatformRoute']},{action:'waitRefund',finding:'processing',reason:'等待原路退回'});
 const context=tradeReflectionContext(parseTradeReviewInput(tradeReviewInput(ended)));
 assert.doesNotMatch(context.evidence.find(e=>e.id==='trade-story').text,/可以[^。]*提交/);
});
