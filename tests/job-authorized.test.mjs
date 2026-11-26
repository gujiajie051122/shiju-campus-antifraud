import test from 'node:test';
import assert from 'node:assert/strict';
import {explainJobFinding,finishJob,jobEvent,jobReview,jobStories,makeJobRun} from '../lib/job-workshop.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {jobReflectionContext,jobReviewInput,matchesJobReviewBasis,parseJobReviewInput} from '../lib/job-reflection.ts';
import {readJobHistory} from '../lib/job-history.ts';
import {generateJobChat,parseJobChat} from '../lib/job-dialogue.ts';

function collect(run,...actions){
 for(const action of actions)run=jobEvent(run,action,jobStories[run.mode][action]??'模拟材料');
 return run;
}

test('the same continuation depends on three independently recorded checks',()=>{
 const initial=makeJobRun('authorized');
 const incomplete=collect(initial,'directory','sender','attachment');
 const complete=collect(incomplete,'contact');
 assert.equal(jobOutcome(finishJob(incomplete,'continue','我已核实','consistent')).state,'premature');
 assert.equal(jobOutcome(finishJob(incomplete,'pause')).state,'pending');
 assert.equal(jobOutcome(finishJob(complete,'continue','','consistent')).state,'confirmed');
 assert.equal(jobOutcome(finishJob(complete,'continue')).state,'undecided');
 assert.equal(jobOutcome(finishJob(complete,'pause')).state,'stopped');
 assert.equal(jobOutcome(finishJob(complete,'exit','','both')).badges.some(badge=>badge.earned&&badge.id==='identity'),false);
});

test('a submitted judgment must agree with the evidence actually checked',()=>{
 const normal=collect(makeJobRun('authorized'),'directory','attachment','contact');
 const wrong=finishJob(normal,'continue','','both');
 const outcome=jobOutcome(wrong);
 assert.equal(outcome.state,'misread');
 assert.equal(outcome.badges.find(badge=>badge.id==='consistent').earned,false);
 assert.match(explainJobFinding(wrong).points.join(' '),/授权联系人名单.*公开邮箱/);
 const risky=collect(makeJobRun('independent'),'directory','attachment','contact');
 assert.equal(jobOutcome(finishJob(risky,'continue','','consistent')).state,'misread');
 const partial=finishJob(collect(makeJobRun('authorized'),'directory'),'pause','','identity');
 assert.match(explainJobFinding(partial).title,/更多材料/);
 assert.doesNotMatch(explainJobFinding(partial).points.join(' '),/陈经理列在/);
});

test('reflection distinguishes a conflicting finding and accepts an older saved basis',()=>{
 const run=finishJob(collect(makeJobRun('authorized'),'directory','attachment','contact'),'continue','','both');
 const input=jobReviewInput(run);
 const {finding,...legacy}=input;
 assert.equal(finding,'both');
 assert.ok(matchesJobReviewBasis(input,JSON.stringify(legacy)));
 assert.equal(parseJobReviewInput({...input,finding:'forged'}),null);
 const context=jobReflectionContext(parseJobReviewInput(input));
 const choice=context.candidates.find(candidate=>candidate.id==='choice');
 assert.match(choice.title,/不一致/);
 assert.ok(choice.evidenceIds.includes('job-submitted-finding'));
});

test('a normal invite and a legacy risky run survive the same history format',()=>{
 const risky=finishJob(collect(makeJobRun('independent'),'directory','attachment','contact'),'pause','','both');
 const normal=finishJob(collect(makeJobRun('authorized'),'directory','attachment','contact'),'continue','','consistent');
 const [oldRun,newRun]=readJobHistory(JSON.stringify({version:1,runs:[risky,normal]}));
 assert.equal(jobOutcome(oldRun).state,'verified');
 assert.equal(jobOutcome(newRun).state,'confirmed');
 assert.match(jobReview(newRun)[1].text,/公开邮箱/);
});

