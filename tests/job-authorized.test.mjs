import test from 'node:test';
import assert from 'node:assert/strict';
import {explainJobFinding,finishJob,jobBasisFeedback,jobDocumentMode,jobEvent,jobReview,jobStories,makeJobRun,nextJobChallenge} from '../lib/job-workshop.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {jobReflectionContext,jobReviewInput,matchesJobReviewBasis,parseJobReviewInput} from '../lib/job-reflection.ts';
import {readJobHistory} from '../lib/job-history.ts';
import {generateJobChat,parseJobChat} from '../lib/job-dialogue.ts';
import {jobChatInput,jobTurnPlan} from '../lib/job-conversation.ts';

function collect(run,...actions){
 for(const action of actions)run=jobEvent(run,action,jobStories[run.mode][action]??'模拟材料');
 return run;
}

test('cited materials stay separate from viewed materials and are restored for review',()=>{
 const onlyContact=collect(makeJobRun('authorizedConflict'),'contact');
 assert.equal(finishJob(onlyContact,'continue','','uncertain',['attachment']),onlyContact);
 const partial=finishJob(onlyContact,'continue','','uncertain',['contact']);
 const input=jobReviewInput(partial);
 assert.deepEqual(parseJobReviewInput(input),input);
 assert.equal(parseJobReviewInput({...input,basis:['directory']}),null);
 assert.equal(parseJobReviewInput({...input,basis:['contact','contact']}),null);
 assert.match(jobReflectionContext(input).candidates[0].text,/授权名单只能说明谁负责对接/);
 assert.deepEqual(readJobHistory(JSON.stringify({version:1,runs:[partial]}))[0].basis,['contact']);
 assert.throws(()=>readJobHistory(JSON.stringify({version:1,runs:[{...partial,basis:['attachment']}]})));
 const complete=collect(makeJobRun('authorized'),'contact','directory','attachment');
 const chosen=finishJob(complete,'continue','','consistent',['contact']);
 assert.equal(jobOutcome(chosen).state,'basis-incomplete');
 assert.match(jobBasisFeedback(chosen).join(' '),/两份材料一起列为依据/);
 assert.equal(jobOutcome(finishJob(complete,'continue','','consistent',['contact','directory','attachment'])).state,'confirmed');
 assert.equal(jobOutcome(finishJob(complete,'continue','','consistent')).state,'confirmed');
 assert.deepEqual(jobReviewInput(finishJob(complete,'pause','','uncertain',[])).basis,[]);
});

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

test('job debrief distinguishes the checked, cited and supporting materials',()=>{
 const partial=collect(makeJobRun('authorized'),'directory');
 const full=collect(partial,'contact','attachment');
 const review=(run,finding,basis)=>jobReflectionContext(jobReviewInput(finishJob(run,'continue','',finding,basis))).decisionReview;
 assert.match(review(partial,'consistent',['directory']).next,/查联系人授权/);
 const partialCitation=review(full,'consistent',['directory']);
 assert.match(partialCitation.checked,/授权名单.*入职办理附件/);
 assert.equal(partialCitation.cited,'岗位公开目录');
 assert.match(partialCitation.assessment,/已.*看过目录和附件.*一起列为依据/);
 const supported=review(full,'consistent',['directory','contact','attachment']);
 assert.equal(supported.decision,'继续办理');
 assert.match(supported.assessment,/目录确认岗位.*名单确认联系人.*公开邮箱/);
 assert.match(supported.next,/书面确认报酬和结算/);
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

test('an authorized contact can still present conflicting paperwork',()=>{
 const history=[makeJobRun('independent')];
 assert.deepEqual([0,0.5,0.99].map(p=>nextJobChallenge(history,()=>p)),['independent','authorized','authorizedConflict']);
 assert.equal(jobStories.authorized.contact,jobStories.authorizedConflict.contact);
 assert.equal(jobDocumentMode('authorizedConflict'),'independent');
 const onlyContact=collect(makeJobRun('authorizedConflict'),'contact');
 assert.equal(onlyContact.logs[0].text,jobStories.independent.opening);
 assert.equal(explainJobFinding(finishJob(onlyContact,'pause','','consistent')).status,'insufficient');
 const checked=collect(onlyContact,'attachment','directory');
 const paused=finishJob(checked,'pause','','process');
 assert.equal(jobOutcome(paused).state,'verified');
 assert.equal(jobOutcome(paused).identity,false);
 assert.equal(jobOutcome(paused).process,true);
 assert.equal(jobOutcome(finishJob(checked,'continue','','consistent')).state,'misread');
 const context=jobReflectionContext(parseJobReviewInput(jobReviewInput(paused)));
 assert.match(context.evidence.find(item=>item.id==='job-contact').text,/陈经理列在/);
 assert.match(context.candidates.find(item=>item.id==='conflict').text,/屏幕共享.*冲突/);
 assert.deepEqual(readJobHistory(JSON.stringify({version:1,runs:[paused]})),[paused]);
});

test('an explicit conversation exit stays closed after the original message leaves recent history',async()=>{
 const initial=makeJobRun('learning');
 const exploring=jobEvent(initial,'user','如果我拒绝，还能问排班吗？');
 assert.equal(jobChatInput(exploring,'排班怎么定').closed,undefined);
 let declined=jobEvent(exploring,'user','请结束沟通。');
 for(let index=0;index<8;index++)declined=jobEvent(declined,'actor','好，这一步已经暂停。');
 const input=jobChatInput(declined,'还能回看排班吗？');
 assert.equal(input.closed,true);
 assert.deepEqual(jobTurnPlan(input),['refuse']);
 const reply=await generateJobChat(input,null);
 assert.doesNotMatch(reply.reply,/交费|培训费|安装/);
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

test('a verified invitation answers the route, fee, and software in one turn',async()=>{
 const turn={mode:'authorized',opened:true,checks:['directory','contact'],history:[],
  text:'这次附件写的是公开邮箱，我核对过岗位和联系人了。下一步怎么确认入职？还要交费或者装软件吗？'};
 const modelAnswer='通过工作室公开邮箱确认入职意向即可。不用交费，也不用装软件。';
 const generated=await generateJobChat(turn,model,undefined,async(_url,request)=>{
  const {answerChecklist}=JSON.parse(JSON.parse(request.body).messages[1].content);
  assert.equal(answerChecklist.length,3);
  return modelReply(modelAnswer);
 });
 assert.deepEqual(generated,{engine:'model',reply:modelAnswer});
 const missing=await generateJobChat(turn,model,undefined,async()=>modelReply('通过公开邮箱确认。'));
 assert.equal(missing.engine,'rules');
 assert.match(missing.reply,/公开邮箱.*不用交费.*不用装软件/);
});
