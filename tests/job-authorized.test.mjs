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
