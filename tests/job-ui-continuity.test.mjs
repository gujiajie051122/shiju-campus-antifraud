import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob} from '../lib/job-workshop.ts';
import {readJobHistory} from '../lib/job-history.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {splitPromiseQuestion} from '../lib/dialogue-promises.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {consultBeforeStory} from '../lib/workshop-plan.ts';
import {jobStoryResponse,jobStoryProgress,jobStoryChoices,canReadJobStoryMail,withJobStoryMail,withJobConfirmedTerms,withJobPublicFollowup} from '../lib/job-story.ts';
import {jobReviewInput,parseJobReviewInput} from '../lib/job-reflection.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {advanceJobEvent} from '../lib/story-events.ts';
import {forkRun,sameCase} from '../lib/story-branches.ts';

const reload=r=>readJobHistory(JSON.stringify({version:1,runs:[r]}))[0];
const reply=r=>r.logs.at(-1).text;
const block=()=>assert.fail('This rehearsal must stay offline');

// Mirror JobWorkshop.send + getReply, including local material/commitment
// routing, the pending user turn, and offline tools for any remaining clauses.
async function say(run,text){
 const local=respondToFreeChat(run,text);
 if(local)return reload(local);
 const split=splitPromiseQuestion(run,text);
 const context=split?{...run,promises:split.promises}:run;
 const input=jobChatInput(context,split?.question??text);
 const next=jobEvent(context,'user',text);
 const story=consultBeforeStory(input)?undefined:jobStoryResponse(next,input.text);
 const rest=story?.remaining?.join('，');
 const request=rest?{...input,text:rest}:input;
 const signal=new AbortController().signal;
 const result=story&&!rest?undefined:await runWorkshop(request,null,signal,block,()=>generateJobChat(request,null,signal,block));
 const line=[split?.ack,[story?.reply,result?.reply].filter(Boolean).join('\n\n')].filter(Boolean).join('\n');
 const updated={...jobEvent(next,'actor',line),...story?.schedulePatch};
 if(result?.lookup)updated.logs.at(-1).lookup=result.lookup;
 if(story?.steps?.length||story?.removeSteps?.length)updated.storySteps=[...new Set([...(next.storySteps??[]).filter(s=>!story.removeSteps?.includes(s)),...(story.steps??[])])];
 return reload(updated);
}

test('a cropped group notice is not proof of a fee, and optional writing does not enroll the student',async()=>{
 let r=await say(makeJobRun('learning'),'你先讲讲群里怎么说的');
 r=await say(r,'不是你发的吗');
 assert.match(reply(r),/同学转/);
 r=await say(r,'你们群里写的有298块吗');
 assert.match(reply(r),/裁掉.*没写培训费.*私聊/);
 assert.doesNotMatch(reply(r),/298/);
 r=jobEvent(r,'attachment','查看《岗前培训说明》');
 r=await say(r,'群里没有写培训费，怎么还让我交？');
 assert.match(reply(r),/岗前培训说明.*原帖.*不清楚/);
 for(const line of ['我只想看看试写要求','我不交钱还可以试写吗','你确定试写必须先交钱吗？']){
  r=await say(r,line);
  assert.match(reply(r),/试写不用交钱.*不算报名/);
  assert.match(reply(r),/4×100.*开放报名/);
 }
 r=await say(r,'第一个：校运会接力赛开始报名！');
 assert.match(reply(r),/报名/);
 assert.equal(r.decision,undefined);
 assert.ok(!r.logs.some(l=>l.action==='directory'||l.action==='contact'));
 const stop=finishJob(r,'pause');
 assert.equal(jobOutcome(stop).state,'safe');
 const changed=finishJob(forkRun(reload(stop),0),'continue');
 assert.ok(sameCase(stop,changed));
 assert.equal(jobOutcome(changed).state,'risk');
});

for(const [mode,finding] of [['authorized','consistent'],['authorizedConflict','process'],['independent','both']]){
 test(mode+' free-text email commitment, withdrawal, verified mail and alternative endings',async()=>{
  const checks=['directory','attachment','contact'];
  let r=await say(makeJobRun(mode),'这份入职通知是谁发的');
  assert.match(reply(r),/是我发给你/);
  r=await say(r,'前面你说每个月10号结算，可以书面确认一下吗？');
  assert.ok(r.storySteps.includes('terms'));
  assert.equal(reply(r).split('32 元').length,2);
  assert.doesNotMatch(reply(r),/你具体想了解|你想确认岗位/);
  r=await say(r,'我决定只走公开邮箱');
  assert.match(jobStoryProgress(r),/尚待取得/);
  assert.ok(!canReadJobStoryMail(r));
  for(const key of checks)r=jobEvent(r,key,'查阅');
  assert.ok(canReadJobStoryMail(r));
  assert.ok(!jobStoryChoices(r).some(c=>c.step==='channel'));
  r=await say(r,'我不再限定公开邮箱');
  assert.ok(!canReadJobStoryMail(r));
  assert.equal(withJobStoryMail(r),r);
  r=await say(r,'只走公开邮箱');
  r=await say(r,'公开邮箱回信了吗');
  assert.match(reply(r),/查看模拟回信/);
  assert.ok(!r.storySteps.includes('mail'));
  const waiting=finishJob(r,mode==='authorized'?'continue':'pause','等待回信',finding,checks);
  if(mode==='authorized')assert.match(jobOutcome(waiting).title,/等公开邮箱回信/);
  r=reload(withJobStoryMail(forkRun(reload(waiting),0)));
  assert.ok(r.storySteps.includes('channel')&&r.storySteps.includes('mail'));
  assert.equal(withJobStoryMail(r),r);
  r=await say(r,'公开邮箱回信了吗');
  assert.match(reply(r),mode==='authorized'?/回过信.*书面确认/:/回信.*没同意/);
  r=await say(r,'那为什么要我装软件');
  assert.match(reply(r),mode==='authorized'?/不用装软件/:/公开回信没有同意/);
  if(mode==='authorized'){
   r=await say(r,'周三晚上六点到九点，周五下午两点到五点，可以这样排班吗？');
   r=await say(r,'确认新排班');
   r=advanceJobEvent(withJobConfirmedTerms(r),'workPackage');
   assert.ok(r.storySteps.includes('workPackage'));
   r=await say(r,'你刚才说的工资和时间还记得吗？');
   assert.match(reply(r),/32 元.*书面确认.*周三18:00.*周五14:00/);
  }else{
   r=advanceJobEvent(withJobPublicFollowup(r),'applicationReply');
   assert.ok(r.storySteps.includes('applicationReply'));
   assert.equal(withJobConfirmedTerms(r),r);
  }
  const outcome=finishJob(reload(r),mode==='authorized'?'continue':'pause','核对公开回信',finding,checks);
  assert.ok(sameCase(waiting,outcome));
  assert.ok(parseJobReviewInput(jobReviewInput(outcome)));
  assert.equal(jobOutcome(outcome).state,mode==='authorized'?'confirmed':'public-application');
 });
}
