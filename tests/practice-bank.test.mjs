import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceBank,practiceCorrect,readPractice} from '../lib/practice-bank.ts';
import {knowledgeChunks} from '../lib/knowledge.ts';
import {readLearning} from '../lib/learning.ts';
import {courseContent} from '../lib/course-content.ts';
import {practiceGuides} from '../lib/practice-scenes.ts';
import {lessonReading} from '../lib/lesson-reading.ts';
import {lessonInsights} from '../lib/lesson-insights.ts';
test('960 tasks cover 120 different scenarios, six topics and all four response formats',()=>{
 assert.equal(practiceBank.length,960);assert.equal(new Set(practiceBank.map(q=>q.id)).size,960);
 assert.equal(new Set(practiceBank.map(q=>q.material)).size,120);
 assert.equal(new Set(practiceBank.map(q=>q.material+'|'+q.question)).size,960);
 for(const topic of new Set(practiceBank.map(q=>q.topic)))assert.equal(practiceBank.filter(q=>q.topic===topic).length,160);
 for(const [kind,n] of [['单选题',360],['多选题',240],['判断题',240],['材料分析',120]])assert.equal(practiceBank.filter(q=>q.kind===kind).length,n);
});
test('all choices, references, explanations and shuffled answer mappings are complete',()=>{
 for(const q of practiceBank){assert.ok(knowledgeChunks.some(s=>s.id===q.sourceId),q.id);assert.ok(q.explanation.length>10);assert.equal(q.reference.length,3);assert.ok(q.sample.length>40);
  if(q.kind==='材料分析'){assert.equal(q.options.length,0);assert.equal(q.correct.length,0);continue;}
  assert.equal(q.options.length,new Set(q.options).size,q.id);assert.equal(q.optionNotes.length,q.options.length);
  assert.ok(q.correct.length>0);assert.ok(q.correct.every(i=>i>=0&&i<q.options.length));assert.ok(q.optionNotes.every(s=>s.length>8));
  assert.equal(practiceCorrect(q,{answer:[...q.correct].reverse(),review:false,at:'2026-11-16'}),true);
  assert.equal(practiceCorrect(q,{answer:q.options.map((_,i)=>i).filter(i=>!q.correct.includes(i)),review:false,at:'2026-11-16'}),false);
 }
});
test('multi-select rejects omissions and extra choices; writing is never auto-scored',()=>{
 const q=practiceBank.find(q=>q.kind==='多选题');const r=answer=>({answer,review:false,at:'2026-11-16'});
 assert.equal(practiceCorrect(q,r(q.correct.slice(1))),false);assert.equal(practiceCorrect(q,r([...q.correct,q.options.findIndex((_,i)=>!q.correct.includes(i))])),false);
 assert.equal(practiceCorrect(practiceBank.find(q=>q.kind==='材料分析'),r('不同的合理表达')),undefined);
});

test('30课的题号、选项顺序和历史正确答案不随题面修订而变化',()=>{
 const previousLessons='jobs job-fee job-channel job-app job-record rewards reward-upgrade reward-freeze cost reward-proof trade-platform trade-link trade-frozen trade-screen trade-record service-call service-code service-share service-urgency service-app identity identity-voice identity-secret identity-callback identity-cost ticket-channel ticket-image ticket-extra ticket-qr ticket-record'.split(' ');
 assert.deepEqual(courseContent.map(c=>c.id),previousLessons);
 const records={};
 for(const [index,id] of previousLessons.entries()){
  for(let variant=0;variant<4;variant++){
   const oldAnswers=[[0],[0],[0],[0,1],[0,1,2],[1],[0],[]];
   for(const [kind,positions] of oldAnswers.entries()){
    const key='bank-'+id+'-'+(variant+1)+'-'+(kind+1);
    const question=practiceBank[index*32+variant*8+kind];
    assert.equal(question.id,key);
    const length=[3,3,3,4,4,2,2,0][kind];
    assert.equal(question.options.length,length);
    const original=positions.map(i=>(i+length-(index+variant+kind)%length)%length).sort();
    assert.deepEqual(question.correct,original,key);
    records[key]={answer:length?original:'保留原来的分析。',review:true,at:'2026-12-26'};
   }
  }
 }
 assert.deepEqual(readPractice(records),records);
});

test('同一课的四份练习材料各自使用完整判断，核对项目与解析经选项轮换后仍相符',()=>{
 for(const {id} of courseContent){
  assert.ok(lessonReading[id]&&lessonInsights[id],id);
  const [evidence,path,...checks]=practiceGuides[id];
  assert.equal(new Set(checks.map(([label])=>label)).size,3,id);
  for(let i=1;i<=4;i++){
   const group=practiceBank.filter(q=>q.id.startsWith('bank-'+id+'-'+i+'-'));
   assert.equal(group.length,8,id);
   const [,claim,route,,scope,,,analysis]=group;
   assert.equal(claim.options[claim.correct[0]],evidence);
   assert.equal(route.options[route.correct[0]],path);
   assert.deepEqual(analysis.reference,checks.map(([,note])=>note));
   for(const [label,note] of checks){
    const pos=scope.options.indexOf(label);
    assert.ok(scope.correct.includes(pos));
    assert.equal(scope.optionNotes[pos],note);
    assert.ok(analysis.sample.includes(label));
   }
   assert.doesNotMatch(JSON.stringify(group),/核对.{1,8}的具体信息|我会回复|建议：|这让后续核实有具体对象|[。，]{2}/);
  }
 }
});

test('换材料后不沿用课文的特定人物、交易金额、截图或退款状态',()=>{
 const forCase=(lesson,variant)=>practiceBank.filter(q=>q.id.startsWith('bank-'+lesson+'-'+variant+'-'));
 const text=(lesson,variant)=>JSON.stringify(forCase(lesson,variant));
 assert.doesNotMatch(text('identity-voice',3),/室友/);
 assert.doesNotMatch(text('service-share',2),/是否存在退款申请|原订单.*退款记录/);
 assert.match(text('service-share',2),/订阅或扣费/);
 assert.doesNotMatch(text('jobs',1),/图片中的公司/);
 assert.doesNotMatch(text('trade-platform',3),/1280|1180/);
 for(const variant of [2,3,4])assert.match(forCase('identity-secret',variant)[0].material,/公开|社团活动/);
 const references={'reward-freeze':'task-freeze','service-code':'secret-code','trade-screen':'screen-sharing','service-share':'screen-sharing','ticket-channel':'ticket-reserve','ticket-extra':'ticket-repay'};
 for(const [lesson,source] of Object.entries(references))assert.ok(practiceBank.filter(q=>q.lesson===lesson).every(q=>q.sourceId===source));
});
test('saved practice validates input and preserves legacy course answers',()=>{
 const q=practiceBank[0],writing=practiceBank.find(q=>q.kind==='材料分析');const entry={answer:[q.correct[0]],review:false,at:'2026-11-16'};
 const loaded=readLearning({completed:['jobs'],answers:{fee:1},practice:{[q.id]:entry,[writing.id]:{answer:'先通过原渠道联系本人，核对具体事情。',review:true,at:'2026-11-16'}}});
 assert.equal(loaded.answers.fee,1);assert.deepEqual(loaded.completed,['jobs']);assert.equal(Object.keys(loaded.practice).length,2);
 assert.deepEqual(readPractice({[q.id]:{...entry,answer:[99]}}),{});assert.deepEqual(readPractice({[writing.id]:{...entry,answer:' '}}),{});
 assert.equal(readPractice({[q.id]:{...entry,answer:[0,0]}})[q.id],undefined);
});
