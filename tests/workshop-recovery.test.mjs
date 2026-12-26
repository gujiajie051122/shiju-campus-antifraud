import test from 'node:test';
import assert from 'node:assert/strict';
import {jobEvent,makeJobRun,finishJob} from '../lib/job-workshop.ts';
import {newTradeRun,finishTrade,viewTradeEvidence} from '../lib/trade-simulation.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {pendingJobText,pendingTradeText,tradeRequest} from '../lib/workshop-recovery.ts';
import {choices,recordPoint,previewCheckpoint,forkRun,arrangementChanges} from '../lib/story-branches.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {splitPromiseQuestion,activeConditions} from '../lib/dialogue-promises.ts';

const reload=x=>JSON.parse(JSON.stringify(x));
const say=(r,text)=>{
 const next=respondToFreeChat(r,text);
 assert.ok(next,text);
 return reload(recordPoint(r,next));
};
const cases=[
 [()=>makeJobRun('learning'),'我先不交培训费','我先核实岗位来源再报名'],
 [()=>makeJobRun('authorized'),'只走公开邮箱','等书面确认再决定'],
 [()=>newTradeRun('unpaid'),'书只交给你本人','先验书再交付'],
 [()=>newTradeRun(undefined,'refund'),'我不私下转账','先问平台客服再决定']
];
for(const [start,a,b] of cases){
 test('跨轮修改、澄清、恢复和回滚 '+a,()=>{
  let r=say(say(start(),a),b);
  const labels=activeConditions(r.promises);
  assert.equal(labels.length,2);
  r=say(r,'之前的两条约定还算数吗？');
  r=say(r,'第一条照旧，第二条先撤回');
  assert.deepEqual(activeConditions(r.promises),[labels[0]]);
  r=say(r,'现在还剩哪条约定？');
  const last=(r.logs??r.messages).at(-1).text;
  assert.ok(last.includes(labels[0])&&!last.includes(labels[1]),last);
  for(const s of ['如果恢复刚才撤回的那条呢？','同学说恢复刚才撤回的那条','“恢复刚才撤回的那条”','我没说恢复刚才撤回的那条']){
   assert.deepEqual(respondToFreeChat(r,s)?.promises??r.promises,r.promises,s);
  }
  r=say(r,'恢复刚才撤回的那条');
  assert.deepEqual(activeConditions(r.promises),labels);
  r=say(say(r,'之前的两条约定还算数吗？'),'前者撤回，后者不变');
  r=say(say(r,'之前的两条约定还算数吗？'),'只撤回第二条');
  assert.deepEqual(activeConditions(r.promises),[]);
  r=say(r,'恢复刚才撤回的那条');
  assert.deepEqual(activeConditions(r.promises),[]);
  r=say(r,'后者');
  assert.deepEqual(activeConditions(r.promises),[labels[1]]);
  let end;
  if(r.logs)end=finishJob(recordPoint(r,jobEvent(r,'attachment','核对附件')),'pause','先核实');
  else end=finishTrade(recordPoint(r,viewTradeEvidence(r,'order')),{action:r.scenario?'waitRefund':'pause',finding:'unknown',reason:'先核实'});
  const raw=JSON.stringify(end);
  const n=choices(end).findIndex(p=>p.label.includes(b));
  assert.ok(n>0);
  const at=previewCheckpoint(end,n);
  assert.deepEqual(at.conditions,[labels[0]]);
  assert.equal(at.checks.length,0);
  assert.ok(at.reset.includes(labels[1]));
  const fork=forkRun(end,n);
  assert.deepEqual(activeConditions(fork.promises),at.conditions);
  assert.deepEqual(arrangementChanges(end,fork),{added:[labels[0]],removed:[labels[1]]});
  assert.equal(!!fork.decision,false);
  assert.equal(previewCheckpoint(end,-1),null);
  assert.equal(previewCheckpoint({...end,branch:{...end.branch,points:[{length:99999,label:'x',state:{}}]}},1),null);
  assert.equal(JSON.stringify(end),raw);
 });
}
test('恢复待答求职消息时只保留一次条件和引用，处理后不再重试',()=>{
 const initial=makeJobRun('learning');
 const text='我只是暂时不交钱，具体做什么？';
 const split=splitPromiseQuestion(initial,text);
 assert.equal(split.promises[0].key,'fee');
 const context={...initial,promises:split.promises};
 const sent=reload(recordPoint(initial,jobEvent(context,'user',text)));
 const resume=pendingJobText(sent);
 assert.equal(resume.ack,split.ack);
 assert.deepEqual(resume.input,jobChatInput(context,split.question));
 assert.equal(pendingJobText(jobEvent(sent,'attachment','查看附件')).messageId,resume.messageId);
 assert.equal(pendingJobText(jobEvent(sent,'actor','好的')),undefined);
 assert.equal(pendingJobText(finishJob(sent,'pause','暂缓')),undefined);
 const quote={name:'联系人',text:initial.logs[0].text};
 assert.deepEqual(pendingJobText(jobEvent(initial,'user','这句话呢？',quote)).input,jobChatInput(initial,'这句话呢？',quote));
});
test('交易恢复不重发图片，不复制最后问题或改变确认状态',()=>{
 const r=newTradeRun('unpaid');
 const m={role:'seller',text:'我只交给你本人，在哪见面？',id:crypto.randomUUID(),at:new Date().toISOString()};
 const t=tradeRequest(r,m);
 assert.equal(t.request.promises[0].key,'owner');
 const sent=reload(recordPoint(r,{...r,promises:t.request.promises,messages:[...r.messages,m]}));
 assert.deepEqual(pendingTradeText(sent),t);
 assert.equal(pendingTradeText({...sent,messages:[...r.messages,{...m,hasImage:true}]}),undefined);
 assert.equal(pendingTradeText(r),undefined);
 assert.equal(pendingTradeText(finishTrade(sent,{action:'pause',finding:'unknown',reason:'等一下'})),undefined);
});
