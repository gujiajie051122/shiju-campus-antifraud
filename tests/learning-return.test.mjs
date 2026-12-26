import test from 'node:test';
import assert from 'node:assert/strict';
import {learningPath,learningSnapshot,readReviewOrigin,returnToReview,validQuizScope} from '../lib/learning-return.ts';
import {tracks} from '../lib/coaching-plan.ts';
import {practiceBank} from '../lib/practice-bank.ts';
import {readLearning} from '../lib/learning.ts';

const parse=path=>new URL(path,'https://local.invalid').searchParams;
for(const [from,topics,review] of [['job',['identity','fee','process'],'/review'],['trade',['receipt','handover','channel','refund'],'/simulation/trade']]){
 test(from+' · 课程、专题、问答、题库、刷新后均返回同一记录及题组',()=>{
  for(const topic of topics){
   const scope=tracks[topic].lesson;
   const origin={from,run:'abc-123_test',topic};
   let active=origin;
   for(const next of [{tab:'courses',lesson:scope},{tab:'quiz',scope},{tab:'ask',scope},{tab:'courses',lesson:'jobs',scope},{tab:'quiz',scope},{tab:'quiz',scope:''}]){
    const query=parse(learningPath(next,active));
    active=readReviewOrigin(query);
    assert.deepEqual(active,origin);
    assert.equal(returnToReview(active),review+'?run=abc-123_test&topic='+topic+'#review-practice');
    assert.equal(query.get('scope')??'',next.scope??'');
    assert.equal(query.get('lesson')??'',next.lesson??'');
    assert.equal(query.get('tab')??'courses',next.tab);
   }
   assert.ok(learningSnapshot(topic,readLearning(null)).total>0);
  }
 });
}

test('只保留已知情景、有效标识和本情景可用方向，忽略任意返回地址',()=>{
 for(const query of ['fromReview=trade&run=../review','fromReview=job&run=xx%26topic%3Dprocess','fromReview=job&run=1&run=2','fromReview=https%3A%2F%2Fa&run=a','fromReview=trade&run=','fromReview=job&run='+('x'.repeat(81))]){
  assert.equal(readReviewOrigin(new URLSearchParams(query)),undefined);
 }
 for(const topic of ['','&topic=__proto__','&topic=receipt','&topic=constructor']){
  const origin=readReviewOrigin(new URLSearchParams('fromReview=job&run=a&next=https://evil.invalid'+topic));
  assert.equal(returnToReview(origin),'/review?run=a#review-practice');
  assert.equal(learningPath({tab:'quiz',scope:'///x'},origin),'/learn?tab=quiz&fromReview=job&run=a');
 }
 assert.equal(learningPath({tab:'courses',lesson:'javascript:alert()'}),'/learn');
 assert.equal(learningPath({tab:'ask',scope:'wrong'}),'/learn?tab=ask');
 assert.equal(validQuizScope('wrong'),'wrong');
 assert.equal(validQuizScope(practiceBank[0].id),practiceBank[0].id);
 assert.equal(validQuizScope('unknown'),'');
});

test('专题累计取同课已保存的作答，不把做题视为课程完成或材料题答对',()=>{
 const course=practiceBank.filter(q=>q.lesson===tracks.fee.lesson);
 const unrelated=practiceBank.find(q=>q.lesson!==tracks.fee.lesson&&q.kind==='单选题');
 const choice=course.find(q=>q.kind==='单选题');
 const material=course.find(q=>q.kind==='材料分析');
 const response=(answer,review=false)=>({answer,review,at:new Date().toISOString()});
 const practice={
  [choice.id]:response([(choice.correct[0]+1)%choice.options.length]),
  [material.id]:response('去原发布渠道对照费用说明。'),
  [unrelated.id]:response(unrelated.correct),
  ['invalid']:response([1])
 };
 const first=readLearning({practice,completed:['jobs']});
 const snapshot=JSON.stringify(first);
 assert.deepEqual(learningSnapshot('fee',first),{title:tracks.fee.title,lesson:'job-fee',submitted:2,total:course.length,revisit:1,complete:false});
 assert.equal(JSON.stringify(first),snapshot);
 practice[choice.id]=response(choice.correct);
 const next=readLearning({practice,completed:['job-fee']});
 assert.equal(learningSnapshot('fee',next).revisit,0);
 assert.equal(learningSnapshot('fee',next).complete,true);
 practice[material.id].review=true;
 assert.equal(learningSnapshot('fee',readLearning({practice})).revisit,1);
});
