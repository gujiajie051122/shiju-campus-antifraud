import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,jobStories,finishJob,JOB_RUN_KEY} from '../lib/job-workshop.ts';
import {persistJobRun,readJobHistory,JOB_HISTORY_KEY} from '../lib/job-history.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {jobStoryResponse,jobStoryProgress,withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms} from '../lib/job-story.ts';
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


const days=r=>r.schedulePlan?.map(s=>s.day);
async function task(){
 const s=session('authorized');
 for(const key of checks)s.check(key);
 await s.say('请把工资和结算写成书面说明');
 assert.ok(s.current().storySteps.includes('terms'));
 await s.say('我决定只走公开邮箱');
 s.save(withJobStoryMail(s.current()));
 await s.say('周三晚上六点到九点、周五下午两点到五点');
 await s.say('确认新排班');
 s.save(withJobConfirmedTerms(s.current()));
 assert.ok(s.save(advanceJobEvent(s.current(),'workPackage')).storySteps.includes('workPackage'));
 return s;
}
async function detour(s){
 for(const topic of ['你们是哪个公司','具体工作内容是什么','谁是招聘联系人','工资怎么结算？','请把书面报酬说明再发一次','工作室授权的是你，还是你发的软件流程？','你手里的确认单是谁开的？','入职通知是谁发的？','有正式盖章的合同吗？','你说的是每月几号发工资？','之前聊过的工资和时间还记得吗？','公开邮箱回信了吗？']){
  const r=await s.say(topic);
  assert.ok(last(r).length>0,topic);
 }
}

test('reported advice, correction, day-specific followups and declining only the proposal keep written hours',async()=>{
 const s=await task();
 const before=s.current();
 for(const line of ['导师建议我取消排班，但我只想先了解报酬','辅导员刚才说，取消排班。我本人还没决定','我之前没有同意取消排班','并不是说要取消排班，是想确认排班时间','不是改成周一，我是问你周三几点开始']){
  const r=await s.say(line);
  assert.deepEqual(r.storySteps,before.storySteps,line);
  assert.deepEqual(r.schedulePlan,before.schedulePlan,line);
  assert.equal(r.scheduleProposal,undefined,line);
 }
 assert.match(last(s.current()),/周三18:00/);
 assert.match(last(await s.say('那周五呢？')),/周五14:00–17:00/);
 const unclear=await s.say('周五改到周一或周四可以吗？');
 assert.ok(!unclear.scheduleProposal&&unclear.storySteps.includes('workPackage'));
 const proposed=await s.say('我想把周五换到周六，时间不变');
 assert.deepEqual(proposed.scheduleProposal.map(x=>x.day),['周三','周六']);
 assert.deepEqual(days(proposed),['周三','周五']);
 assert.match(jobStoryProgress(proposed),/周六14:00.*待确认/);
 const repeated=await s.say('周六还有我的班吗？');
 assert.match(last(repeated),/不在当前排班.*新提议.*14:00.*还没有确认/);
 for(const line of ['那按新排班？','行','刚才说的两个时段都可以']){
  const r=await s.say(line);
  assert.deepEqual(r.scheduleProposal,proposed.scheduleProposal);
  assert.deepEqual(r.schedulePlan,before.schedulePlan);
 }
 const refused=await s.say('我取消的是上次提出的新排班，不是原来的');
 assert.ok(!refused.scheduleProposal);
 assert.deepEqual(refused.storySteps,before.storySteps);
 const first=s.save(finishJob(refused,'continue','按已经确认的时间安排','consistent',checks));
 const restored=s.replay(first,/我取消的是上次/);
 assert.deepEqual(restored.scheduleProposal,proposed.scheduleProposal);
 const changed=await s.say('那按新排班');
 assert.ok(!changed.storySteps.includes('workPackage')&&!changed.storySteps.includes('confirmedTerms'));
 assert.deepEqual(days(changed),['周三','周六']);
 const second=s.save(finishJob(changed,'continue','等待书面更新','consistent',checks));
 assert.ok(sameCase(first,second));
 assert.match(jobOutcome(first).description,/收到首份资料任务/);
 assert.match(jobOutcome(second).description,/周六14:00.*仍需书面确认/);
 assert.notEqual(jobOutcome(first).title,jobOutcome(second).title);
 assert.deepEqual(s.history().find(r=>r.id===first.id),first);
});

