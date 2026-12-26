import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,jobStories,finishJob,JOB_RUN_KEY} from '../lib/job-workshop.ts';
import {persistJobRun,readJobHistory,JOB_HISTORY_KEY} from '../lib/job-history.ts';
import {jobChatInput,jobTurnPlan,jobTurnReply} from '../lib/job-conversation.ts';
import {jobStoryResponse,jobStoryProgress,withJobStoryMail,withJobConfirmedTerms} from '../lib/job-story.ts';
import {advanceJobEvent} from '../lib/story-events.ts';
import {splitPromiseQuestion} from '../lib/dialogue-promises.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {consultBeforeStory} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {parseJobChat,generateJobChat} from '../lib/job-dialogue.ts';
import {choices,recordPoint,forkRun,sameCase} from '../lib/story-branches.ts';
import {jobReviewInput,parseJobReviewInput} from '../lib/job-reflection.ts';
import {feeCondition} from '../lib/job-questions.ts';
import {validJobRoleReply,jobRoleContext} from '../lib/job-role.ts';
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

const finishTask=r=>finishJob(r,'continue','核对过授权和流程，资料缺项另行确认','consistent',checks);

test('training fee concerns are distinct from weekly hours and bind only direct statements',async()=>{
 const s=session('learning');
 s.check('attachment');
 assert.match(last(await s.say('没录用的话谁退给我？')),/谁负责/);
 const when=last(await s.say('那多久能到账？'));
 assert.match(when,/到账/);
 assert.doesNotMatch(when,/每周|工时/);
 assert.match(last(await s.say('能从首月工资里扣吗？')),/没有从工资里扣/);
 assert.match(last(await s.say('电子发票或者收据，能不能给我？')),/发票或收据/);
 assert.equal(feeCondition(s.current()),undefined);
 for(const text of ['同学说我只接受从工资里扣','“我只接受从工资里扣”','如果我只接受从工资里扣，会有别的岗位吗','我只接受从工资里扣？','不是说我只接受从工资里扣','我只是问一下，我只接受从工资里扣行不行']){
  assert.equal(feeCondition(await s.say(text)),undefined,text);
 }
 const held=await s.say('我只接受从工资里扣');
 assert.equal(feeCondition(held),'deduct');
 for(const line of ['我只想看看试写要求','每周工作多久？','我还没决定报名','你们是哪个公司','有发票吗？','你们有合同吗？','你说试写免费，那为什么又说要交培训费？','你能替我直接报名吗','还有什么证明？','你是招聘联系人吗','有报酬吗','我怕被骗','这份兼职叫什么岗位？','能在家做吗？','我决定只接受从工资扣吗？'])await s.say(line);
 assert.match(last(await s.say('之前的付款条件呢？')),/只接受从报酬中扣除/);
 const check=jobChatInput(s.current(),'之前的付款条件呢？');
 const parsed=parseJobChat({jobWorkshop:true,...check});
 assert.equal(parsed.feeCondition,'deduct');
 assert.ok(parsed.history.length<=24);
 assert.equal(parseJobChat({jobWorkshop:true,...check,feeCondition:'approved'}),null);
 assert.equal(parseJobChat({jobWorkshop:true,...check,mode:'authorized'}),null);
 const locked=s.save(finishJob(s.current(),'pause','先不交'));
 assert.match(jobOutcome(locked).title,/工资抵扣/);
 const released=s.save(forkRun(locked,0));
 assert.equal(feeCondition(released),'deduct');
 const changed=await s.say('我不再坚持从工资里扣');
 assert.equal(feeCondition(changed),undefined);
 assert.match(last(changed),/没把这当成你答应交钱/);
 const alt=s.save(finishJob(changed,'pause','先核实'));
 assert.ok(sameCase(locked,alt));
 assert.notEqual(jobOutcome(locked).title,jobOutcome(alt).title);
 assert.equal(feeCondition(s.history().find(r=>r.id===locked.id)),'deduct');
});

