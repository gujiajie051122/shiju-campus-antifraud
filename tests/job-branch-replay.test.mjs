import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,jobStories,finishJob,jobEvidence,JOB_RUN_KEY} from '../lib/job-workshop.ts';
import {persistJobRun,readJobHistory,JOB_HISTORY_KEY} from '../lib/job-history.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {jobStoryResponse,canReadJobStoryMail,withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms} from '../lib/job-story.ts';
import {advanceJobEvent} from '../lib/story-events.ts';
import {splitPromiseQuestion} from '../lib/dialogue-promises.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {consultBeforeStory} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {choices,recordPoint,forkRun,sameCase} from '../lib/story-branches.ts';
import {jobReviewInput,parseJobReviewInput} from '../lib/job-reflection.ts';
import {jobOutcome} from '../lib/job-outcome.ts';

const last=r=>r.logs.at(-1).text;
const checks=['directory','contact','attachment'];
const noNetwork=()=>assert.fail('Offline replay must not invoke a model');

// Mirror the two separate UI saves (pending question, then completed answer).
// Rehydrate at every boundary so the replay sees the same data as a page reload.
function session(mode){
 const values=new Map();
 const storage={getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)};
 const current=()=>JSON.parse(storage.getItem(JOB_RUN_KEY));
 const history=()=>readJobHistory(storage.getItem(JOB_HISTORY_KEY));
 function save(next){
  persistJobRun(storage,recordPoint(current(),next));
  return current();
 }
 const check=key=>save(jobEvent(current(),key,jobStories[mode][key]));
 function replay(done,match){
  const index=choices(done).findIndex(point=>match.test(point.label));
  assert.ok(index>0,String(match));
  return save(forkRun(done,index));
 }
 async function say(text){
  const run=current();
  const local=respondToFreeChat(run,text);
  if(local)return save(local);
  const split=splitPromiseQuestion(run,text);
  const context=split?{...run,promises:split.promises}:run;
  const input=jobChatInput(context,split?.question??text);
  const pending=save(jobEvent(context,'user',text));
  const story=consultBeforeStory(input)?undefined:jobStoryResponse(pending,input.text);
  const rest=story?.remaining?.join('，');
  const request=rest?{...input,text:rest}:input;
  const signal=new AbortController().signal;
  const result=story&&!rest?undefined:await runWorkshop(request,null,signal,noNetwork,()=>generateJobChat(request,null,signal,noNetwork));
  const reply=[split?.ack,story?.reply,result?.reply].filter(Boolean).join('\n');
  const next={...jobEvent(pending,'actor',reply),...story?.schedulePatch};
  if(result?.lookup)next.logs.at(-1).lookup=result.lookup;
  if(story?.steps||story?.removeSteps)next.storySteps=[...new Set([...pending.storySteps.filter(s=>!story.removeSteps?.includes(s)),...(story.steps??[])])];
  return save(next);
 }
 save(makeJobRun(mode));
 return {save,current,check,history,say,replay};
}

test('group source, writing and refund evidence stay distinct after rolling back to the unopened attachment',async()=>{
 const {current,save,history,check,say,replay}=session('learning');
 assert.match(last(await say('你先讲讲群里怎么说的')),/招募图/);
 assert.match(last(await say('我不是问培训费，我问的是群消息谁发的')),/同学转.*最早.*没/);
 assert.match(last(await say('我刚才问的是原帖，不是群里截图')),/原帖.*没找到/);
 assert.match(last(await say('你提到那位同学，能出示他的聊天记录吗？')),/没有.*聊天记录/);
 check('attachment');
 assert.match(last(await say('我不交钱还可以试写吗')),/不用交钱.*不算报名/);
 assert.match(last(await say('你说试写免费，那为什么又说要交培训费？')),/试写.*不用交钱.*附件/);
 assert.match(last(await say('培训费能退的书面依据给我看下')),/没有.*书面.*给不了退款承诺/);
 check('directory');check('contact');
 const done=save(finishJob(current(),'pause','没看到正式退费承诺'));
 assert.ok(jobEvidence(done).complete);
 const before=replay(done,/查看附件/);
 assert.ok(!jobEvidence(before).attachment&&!jobEvidence(before).contact);
 assert.ok(!before.logs.some(l=>l.text.includes('退款承诺')));
 assert.equal(jobChatInput(before,'培训费有多少？').opened,false);
 const other=save(finishJob(await say('群里的图上就写了要交钱吗？'),'continue','只看了转发图'));
 assert.ok(sameCase(done,other));
 assert.equal(jobOutcome(other).state,'risk');
 assert.deepEqual(history().find(r=>r.id===done.id),done);
 assert.ok(!jobEvidence(other).complete);
});