test('resuming after long interruptions uses this branch’s previous hours, never a generic Tuesday slot',async()=>{
 const s=await task();
 const original=s.current().schedulePlan;
 const withdrawn=await s.say('我决定取消排班');
 assert.ok(!withdrawn.schedulePlan&&!withdrawn.storySteps.includes('workPackage'));
 await detour(s);await detour(s);
 assert.ok(s.current().logs.length>50);
 assert.match(last(await s.say('我现在还有班吗？')),/暂停/);
 const pending=await s.say('就按刚才说的两个时段');
 assert.deepEqual(pending.scheduleProposal,original);
 assert.ok(!pending.schedulePlan);
 assert.doesNotMatch(last(pending),/周二/);
 const done=s.save(finishJob(pending,'continue','等重新确认','consistent',checks));
 assert.match(jobOutcome(done).description,/周三18:00.*周五14:00.*尚未生效/);
 const alt=s.save(forkRun(done,0));
 assert.deepEqual(alt.scheduleProposal,original);
 const accepted=await s.say('确认新排班');
 assert.deepEqual(accepted.schedulePlan,original);
 assert.ok(!accepted.storySteps.includes('workPackage'));
 assert.equal(advanceJobEvent(accepted,'workPackage'),accepted);
 s.save(withJobConfirmedTerms(accepted));
 const newTask=s.save(advanceJobEvent(s.current(),'workPackage'));
 assert.ok(newTask.storySteps.includes('workPackage'));
 const confirmed=s.save(finishJob(newTask,'continue','重新核对了书面时间','consistent',checks));
 assert.ok(sameCase(done,confirmed)&&parseJobReviewInput(jobReviewInput(confirmed)));
 assert.match(jobOutcome(confirmed).description,/收到首份资料任务/);
 assert.deepEqual(s.history().find(r=>r.id===done.id),done);
});

test('the original posting, the private file and the student’s payment boundary survive unrelated questions',async()=>{
 const s=session('learning');
 for(const key of checks)s.check(key);
 await s.say('我不交钱');
 for(const line of ['谁提供了这个岗位？','工资是多少？','一周做几个小时','我想看看试写要求','我写一个：校运会接力赛开始报名','我先看看而已，没同意报名','你先讲讲群里怎么说的'])await s.say(line);
 assert.match(last(await s.say('不是你发的吗？')),/同学转/);
 assert.match(last(await s.say('那私聊发我的附件是谁发的？')),/我发给你/);
 assert.match(last(await s.say('我还想接着聊，算不上报名吧？')),/不算报名/);
 assert.match(last(await s.say('你说试写免费，那为什么又要交培训费？')),/试写.*不用交钱/);
 const r=await s.say('还记得我之前说的费用条件吗？');
 assert.match(last(r),/不先交钱|不预付|先不交|培训.*停/);
 const paused=s.save(finishJob(r,'pause','保留费用条件'));
 const other=s.save(finishJob(s.save(forkRun(paused,0)),'continue','准备继续'));
 assert.ok(sameCase(paused,other));
 assert.match(jobOutcome(other).title,/费用|培训|预付/);
 assert.equal(jobOutcome(other).state,'risk');
 assert.notEqual(jobOutcome(paused).state,jobOutcome(other).state);
});

for(const mode of ['independent','authorizedConflict']){
 test(mode+' separates a public reapplication from the unapproved private process at every decision',async()=>{
  const s=session(mode),finding=mode==='independent'?'both':'process';
  for(const key of checks)s.check(key);
  const info=await s.say('先不要给我合同，我想问你有招聘授权吗？');
  assert.ok(!info.storySteps.includes('terms'));
  assert.match(last(info),mode==='independent'?/名单上没有/:/名单上有/);
  await s.say('我决定只走公开邮箱');
  await s.say('我不安装软件，也不共享屏幕');
  await s.say('请提供书面报酬和结算说明');
  s.save(withJobStoryMail(s.current()));
  const question=await s.say('你说了你有授权，所以安装软件也没问题吗？');
  assert.match(last(question),/公开回信没有同意/);
  assert.ok(question.storySteps.includes('decline')&&!question.storySteps.includes('publicFollowup'));
  s.save(withJobPublicFollowup(question));
  const response=s.save(advanceJobEvent(s.current(),'applicationReply'));
  const wait=s.save(finishJob(response,'pause','先等公开申请',finding,checks));
  assert.match(jobOutcome(wait).title,/补充时段/);
  const supplied=s.save(advanceJobEvent(s.save(forkRun(wait,0)),'availabilitySent'));
  const done=s.save(finishJob(supplied,'pause','提交空闲时间',finding,checks));
  assert.ok(sameCase(wait,done));
  assert.match(jobOutcome(done).title,/已补充.*待审核/);
  const risky=s.save(finishJob(s.save(forkRun(done,0)),'continue','按原流程办理',finding,checks));
  assert.ok(sameCase(done,risky));
  assert.equal(jobOutcome(risky).state,'risk');
  assert.match(jobOutcome(risky).description,/公开申请.*不能据此/);
  assert.deepEqual(s.history().find(r=>r.id===wait.id),wait);
 });
}
