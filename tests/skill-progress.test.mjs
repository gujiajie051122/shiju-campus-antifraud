import assert from 'node:assert/strict';
import test from 'node:test';
import {finishJob,jobEvent,makeJobRun} from '../lib/job-workshop.ts';
import {finishTrade,newTradeRun,viewTradeEvidence} from '../lib/trade-simulation.ts';
import {skillFollowup,skillProfiles} from '../lib/skill-progress.ts';
import {progressFor} from '../lib/review-journey.ts';
import {latestScenarioRecommendation} from '../lib/scenario-recommendation.ts';
import {bank} from '../lib/coaching-plan.ts';
const at=n=>new Date(Date.UTC(2026,10,11,12,n)).toISOString();
function job(n,actions=[],mode='learning'){
 let run=makeJobRun(mode);
 for(const key of actions)run=jobEvent(run,key,key);
 run=finishJob(run,'pause');
 run.logs[0].at=at(n);
 run.logs.at(-1).at=at(n+1);
 return run;
}
function trade(n,opts={}){
 const {action='pause',paid=false,read=true,refund,trace}=opts;
 let run=newTradeRun(paid?'unpaid':'paid',refund?'refund':undefined,refund==='notRequested'?'processing':undefined);
 if(read)run=viewTradeEvidence(run,'order');
 if(read&&refund)run=viewTradeEvidence(run,'afterSale');
 if(trace)run.storySteps=[trace];
 const decision=refund?{action,finding:refund,reason:''}:{action,finding:read?run.payment:'unknown',basis:read?'order':'insufficient',reason:''};
 run=finishTrade(run,decision);
 assert.ok(run.decision);
 return {...run,startedAt:at(n),completedAt:at(n+1)};
}
function answer(track,index,minute,correct=true){
 const item=bank[track][index];
 return {caseId:item.id,at:at(minute),choiceId:String((item.correct+Number(!correct))%item.options.length)};
}

test('上轮练授权只算两轮之间同主题的题，保留本轮目录漏项和旧记录',()=>{
 const prior=job(1),now=job(6,['contact']);
 prior.reflection={practice:[answer('identity',0,4,false),answer('identity',1,7),answer('fee',0,4),answer('fee',1,1)]};
 const saved=JSON.stringify([prior,now]);
 const step=skillFollowup(now,[prior]);
 assert.equal(step.status,'verified');
 assert.equal(step.track,'identity');
 assert.equal(step.practiced,1);
 assert.equal(step.correct,0);
 assert.equal(progressFor(now,[prior]).practiced,2);
 const [profile]=skillProfiles([prior,now]);
 assert.equal(profile.gap.id,'compare');
 assert.equal(profile.repeated,2);
 assert.equal(profile.follow.status,'verified');
 assert.equal(JSON.stringify([prior,now]),saved);
});
test('样例、重试、未完成、时间重叠、未来、跨场景与无时间记录不计作进步',()=>{
 const old=job(1),now=job(5);
 const ignored=[{...old,id:'demo-shiju-job-1'},{...old,branch:{parent:'original'}},makeJobRun('learning'),job(4),job(8),job(1,[],'authorized'),trade(1)];
 assert.equal(skillFollowup(now,ignored),undefined);
 assert.equal(skillFollowup({...now,branch:{parent:old.id}},[old]),undefined);
 assert.equal(skillFollowup({...now,id:'demo-shiju-job-2'},[old]),undefined);
 assert.deepEqual(skillProfiles(ignored.slice(0,3)),[]);
 assert.deepEqual(skillProfiles([{...trade(1),completedAt:undefined}]),[]);
 assert.equal(skillFollowup(now,[old,...ignored]).status,'missed');
 assert.equal(latestScenarioRecommendation(ignored.slice(0,3),[]),undefined);
});
test('不同面试条件不能代替上一轮的验证，原练习与课程保留可回看',()=>{
 const prior=job(1,[],'independent');
 prior.reflection={practice:[answer('identity',0,2)]};
 const changed=job(3,['attachment','directory','contact'],'authorized');
 const cleared=job(3,['attachment','directory','contact'],'independent');
 assert.equal(skillFollowup(changed,[prior]).status,'unverified');
 assert.equal(skillFollowup(cleared,[prior]).status,'verified');
 const success=job(3,['attachment','directory','contact']);
 const first=job(1);
 first.reflection=prior.reflection;
 const [profile]=skillProfiles([success,first]);
 assert.equal(profile.practiced,1);
 assert.equal(profile.links.review,'/review?run='+first.id+'&topic=identity');
});

test('交书时换成已付款交易、未打开订单，均不能证明做到了待付款时暂缓',()=>{
 const prior=trade(1,{action:'deliver'});
 for(const next of [trade(3,{paid:true}),trade(3,{read:false})])assert.equal(skillFollowup(next,[prior]).status,'unverified');
 assert.equal(skillFollowup(trade(3),[prior]).status,'verified');
 const hidden=trade(3,{read:false});
 assert.deepEqual(skillFollowup(hidden,[prior]),skillFollowup({...hidden,payment:'paid'},[prior]));
});
test('平台本轮已受理退款，不能验证上次尚未受理时的客服跟进目标',()=>{
 const start=trade(1,{action:'waitRefund',refund:'notRequested'});
 assert.equal(skillFollowup(trade(3,{action:'waitRefund',refund:'processing'}),[start]).status,'unverified');
 assert.equal(skillFollowup(trade(3,{action:'contactSupport',refund:'notRequested'}),[start]).status,'verified');
});
test('额外支出与平台退款分开验证，课程、未完成题与原复盘均指向同一份记录',()=>{
 const extra={action:'waitRefund',refund:'processing',trace:'paymentTraceMatched'};
 const start=trade(1,extra);
 start.reflection={practice:[answer('channel',0,3)]};
 const [profile]=skillProfiles([start]);
 assert.equal(profile.gap.id,'extra-payment');
 assert.equal(profile.practiced,1);
 assert.equal(profile.total,2);
 assert.match(profile.links.review,/simulation\/trade/);
 for(const name of ['review','practice','lesson']){
  const params=new URL(profile.links[name],'https://example.invalid/').searchParams;
  assert.equal(params.get('run'),start.id);
  assert.equal(params.get('topic'),'channel');
 }
 assert.equal(latestScenarioRecommendation([],[start]).href,profile.links.practice);
 assert.equal(skillFollowup(trade(4,{...extra,trace:'paymentTraceOther'}),[start]).status,'unverified');
 assert.equal(skillFollowup(trade(4,{...extra,action:'contactSupport'}),[start]).status,'verified');
});
