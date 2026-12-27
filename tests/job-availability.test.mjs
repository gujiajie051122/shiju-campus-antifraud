import assert from 'node:assert/strict';
import test from 'node:test';
import {jobChatInput,jobTurnPlan} from '../lib/job-conversation.ts';
import {jobEvent,makeJobRun} from '../lib/job-workshop.ts';
import {answerLocally} from '../lib/workshop-offline.ts';
import {studentAvailability} from '../lib/recruiter-turn.ts';

const initial='我周末只有周六下午有空，先问问具体做什么，还没答应接这个兼职。';
const repeated=/哪(?:几)?天.{0,6}(?:方便|有空|没课)|什么时候有空|周几没课|已经排|已经确认|就按.{0,6}来上班/;
const input=(text,...prior)=>({text,mode:'learning',opened:true,history:prior.map(content=>({role:'user',content}))});
const reply=q=>answerLocally(q).text;

test('同时介绍空档、询问职责和保留决定时，回答工作和时长，不能再问哪天没课',()=>{
 for(const [text,slot] of [
  [initial,'周六下午'],
  ['我星期天下午有空，主要做些什么？','周日下午'],
  ['我周五晚上没课，想了解工作安排，我没同意入职。','周五晚上'],
  ['我周六没有空，周日上午9-12点可以。具体做什么？','周日上午9-12点'],
 ]){
  const q=input(text);
  assert.equal(studentAvailability(q).free,slot);
  assert.ok(jobTurnPlan(q).includes('work')&&jobTurnPlan(q).includes('time'));
  const answer=reply(q);
  assert.match(answer,/整理.*资料.*文案.*每周大约6小时/);
  assert.ok(answer.includes(slot),answer);
  assert.match(answer,/不定?排班/);
  assert.doesNotMatch(answer,repeated);
 }
});

test('演练历史中只采用学生说过的时间，跨话题继续追问、补充钟点和改口',()=>{
 let run=makeJobRun('learning');
 function send(text){
  const q=jobChatInput(run,text),answer=reply(q);
  run=jobEvent(jobEvent(run,'user',text),'actor',answer);
  assert.doesNotMatch(answer,repeated);
  return answer;
 }
 assert.match(send(initial),/周六下午/);
 send('那工资怎么算？');
 assert.match(send('我刚才说的空闲时间你还记得吗？如果这段时间凑不满六个小时，你这边能怎么安排？'),/周六下午.*不够.*分开/);
 send('下午两点到五点，只有三个小时。');
 assert.match(send('工作安排'),/周六下午两点到五点/);
 assert.match(send('不是周六下午，是周日早上。'),/周日早上/);
 assert.match(send('你还记得我哪天有空吗？'),/周日早上/);
 assert.match(send('先别给我排班，等我看课表。'),/先不排班/);
 assert.match(send('再说下工作安排'),/先不排/);
});

test('假设、转述、联系时间、反问和角色建议都不能覆盖学生明确给过的时间',()=>{
 for(const text of ['你周日有空吗？','如果周日有空怎么办？','室友说周日有空','周日有空，是我朋友说的。','我没说周日有空。','周日再联系','周日可能有空','周日还没确定','每周六小时可以吗？']){
  const q=input(text,initial);
  q.history.push({role:'assistant',content:'周日晚上有空吗？'});
  assert.equal(studentAvailability(q).free,'周六下午',text);
 }
 assert.match(reply(input('如果周日有空怎么办？',initial)),/假设.*不排/);
 assert.match(reply(input('室友说周日有空',initial)),/别人.*不排/);
 const q=input('工作安排');
 q.history.push({role:'assistant',content:'你一般哪几天没课？'});
 assert.doesNotMatch(reply(q),repeated);
});

test('冲突、改口和撤回分开处理，避免把没空、上课或待定的时间当成空档',()=>{
 const pair='周六下午有课，上午九点到十二点能来，周日还不确定。';
 const memory=studentAvailability(input('工作安排',pair));
 assert.equal(memory.free,'周六上午九点到十二点');
 assert.equal(memory.classTime,'周六下午有课');
 assert.equal(studentAvailability(input('那天没空了',initial)).free,'');
 assert.equal(studentAvailability(input('周六下午没有时间了',initial)).free,'');
 assert.equal(studentAvailability(input('周六下午还没定',initial)).free,'');
 assert.equal(studentAvailability(input('我刚才说的是周日早上，不是周六下午。',initial)).free,'周日早上');
 assert.equal(studentAvailability(input('撤回刚才说的时间',initial)).paused,true);
 assert.equal(studentAvailability(input('我周日没有课，周六没空。',initial)).free,'周日');
});