test('normal reflection and chat stay within the current branch and evidence',async()=>{
 const run=finishJob(collect(makeJobRun('authorized'),'directory'),'pause');
 const context=jobReflectionContext(parseJobReviewInput(jobReviewInput(run)));
 assert.match(context.candidates.find(candidate=>candidate.id==='identity').text,/尚未/);
 assert.equal(context.evidence.some(item=>item.id==='job-contact'),false);
 const unread=parseJobChat({jobWorkshop:true,mode:'authorized',opened:false,history:[],text:'下一步怎么办'});
 const opened={...unread,opened:true};
 assert.doesNotMatch((await generateJobChat(unread,null)).reply,/公开邮箱/);
 assert.match((await generateJobChat(opened,null)).reply,/公开邮箱/);
 assert.doesNotMatch((await generateJobChat(opened,null)).reply,/协作助手|298/);
});

const model={base:'https://model.example/v1',key:'test-only',model:'test-model',format:'json'};
const modelReply=reply=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});

test('authorized invitation uses a model reply with only the evidence currently visible',async()=>{
 const unread={
  mode:'authorized',opened:false,checks:[],text:'刚刚问过工时，具体做什么？',
  history:[{role:'user',content:'每周几小时？'}],
 };
 let calls=0;
 const reply='主要协助归档活动资料。工时大约每周6小时，排班还没定。';
 const result=await generateJobChat(unread,model,undefined,async(url,request)=>{
  calls++;
  assert.equal(url,'https://model.example/v1/chat/completions');
  const payload=JSON.parse(request.body);
  assert.match(payload.messages[0].content,/虚构招聘对接人/);
  const context=JSON.parse(payload.messages[1].content);
  assert.equal(context.facts.attachment,null);
  assert.equal(context.facts.contact,null);
  assert.equal(context.facts.directory,null);
  assert.deepEqual(context.history,unread.history);
  assert.doesNotMatch(payload.messages[1].content,/公开邮箱|协作助手|培训费/);
  return modelReply(reply);
 });
 assert.equal(calls,1);
 assert.deepEqual(result,{engine:'model',reply});

 const checked={...unread,opened:true,checks:['directory','contact'],text:'核对过了，这次怎么办理？'};
 const checkedReply='名单中我是这次的对接人。按公开邮箱确认意向即可，这次入职不需要缴费。';
 const checkedResult=await generateJobChat(checked,model,undefined,async(_url,request)=>{
  const context=JSON.parse(JSON.parse(request.body).messages[1].content);
  assert.match(context.facts.contact,/列在/);
  assert.match(context.facts.directory,/公开邮箱/);
  assert.match(context.facts.attachment,/确认入职意向/);
  return modelReply(checkedReply);
 });
 assert.deepEqual(checkedResult,{engine:'model',reply:checkedReply});
});

test('normal model answers that reveal or contradict evidence are replaced by a labelled fallback',async()=>{
 const input={mode:'authorized',opened:false,history:[],text:'下一步怎么办'};
 const cases=[
  [input,'先给工作室公开邮箱发邮件。'],
  [input,'我已经获得招聘授权，你放心。'],
  [input,'你已经查到目录里有这个岗位了。'],
  [{...input,opened:true},'不用缴费，只需要安装软件。'],
  [{...input,opened:true},'请把身份证信息发给我。'],
  [{...input,opened:true},'这是公开邮箱：career@example.test。'],
  [{...input,opened:true,checks:['contact']},'我不在授权名单里。'],
 ];
 for(const [turn,reply] of cases){
  const result=await generateJobChat(turn,model,undefined,async()=>modelReply(reply));
  assert.equal(result.engine,'rules',reply);
  assert.match(result.warning,/校验/);
 }
 const failed=await generateJobChat(input,model,undefined,async()=>new Response('',{status:503}));
 assert.equal(failed.engine,'rules');
 assert.match(failed.warning,/未完成/);
});
