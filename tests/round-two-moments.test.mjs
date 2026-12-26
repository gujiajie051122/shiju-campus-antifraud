import test from 'node:test';
import assert from 'node:assert/strict';
import {bank,practiceLesson,practiceRows,tracks} from '../lib/coaching-plan.ts';
import {returnToReview,learningPath,learningSnapshot,readReviewOrigin} from '../lib/learning-return.ts';
import {findMoment} from '../lib/review-moments.ts';
import {referenceFor} from '../lib/review-reference.ts';
import {choices,recordPoint,forkRun} from '../lib/story-branches.ts';
import {jobEvent,makeJobRun,finishJob} from '../lib/job-workshop.ts';
import {jobReflectionContext,jobReviewInput,jobReviewBasis} from '../lib/job-reflection.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {newTradeRun,finishTrade} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
import {saveAnswer} from '../lib/review-journey.ts';

const say=(r,s,a='我还不能答应你。')=>recordPoint(r,jobEvent(jobEvent(r,'user',s),'actor',a));
test('重放只定位真正提出条件的轮次，问句、假设与转述不取代决定',()=>{
 let r=makeJobRun('learning');
 r=say(r,'我只接受从工资里扣');
 r=say(r,'我要求先拿到发票');
 r=say(r,'如果改成从工资里扣呢？');
 r=say(r,'还记得我的付款条件吗？');
 r=say(r,'室友说先交培训费');
 const done=finishJob(r,'pause'),raw=JSON.stringify(done);
 const m=findMoment(done,'fee');
 assert.equal(m.round,2);
 assert.equal(m.earlier.round,1);
 assert.match(m.note,/票据/);
 assert.match(m.alternative.say,/扣/);
 assert.match(m.alternative.reply,/扣/);
 assert.ok(choices(done)[m.index].label.includes(m.quote));
 assert.equal(jobReviewInput(forkRun(done,m.index)).feeCondition,'deduct');
 assert.equal(JSON.stringify(done),raw);
 assert.equal(findMoment(finishJob(say(makeJobRun('learning'),'如果我先交培训费呢？'),'pause'),'fee'),undefined);
});
test('相同原话按实际记录位置回看，丢失存档节点时不擅自重演',()=>{
 let r=makeJobRun('learning');
 for(const text of ['我要求先拿到发票','我只接受从工资里扣','我要求先拿到发票'])r=say(r,text);
 const done=finishJob(r,'pause');
 const m=findMoment(done,'fee');
 assert.equal(m.round,3);
 assert.equal(jobReviewInput(forkRun(done,m.index)).feeCondition,'deduct');
 const missing=findMoment({...done,branch:undefined},'fee');
 assert.equal(missing.index,undefined);
 assert.equal(missing.alternative,undefined);
});
test('流水归属更正后，推演使用更正前的记录，不能把对话当作到账证据',()=>{
 let t=newTradeRun(undefined,'refund');
 const message=(role,text)=>({id:crypto.randomUUID(),role,text,at:new Date().toISOString()});
 for(const text of ['我有一笔28元的支出，不确定是不是退给你了','我说错了，确实是另外转给你的','我刚才看错了，那笔是另一单的','还记得刚才那笔流水吗？']){
  const pending=recordPoint(t,{...t,messages:[...t.messages,message('seller',text)]});
  const actual=tradeStoryReply(pending,text);
  assert.ok(actual,text);
  t={...pending,storySteps:actual.steps,messages:[...pending.messages,message('buyer',actual.text)]};
 }
 const done=finishTrade(t,{action:'waitRefund',reason:'',finding:'unknown'});
 const m=findMoment(done,'channel');
 assert.equal(m.round,3);assert.equal(m.earlier.round,2);
 assert.match(m.note,/排除/);
 assert.ok(m.alternative);
 assert.equal(Boolean(done.afterSaleViewed),false);
 assert.equal(forkRun(done,m.index).storySteps.includes('paymentTraceMatched'),true);
});
test('学校活动资料样例可回到具体选项，反事实预览不写入分支',()=>{
 let r=makeJobRun('authorized');
 for(const line of ['先说说旧交接样例','我选前者','接着说下去','我选前者'])r=recordPoint(r,respondToFreeChat(r,line));
 const done=finishJob(r,'pause');
 const moment=findMoment(done,'process');
 assert.equal(moment.round,4);
 assert.match(moment.alternative.say,/修改时间/);
 assert.equal(forkRun(done,moment.index).episode.second,undefined);
});
test('四个专项题组可续答，存量用户保留已作答题组，不能串题',()=>{
 for(const [track,focus] of [['fee','fee-condition'],['process','task-scope'],['receipt','payment-trace'],['channel','payment-trace']]){
  const pair=practiceRows(track,[],focus);
  assert.equal(pair.length,2);
  assert.notEqual(pair[0].item.id,bank[track][0].id);
  for(const item of [pair[0].item,bank[track][0]]){
   const answers=[{caseId:item.id,choiceId:String(item.correct),at:new Date().toISOString()}];
   for(const f of [focus,undefined]){
    const [row,other]=practiceRows(track,answers,f);
    assert.equal(row.item.id,item.id);
    assert.equal(row.correct,true);
    assert.equal(other.answer,undefined);
   }
  }
 }
 const input=jobReviewInput(finishJob(say(makeJobRun('learning'),'我要求先拿到发票'),'pause'));
 const ctx=jobReflectionContext(input);
 const [a,b]=practiceRows('fee',[],'fee-condition');
 const answer=(saved,item)=>saveAnswer(saved,jobReviewBasis(input),ctx,'fee',item.id,item.correct);
 assert.equal(answer(undefined,b.item),undefined);
 const saved=answer(undefined,a.item);
 assert.ok(saved);
 assert.equal(answer(saved,bank.fee[1]),undefined);
 assert.equal(answer(saved,b.item).practice.length,2);
});
test('只带合法的复盘课程返回参数，专题进度和推荐课始终来自同一门课程',()=>{
 for(const [topic,focus,course] of [['process','task-scope','job-record'],['channel','payment-trace','trade-record'],['receipt','payment-trace','trade-record']]){
  assert.equal(practiceLesson(topic,focus),course);
  const query=new URLSearchParams({fromReview:topic==='process'?'job':'trade',run:'sample-x',topic,reviewLesson:course});
  const origin=readReviewOrigin(query);
  const ask=learningPath({tab:'ask',scope:course},origin);
  const reloaded=readReviewOrigin(new URL(ask,'http://localhost').searchParams);
  assert.equal(reloaded.reviewLesson,course);
  assert.equal(returnToReview(reloaded),returnToReview(origin));
  const target=learningSnapshot(topic,{completed:[course]},reloaded.reviewLesson);
  assert.ok(target.complete&&target.total>0);
  query.set('reviewLesson','javascript:alert()');
  assert.equal(readReviewOrigin(query).reviewLesson,undefined);
 }
 for(const id of Object.keys(tracks))assert.match(referenceFor(id,false,false).source.url,/^https:\/\//);
 assert.equal(referenceFor('identity',true,false).id,'independent-callback');
 assert.notEqual(referenceFor('process',false,true).id,'unknown-app');
});