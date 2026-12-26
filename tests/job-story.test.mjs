import {jobChatInput} from '../lib/job-conversation.ts';
import {jobRoleContext,validJobRoleReply} from '../lib/job-role.ts';
import {parseJobChat} from '../lib/job-dialogue.ts';
import {jobReviewInput,parseJobReviewInput,jobReflectionContext} from '../lib/job-reflection.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,isJobRun,finishJob} from '../lib/job-workshop.ts';
import {hasJobStory,jobStoryResponse,jobStoryChoices,jobStoryContract,jobStoryReview,withJobStoryMail,withJobPublicFollowup} from '../lib/job-story.ts';
import {persistJobRun,readJobHistory,JOB_HISTORY_KEY} from '../lib/job-history.ts';

function reply(run,text){
 const result=jobStoryResponse(run,text);
 assert.ok(result);
 const updated=jobEvent(jobEvent(run,'user',text),'actor',result.reply);
 if(result.step)updated.storySteps=[...new Set([...(run.storySteps??[]),result.step])];
 assert.ok(isJobRun(updated));
 return updated;
}
test('three interview stories reveal different materials and channel consequences',()=>{
 const results=[];
 for(const mode of ['independent','authorized','authorizedConflict']){
  let run=makeJobRun(mode);
  assert.ok(hasJobStory(run));
  run=reply(run,'请给我书面报酬和结算说明');
  assert.ok(run.storySteps.includes('terms'));
  assert.match(jobStoryContract(run).text,/32.*10/);
  run=reply(run,'周日我有课，可以换个时段吗？');
  assert.ok(jobStoryChoices(run).some(c=>c.step==='schedule'));
  run=reply(run,'周二18点到21点可以，周六也可以');
  assert.ok(run.storySteps.includes('schedule'));
  run=reply(run,'我想通过公开目录的邮箱确认入职意向');
  results.push(run.logs.at(-1).text);
  if(mode!=='authorized')run=reply(run,'我不安装软件，也不共享屏幕，还能办理吗？');
  assert.ok(!run.decision);
  const review=jobStoryReview(finishJob(run,mode==='authorized'?'continue':'pause'));
  assert.ok(review.some(item=>item.title.includes('排班')));
  assert.ok(review.some(item=>item.title.includes('渠道')));
  assert.equal(jobStoryContract(run).issuer,mode==='independent'?'远帆信息服务中心':'远帆文化工作室');
 }
 assert.equal(new Set(results).size,3);
});
test('old runs keep their material edition and new story progress survives reload and cannot change after finishing',()=>{
 const run=makeJobRun('authorized');
 const legacy={...run};delete legacy.storyVersion;delete legacy.storySteps;
 assert.ok(isJobRun(legacy));assert.equal(hasJobStory(legacy),false);
 assert.equal(jobStoryResponse(legacy,'工资怎么结算？'),undefined);
 let current=reply(run,'请给我书面报酬和结算说明');
 current=reply(current,'请给我书面报酬和结算说明');
 assert.deepEqual(current.storySteps,['terms']);
 const values=new Map();const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 persistJobRun(storage,current);
 assert.deepEqual(readJobHistory(storage.getItem(JOB_HISTORY_KEY))[0].storySteps,['terms']);
 assert.equal(jobStoryResponse(finishJob(current,'pause'),'工资怎么结算？'),undefined);
 assert.equal(isJobRun({...current,storySteps:['forged']}),false);
 assert.equal(isJobRun({...current,storySteps:['terms','terms']}),false);
 assert.equal(jobStoryResponse(current,'我要退出'),undefined);
});

test('free-text contract requests and questions about its issuer reveal different facts',()=>{
 const run=makeJobRun('independent');
 for(const question of ['能提供合同吗？','合同呢','请给我书面报酬和结算说明'])
  assert.equal(jobStoryResponse(run,question)?.step,'terms');
 const answer=jobStoryResponse(run,'为什么确认单主体不同？');
 assert.match(answer.reply,/委托材料/);
 assert.equal(answer.step,undefined);
 assert.match(jobStoryResponse(run,'每小时多少钱？').reply,/32/);
 assert.doesNotMatch(jobStoryResponse(run,'这个软件多少钱？').reply,/32/);
});


test('negative, hypothetical and partial choices do not advance the story',()=>{
 const run={...makeJobRun('authorizedConflict'),storySteps:['terms','reschedule']};
 for(const text of ['周二不可以，周六可以','周二20点可以，周六不行','周二可以，周六待定','我不想走公开邮箱，先等等','如果我不安装软件，还能继续了解吗？','你说不安装是什么意思？']){
  const result=jobStoryResponse(run,text);
  assert.ok(result,text);assert.equal(result.step,undefined,text);
 }
 const accepted=jobStoryResponse(run,'周二18点到21点可以，周六也可以');
 assert.equal(accepted.step,'schedule');
 const combined=jobStoryResponse(run,'工资多少，你有招聘授权吗？');
 assert.match(combined.reply,/32/);assert.match(combined.reply,/授权/);
});
test('unread choices cannot identify the scenario and public replies create a separate pending application',()=>{
 const modes=['independent','authorized','authorizedConflict'];
 const choices=modes.map(mode=>jobStoryChoices(makeJobRun(mode)).map(c=>c.text));
 assert.deepEqual(choices[0],choices[1]);assert.deepEqual(choices[1],choices[2]);
 for(const mode of modes){
  let run=makeJobRun(mode);
  assert.equal(withJobStoryMail(run),run);
  for(const action of ['directory','contact','attachment'])run=jobEvent(run,action,'checked');
  run={...run,storySteps:['terms','channel']};
  run=withJobStoryMail(run);
  assert.ok(run.storySteps.includes('mail'));
  assert.equal(withJobStoryMail(run),run);
  run=withJobPublicFollowup(run);
  assert.ok(run.storySteps.includes('publicFollowup'));
  assert.match(jobStoryReview(run).map(x=>x.text).join(' '),/待审核/);
 }
});

test('current facts survive chat parsing and the reply validator accepts the stated terms',()=>{
 const run=makeJobRun('authorized');
 const input=jobChatInput(run,'工资怎么结算？');
 const parsed=parseJobChat({jobWorkshop:true,...input});
 assert.equal(parsed.storyVersion,2);
 const facts=jobRoleContext(parsed);
 assert.match(facts.facts.posting,/32/);assert.doesNotMatch(facts.facts.posting,/尚未书面约定/);
 assert.equal(validJobRoleReply({reply:'报酬每小时32元，每月10日结算上月工时。'},parsed),true);
 assert.equal(validJobRoleReply({reply:'报酬单价尚未约定。'},parsed),false);
});
test('AI reflection receives story evidence without chat transcripts and describes the pending application',()=>{
 let run=makeJobRun('independent');
 for(const action of ['directory','contact','attachment'])run=jobEvent(run,action,'checked');
 run={...run,storySteps:['terms','channel']};
 run=withJobPublicFollowup(withJobStoryMail(run));
 run=finishJob(run,'pause','','both',['directory','contact','attachment']);
 const input=jobReviewInput(run),parsed=parseJobReviewInput(input);
 assert.deepEqual(parsed.storySteps,run.storySteps);
 assert.equal(JSON.stringify(input).includes('checked'),false);
 const context=jobReflectionContext(parsed);
 assert.ok(context.candidates.some(c=>c.id==='story-journey'));
 assert.ok(context.evidence.some(e=>e.id==='job-story-journey'&&e.text.includes('待审核')));
 assert.match(context.decisionReview.assessment,/新申请仍待审核/);
});