for(const [mode,finding] of [['independent','both'],['authorizedConflict','process']]){
 test(mode+' does not mistake a declined contract for new evidence or transfer checklist items between branches',async()=>{
  const {save,current,check,say,history,replay}=session(mode);
  check('directory');
  let r=await say('不用给我合同，我想看你的授权材料');
  assert.ok(!r.storySteps.includes('terms'));
  assert.doesNotMatch(last(r),/名单上有我的名字|这次的授权名单上没有/);
  check('contact');check('attachment');
  r=await say('工作室授权的是你，还是你发的软件流程？');
  assert.match(last(r),mode==='independent'?/名单上没有我的名字/:/名单上有我的名字/);
  assert.match(last(r),/没有能证明工作室批准屏幕共享/);
  r=await say('先别发合同，先说工资');
  assert.ok(!r.storySteps.includes('terms'));
  assert.match(last(r),/32 元/);
  r=await say('我只是想看书面条件，不签合同');
  assert.ok(r.storySteps.includes('terms'));
  assert.match(last(r),/不算签约/);
  r=await say('你刚才的书面条件是谁开的？');
  assert.match(last(r),mode==='independent'?/信息服务中心.*委托材料/:/文化工作室/);
  assert.match(last(await say('这份确认单有双方签字吗？')),/没有双方签字盖章/);
  assert.match(last(await say('这份确认单有公章吗？')),/没有双方签字盖章/);
  assert.match(last(await say('这份确认单有试用期吗？')),/没有写试用期/);
  assert.deepEqual((await say('再发一遍确认单')).logs.at(-1).materials,['terms']);
  r=await say('我决定只走公开邮箱');
  assert.ok(canReadJobStoryMail(r));
  r=save(withJobStoryMail(r));
  r=save(withJobPublicFollowup(r));
  r=save(advanceJobEvent(r,'applicationReply'));
  const done=save(finishJob(r,'pause','改走公开申请',finding,checks));
  assert.equal(jobOutcome(done).state,'public-application');
  assert.ok(parseJobReviewInput(jobReviewInput(done)));
  const before=replay(done,/核实联系人/);
  assert.ok(!before.storySteps.length&&!before.promises&&!before.decision&&!before.finding&&!before.basis);
  assert.equal(canReadJobStoryMail(before),false);
  assert.equal(withJobStoryMail(before),before);
  assert.deepEqual(jobChatInput(before,'你有授权吗？').checks,['directory']);
  assert.equal(finishJob(before,'pause','不应使用尚未查看的材料',finding,checks),before);
  r=await say('你有招聘授权吗？');
  assert.match(last(r),/没有能给你核对的独立授权证明/);
  r=await say('我不需要书面条件了');
  assert.ok(!r.storySteps.includes('terms'));
  const alternate=save(finishJob(current(),'continue','只核对了目录','uncertain',['directory']));
  assert.equal(jobOutcome(alternate).state,'risk');
  assert.ok(sameCase(done,alternate));
  assert.deepEqual(history().find(item=>item.id===done.id),done);
  assert.ok(!jobReviewInput(alternate).storySteps.includes('applicationReply'));
 });
}

test('asking about cancelling keeps the signed-off schedule, a clear withdrawal pauses it, replay restores the task',async()=>{
 const {save,current,check,say,replay,history}=session('authorized');
 for(const key of checks)check(key);
 await say('请给我书面报酬和结算说明');
 await say('我决定只走公开邮箱');
 save(withJobStoryMail(current()));
 assert.ok(current().storySteps.includes('mail')&&!current().storySteps.includes('publicFollowup'));
 await say('周三晚上六点到九点、周五下午两点到五点');
 await say('确认新排班');
 save(withJobConfirmedTerms(current()));
 const ready=save(advanceJobEvent(current(),'workPackage'));
 assert.ok(ready.storySteps.includes('workPackage'));
 for(const line of ['我能不能取消排班？','撤回排班有什么后果？','我不是要取消排班','我不需要书面条件了']){
  const r=await say(line);
  assert.deepEqual(r.schedulePlan,ready.schedulePlan,line);
  assert.deepEqual(r.storySteps,ready.storySteps,line);
 }
 assert.match(last(await say('我现在已经入职了吗？')),/首份资料任务.*还没记录实际出勤/);
 const proposal=await say('我想改成周一下午三点到六点，周三晚上六点到九点，可以吗？');
 assert.ok(proposal.scheduleProposal&&proposal.storySteps.includes('workPackage'));
 assert.doesNotMatch(last(proposal),/你想确认岗位/);
 const declined=await say('不行');
 assert.ok(!declined.scheduleProposal&&declined.storySteps.includes('workPackage'));
 const cancelled=await say('我决定取消排班');
 assert.ok(!cancelled.schedulePlan&&!cancelled.storySteps.includes('workPackage')&&!cancelled.storySteps.includes('confirmedTerms'));
 const done=save(finishJob(cancelled,'pause','时段不合适','consistent',checks));
 assert.equal(jobOutcome(done).state,'stopped');
 const restored=replay(done,/我决定取消排班/);
 assert.deepEqual(restored.schedulePlan,ready.schedulePlan);
 assert.ok(restored.storySteps.includes('workPackage')&&!restored.storySteps.includes('scheduleChanged'));
 assert.ok(!restored.logs.some(l=>l.text==='我决定取消排班'));
 const other=save(finishJob(await say('那我周几上班？'),'continue','原安排可行','consistent',checks));
 assert.ok(sameCase(done,other));
 assert.equal(jobOutcome(other).state,'confirmed');
 assert.ok(parseJobReviewInput(jobReviewInput(other)));
 assert.deepEqual(history().find(r=>r.id===done.id),done);
 assert.equal(history().length,2);
});