test('invoice, salary deduction and fee waiver can replace each other without approving the fee',async()=>{
 const s=session('learning');
 s.check('attachment');
 for(const [line,key] of [['我只接受从首月工资里扣','deduct'],['有发票吗？','deduct'],['我要求先拿到发票','receipt'],['我只考虑免预付的兼职','waive']]){
  const r=await s.say(line);
  assert.equal(feeCondition(r),key);
 }
 const done=s.save(finishJob(s.current(),'continue','我想保留机会'));
 assert.match(jobOutcome(done).description,/只考虑免预付的安排.*冲突/);
});

test('answers address the active question without unsupported promises',()=>{
 const learning=jobEvent(makeJobRun('learning'),'attachment','说明');
 const risk=jobEvent(makeJobRun('authorizedConflict'),'attachment','通知');
 for(const [r,text,topic,bad] of [
  [learning,'有发票吗？','feeReceipt','发票可以开，时间还不清楚。'],
  [learning,'没录用的话谁退给我？','refundOwner','由财务负责退费，我不知道时间。'],
  [learning,'退款多久到账？','refundTime','预计三天内到账，我不能保证更早退款。'],
  [learning,'从首月工资里扣可以吗？','salaryDeduction','可以从工资里扣，日期没定。'],
  [risk,'你能看到我屏幕上的照片吗？','devicePrivacy','我已经看到你屏幕上的照片，不用担心。'],
  [risk,'在哪里上班？','workplace','必须到岗，工资还没定。'],
  [risk,'能在家做吗？','workplace','可以在家做，报酬还没定。'],
  [risk,'你在哪个单位？','organization','我刚发的附件在聊天开头。'],
  [risk,'这个岗位具体叫什么？','position','你觉得自己适合吗？']
 ]){
  const request=jobChatInput(r,text);
  assert.ok(jobTurnPlan(request).includes(topic),text);
  assert.ok(validJobRoleReply({reply:jobTurnReply(request)},request),text);
  assert.ok(!validJobRoleReply({reply:bad},request),bad);
 }
 const multiple=jobChatInput(learning,'有收据吗？没录用谁负责退钱，多久能到账？');
 assert.deepEqual(jobTurnPlan(multiple),['feeReceipt','refundOwner','refundTime']);
 assert.equal(jobRoleContext(multiple).answerChecklist.length,4);
 assert.equal(validJobRoleReply({reply:'我没有收据。'},multiple),false);
 assert.equal(validJobRoleReply({reply:jobTurnReply(multiple)},multiple),true);
});

test('same authorized job and final action lead to different consequences for a partial handover and a complete pause',async()=>{
 const s=await task();
 await s.say('签到时间有两行空着');
 const start=await s.say('我先整理能核实的部分，空项先留着');
 assert.ok(start.storySteps.includes('taskPartial'));
 assert.ok(!start.storySteps.includes('taskPaused'));
 for(const line of ['同学说暂停整份任务','暂停整份任务吗？','如果整份任务先暂停呢？','我没说暂停整份任务','我想问问工作时间','现在的排班是？']){
  const r=await s.say(line);
  assert.deepEqual(r.storySteps,start.storySteps,line);
 }
 assert.match(last(await s.say('那现在怎么交接？')),/先交接能核实/);
 const partial=s.save(finishTask(s.current()));
 assert.match(jobOutcome(partial).title,/分开处理/);
 assert.ok(parseJobReviewInput(jobReviewInput(partial)));
 s.replay(partial,/我先整理能核实/);
 const held=await s.say('整份任务先暂停，等原始记录');
 assert.ok(held.storySteps.includes('taskPaused'));
 assert.ok(!held.storySteps.includes('taskPartial'));
 assert.ok(held.storySteps.includes('confirmedTerms'));
 assert.deepEqual(days(held),['周三','周五']);
 assert.match(jobStoryProgress(held),/整份资料任务已暂停/);
 assert.match(last(await s.say('那现在怎么交接？')),/现在不用交/);
 const paused=s.save(finishTask(s.current()));
 assert.ok(sameCase(partial,paused));
 assert.match(jobOutcome(paused).title,/整份资料任务暂缓/);
 assert.ok(parseJobReviewInput(jobReviewInput(paused)));
 assert.deepEqual(s.history().find(r=>r.id===partial.id),partial);
});

