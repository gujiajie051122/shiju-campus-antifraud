import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,finishJob,jobEvent,isJobRun} from '../lib/job-workshop.ts';
import {newTradeRun,finishTrade,viewTradeEvidence,tradeOutcome,validTradeRun,saveTradeRun,tradeHistoryKey} from '../lib/trade-simulation.ts';
import {tradeStoryReply,withTradeSupport} from '../lib/trade-story.ts';
import {jobChatInput,jobRequirementDeclined} from '../lib/job-conversation.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {respondToFreeChat,scenarioExchange,openEpisode,pathFor} from '../lib/practice-episodes.ts';
import {splitPromiseQuestion} from '../lib/dialogue-promises.ts';
import {recordPoint,forkRun,choices,describeBranch,compareBranches,sameCase} from '../lib/story-branches.ts';
import {recordActivity} from '../lib/trade-activity.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {advanceTradeEvent} from '../lib/story-events.ts';

const lines=r=>r.logs??r.messages;
function roundTrip(run){
 const r=JSON.parse(JSON.stringify(run));
 assert.ok(r.logs?isJobRun(r):validTradeRun(r));
 return r;
}
function say(run,text){
 const reply=respondToFreeChat(run,text);
 assert.ok(reply,pathFor(run)+': '+text);
 assert.equal(lines(reply).at(-2).text,text);
 return roundTrip(recordPoint(run,reply));
}
function end(r,alternative=false){
 return roundTrip(r.logs?finishJob(r,alternative?'pause':'continue','测试依据'):
  finishTrade(r,{action:r.scenario?(alternative?'contactSupport':'waitRefund'):(alternative?'pause':'deliver'),finding:'unknown',reason:'测试依据'}));
}
const profiles=[
 [()=>makeJobRun('learning'),'我不交培训费','我先核实岗位来源再报名','难道我说看看就是答应交钱了？','我说先了解，可没说同意交钱','fee','source'],
 [()=>makeJobRun('authorized'),'只走公开邮箱','等书面确认再决定','好家伙，我随口一问就算同意排班了？','周六周日都可以，算了，我还没想好','channel','terms'],
 [()=>newTradeRun('unpaid'),'书只交给你本人','先验书再交付','好啊，凭张截图我就得把书给你是吧？','你的截图写支付成功，我订单却是待付款，怎么回事？','owner','inspect'],
 [()=>newTradeRun(undefined,'refund'),'我不私下转账','先问平台客服再决定','敢情取消成功就等于退款到账了？','你说没收到，可我的订单显示退款处理中，这是怎么回事？','original','support']
];
for(const [create,a,b,c,d,first,second] of profiles){
 test(pathFor(create())+' | 30 free-text turns with restore, correction and a fork',()=>{
  const messages=[a,b,c,'怎么这么急','让我想想','我一开始说的两件事还记得吗？',d,'我有点担心','别催我','我有点乱',
   '我再想想','给我点时间','你还记得我的条件吗？','之前说好的两件事呢？','原先那两条还算数吗？','刚才说的两条，只撤回第一条，另一条不变',
   '我先想想','等我一下','还记得我的条件吗？','我没太听懂','我再考虑考虑',a,'我之前提的条件还算数吗？',
   '你先别催我','我还没想好','我有点懵','你还记得我的条件吗？','我先想想','我一开始说的两件事还记得吗？','只撤回第二条，另一条不变'];
  let r=create();
  for(const [n,t] of messages.entries()){
   r=say(r,t);
   if(n===15||n===29){
    assert.equal(r.promises.find(p=>p.key===first).active,false);
    assert.equal(r.promises.find(p=>p.key===second).active,true);
   }
  }
  assert.equal(messages.length,30);
  const original=end(r),raw=JSON.stringify(original);
  assert.ok(choices(original).length<=13);
  const branch=forkRun(original,choices(original).findIndex(p=>p.label.includes(b)));
  assert.equal(branch.promises.length,1);
  assert.equal(branch.promises[0].key,first);
  assert.equal(branch.promises[0].active,true);
  assert.notEqual(branch.id,original.id);
  const child=end(say(branch,c),true);
  assert.ok(sameCase(original,child));
  assert.notEqual(describeBranch(original).action,describeBranch(child).action);
  assert.equal(JSON.stringify(original),raw);
  assert.equal(forkRun(child,0).decision,undefined);
 });
 for(const variant of [0,1])test(pathFor(create())+' | advanced variant '+variant+' retains original prompts across both choices',()=>{
  let run=create();
  for(let i=0;i<40&&openEpisode(run,'advanced').episode.variant!==variant;i++)run={...run,id:'fixed-'+i};
  const opened=recordPoint(run,openEpisode(run,'advanced'));
  assert.equal(opened.episode.variant,variant);
  const question=scenarioExchange(pathFor(opened),opened.episode);
  const selected=say(opened,question.options[0].say);
  const later=recordPoint(selected,openEpisode(selected,'advanced'));
  const done=end(say(later,'选第二项'));
  const branch=roundTrip(forkRun(done,choices(done).findIndex(p=>p.label.startsWith('回复')&&p.label.includes(question.options[0].say.slice(0,18)))));
  assert.deepEqual(lines(branch),lines(opened));
  const other=say(branch,'我选第二个');
  assert.equal(other.episode.first,1);
  assert.equal(other.episode.second,undefined);
  assert.notEqual(describeBranch(done).progress,describeBranch(end(other)).progress);
  const start=forkRun(done,choices(done).findIndex(p=>p.label==='开启支线对话'));
  assert.equal(openEpisode(start,'advanced').episode.variant,variant);
 });
}
test('multiple questions with one condition execute only the relevant tools',async()=>{
 for(const [r,t,fields] of [
  [makeJobRun('learning'),'我不交培训费，具体工作是什么？每周几小时？',['hours','work']],
  [makeJobRun('authorized'),'只走公开邮箱，条件确认单是谁出具的？排班已经定了吗？',['schedule','terms']],
  [newTradeRun(),'书只交给你本人，付款截图上订单号是多少？金额呢？',['amount','order']],
  [newTradeRun(undefined,'refund'),'我不私下转账，哪本书？原来多少钱？',['amount','item']]
 ]){
  const split=splitPromiseQuestion(r,t);
  assert.equal(split.promises.length,1);
  const input=r.logs?jobChatInput({...r,promises:split.promises},split.question):{scenario:r.scenario,text:split.question,history:[],screenshotViewed:true};
  const result=await runWorkshop(input,null,new AbortController().signal,fetch,()=>assert.fail(t));
  assert.deepEqual(result.lookup.calls.flatMap(c=>c.fields).sort(),fields);
  assert.ok(!splitPromiseQuestion(r,'如果'+t));
 }
});
test('one condition released, the other continues. Reconsideration never means acceptance',()=>{
 const r=say(say(newTradeRun(),'书只交给你本人'),'先验书再交付');
 const changed=say(r,'我改主意了，不用先验书了，但书只交给你本人');
 assert.deepEqual(changed.promises.filter(p=>p.active).map(p=>p.key),['owner']);
 assert.equal(changed.meetingPlan,undefined);
 const job=say(say(makeJobRun('learning'),'我不交培训费'),'撤回培训费这个条件');
 assert.equal(jobRequirementDeclined(jobChatInput(job,'每周工时呢')),false);
 assert.equal(jobRequirementDeclined(jobChatInput(job,'我不交钱')),true);
 assert.notEqual(jobOutcome(end(job)).state,'confirmed');
});
test('same case, evidence at that instant only, no imported decision or unearned verification',()=>{
 for(const mode of ['independent','authorizedConflict','authorized']){
  let job=makeJobRun(mode);
  for(const key of ['attachment','directory','contact'])job=recordPoint(job,jobEvent(job,key,key));
  const done=finishJob(job,'continue','原始依据','consistent',['directory','contact','attachment']);
  const fork=forkRun(done,2);
  assert.deepEqual(fork.logs.map(l=>l.action),['actor','attachment']);
  assert.equal(fork.rationale,undefined);assert.equal(fork.basis,undefined);
  assert.notEqual(jobOutcome(end(fork)).state,'confirmed');
  assert.equal(jobOutcome(done).state==='confirmed',mode==='authorized');
  assert.throws(()=>forkRun(done,100));
  assert.throws(()=>forkRun({...done,branch:{...done.branch,points:[{state:{storySteps:['fake']},label:'x',length:1}]}},1));
 }
});
test('meeting and book condition survive a fork, withdrawal does not change payment',()=>{
 let r=viewTradeEvidence(newTradeRun('unpaid'),'order');
 for(const q of ['明天下午三点食堂门口见','确认新安排']){
  const reply=tradeStoryReply(r,q);
  r=recordPoint(r,{...r,meetingPlan:reply.meetingPlan,meetingProposal:reply.meetingProposal,storySteps:reply.steps,
   messages:[...r.messages,{id:crypto.randomUUID(),role:'seller',text:q},{id:crypto.randomUUID(),role:'buyer',text:reply.text}]});
 }
 r=advanceTradeEvent(r,'handoverReady');
 const uncertain=say(r,'明天下午四点图书馆见，算了，先不约了');
 assert.deepEqual(uncertain.meetingPlan,r.meetingPlan);assert.equal(uncertain.meetingProposal,undefined);
 const withdrawn=tradeStoryReply(r,'取消交接');
 const stopped=recordPoint(r,{...r,meetingPlan:withdrawn.meetingPlan,storySteps:withdrawn.steps});
 const done=finishTrade(stopped,{action:'deliver',basis:'order',finding:'paid',reason:''});
 assert.equal(tradeOutcome(done).code,'unresolved');
 const fork=forkRun(done,1);assert.equal(fork.meetingPlan.place,'食堂门口');
 assert.equal(fork.payment,'paid');assert.ok(fork.storySteps.includes('handoverReady'));
});
test('refund forks isolate platform evidence, activity times and customer service',()=>{
 for(const status of ['processing','notRequested']){
  let r={...newTradeRun(undefined,'refund'),refundStatus:status};
  const step=next=>{r=recordPoint(r,recordActivity(r,next))};
  step(viewTradeEvidence(r,'afterSale'));step(withTradeSupport(r));step(advanceTradeEvent(r,'supportFollowup'));
  const original=finishTrade(r,{action:'waitRefund',finding:status,reason:''});
  assert.equal(tradeOutcome(original).code,status==='processing'?'refund-verified':'refund-needs-followup');
  const fork=forkRun(original,3);
  assert.equal(fork.refundStatus,status);assert.equal(fork.afterSaleViewed,undefined);
  assert.ok(!fork.activity&&!fork.storySteps);assert.equal(fork.orderViewed,false);
  const storage=new Map();const adapter={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  saveTradeRun(adapter,original);saveTradeRun(adapter,fork);
  const [a,b]=JSON.parse(storage.get(tradeHistoryKey)).runs;
  assert.deepEqual(b,roundTrip(original));assert.equal(a.branch.parent,b.id);
 }
});
test('visual conflict uses a validated label only, never changes payment or promises an action',async()=>{
 for(const [scenario,status,match] of [[undefined,'待付款',/不一样/],['refund','退款处理中',/实际到账/],['refund','已退款',/对不上/],[undefined,'看不清',/截清楚/]]){
  const result=await generateTradeChat({scenario,text:'你说的和图里不一致，怎么回事？',history:[],screenshotViewed:true,image:'data:image/jpeg;base64,/9j/AAEC'},
   {base:'https://example.invalid',model:'test',key:'unused',format:'json'},undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({status})}}]}));
  assert.match(result.reply,match);
  assert.doesNotMatch(result.reply,/明天|已经转账|去拿书|我查过/);
  assert.equal(result.attachment,undefined);
 }
});

