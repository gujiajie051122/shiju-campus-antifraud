import test from 'node:test';
import assert from 'node:assert/strict';
import {recruiterTurn} from '../lib/recruiter-turn.ts';
import {planLookup} from '../lib/workshop-plan.ts';
import {generateJobChat,parseJobChat} from '../lib/job-dialogue.ts';

const input=(text,mode='authorized')=>parseJobChat({text,jobWorkshop:true,opened:true,mode,history:[]});
test('a recruiter answering about their role or their notice must stay in first person',async()=>{
 for(const text of ['你好，是您发的办理通知吗？','陈经理，您给我发的那份入职办理通知对吗？','请问，是不是你发来的入职通知？']){
  assert.equal(planLookup(input(text)),undefined);
  assert.match((await generateJobChat(input(text),null)).reply,/我发/);
  assert.equal(recruiterTurn(input(text,'learning')),undefined);
 }
 for(const mode of ['authorized','learning']){
  for(const text of ['你只是负责联络？','所以您只负责对接吗','你是联系人吗？']){
   const reply=(await generateJobChat(input(text,mode),null)).reply;
   assert.match(reply,/跟你对接/);
   assert.match(reply,mode==='learning'?/林老师/:/陈经理/);
  }
 }
 for(const text of ['我只是负责联络？','你负责联络的客户有多少？','同学说是你发的入职通知','你联系','是我发的办理通知吗？']){
  assert.doesNotMatch(recruiterTurn(input(text))?.reply??'',/我发给你的|负责跟你对接/);
 }
});

test('denials and uncertainty cannot be treated as hiring authority or consent',async()=>{
 const {validRecruiterTurn}=await import('../lib/recruiter-turn.ts');
 const frame=recruiterTurn(input('您只是负责联络吗？'));
 const good='我是陈经理，负责跟你对接这个岗位。我不能替工作室做录用决定。';
 assert.equal(validRecruiterTurn({reply:good},frame),true);
 for(const reply of [good+'你已被录用。', '我是负责人，我能决定录用，我负责对接。','我负责联络。我可以替工作室做录用决定。']){
  assert.equal(validRecruiterTurn({reply},frame),false,reply);
 }
 for(const [t,rule] of [['不是说我已经同意排班了',/不会把/],['等我核实完再说',/等你消息/],['我没同意培训，也没同意交钱',/不安排培训/]]){
  assert.match((await generateJobChat(input(t,'learning'),null)).reply,rule);
 }
});

test('stopping for verification is not a request for another introduction',async()=>{
 const r=await generateJobChat(input('我想等我自己核实完再说','learning'),null);
 assert.match(r.reply,/先核实/);
 assert.doesNotMatch(r.reply,/林老师|附件/);
});