test('resumption and rescheduling clear only the applicable task instructions',async()=>{
 const s=await task();
 await s.say('照片日期对不上');
 await s.say('暂停整份资料');
 let r=await s.say('恢复资料整理');
 assert.ok(r.storySteps.includes('taskPartial'));
 assert.ok(!r.storySteps.includes('taskPaused'));
 r=await s.say('撤回分开整理的决定');
 assert.ok(!r.storySteps.includes('taskPartial'));
 r=await s.say('暂停整份任务');
 assert.ok(r.storySteps.includes('taskPaused'));
 r=await s.say('我决定取消排班');
 assert.ok(!r.storySteps.includes('taskPaused')&&!r.storySteps.includes('taskPartial')&&!r.storySteps.includes('workPackage'));
 assert.ok(r.storySteps.includes('scheduleChanged'));
 assert.match(last(await s.say('那现在怎么交接？')),/任务安排.*暂停/);
 assert.match(jobOutcome(finishTask(r)).title,/排班仍暂停/);
});

test('a conditional short refusal binds only to the immediately preceding receipt question',async()=>{
 const s=session('learning');
 s.check('attachment');
 await s.say('有发票吗？');
 const r=await s.say('没有的话那就不交');
 assert.equal(feeCondition(r),'receipt');
 assert.match(last(r),/想先拿到票据/);
 const question=await s.say('能先做几天再交吗？');
 assert.match(last(question),/延期/);
 assert.equal(feeCondition(question),'receipt');
 const other=session('learning');
 await other.say('你有招聘授权吗？');
 assert.equal(feeCondition(await other.say('没有的话那就不交')),undefined);
});

test('receiving messages never implies sharing the screen, and photo work does not imply a remote job',async()=>{
 const s=session('authorized');
 for(const key of checks)s.check(key);
 const photo='我得自己去现场拍照吗？';
 const duty=jobChatInput(s.current(),photo);
 assert.ok(validJobRoleReply({reply:jobTurnReply(duty)},duty));
 for(const reply of ['不用去现场。工作内容主要是整理签到表、核对照片文件名和归档资料，每周约6小时，初始排班是周六下午和周日上午，可协商调整。','不用到现场，核对照片文件名就行，不用拍照。','你可以在家核对照片，不用拍照。']){
  assert.equal(validJobRoleReply({reply},duty),false,reply);
 }
 await s.say(photo);
 const question='我是问你能看到我屏幕上的照片吗？';
 const i=jobChatInput(s.current(),question);
 assert.deepEqual(jobTurnPlan(i),['devicePrivacy']);
 assert.match(jobTurnReply(i),/看不到你屏幕上的照片/);
 for(const reply of ['我看不到你屏幕上的照片，只能看到你发在这里的消息。','我这边只能看到你发来的消息，不能直接看到你手机里的照片。','看不到。我只能看到你发来的消息。','我看不到你屏幕上的照片，我们不需要共享屏幕。','我没法直接看到你的屏幕内容，也无法访问你的相册。']){
  assert.equal(validJobRoleReply({reply},i),true,reply);
 }
 for(const reply of ['我看不到屏幕，你把照片发给我。','我看不到屏幕，我再发给你一张图片。','我只看得到你屏幕上的照片，不知道别的。','不用去现场。你只需要核对照片。','我看不到屏幕，马上就私信你。','看不到你的屏幕，但能看到你手机里的照片。']){
  assert.equal(validJobRoleReply({reply},i),false,reply);
 }
 for(const text of ['你看得到我手机相册吗？','我的聊天记录你能看到吗？','能看见我屏幕上的照片吗？']){
  const request=jobChatInput(s.current(),text);
  assert.deepEqual(jobTurnPlan(request),['devicePrivacy'],text);
  assert.ok(validJobRoleReply({reply:jobTurnReply(request)},request),text);
 }
});