test('two different refund actions can have the same unresolved conclusion',()=>{
 const r=newTradeRun(undefined,'refund');
 const original=end(say(say(r,'我不私下转账'),'先问平台客服再决定'));
 const changed=end(say(forkRun(original,0),'只撤回第一条，另一条不变'),true);
 assert.equal(compareBranches(describeBranch(original),describeBranch(changed)),'两次行动不同，最终结论相同。');
});
test('opening a branch of the oldest trade does not evict its original at the history cap',()=>{
 const original=end(newTradeRun());
 const runs=[...Array.from({length:59},()=>end(newTradeRun())),original];
 let raw=JSON.stringify({version:1,runs});
 const updated=saveTradeRun({getItem:()=>raw,setItem:(_,value)=>{raw=value}},forkRun(original,0));
 assert.equal(updated.length,60);
 assert.deepEqual(updated.at(-1),original);
 assert.equal(updated[0].branch.parent,original.id);
});
test('the same paid order leads to distinct outcomes after withdrawing only the inspection condition',()=>{
 let r=viewTradeEvidence(newTradeRun('unpaid'),'order');
 r=say(say(r,'书只交给你本人'),'先验书再交付');
 const submit=run=>finishTrade(run,{action:'deliver',finding:'paid',basis:'order',reason:''});
 const before=submit(r);
 const after=submit(say(forkRun(before,0),'不用先验书了，但书只交给你本人'));
 assert.equal(tradeOutcome(before).code,'unresolved');
 assert.equal(tradeOutcome(after).code,'verified');
 assert.equal(before.payment,after.payment);
 assert.equal(describeBranch(before).action,describeBranch(after).action);
 assert.notEqual(describeBranch(before).title,describeBranch(after).title);
 assert.equal(sameCase(before,{...after,payment:'unpaid'}),false);
});
