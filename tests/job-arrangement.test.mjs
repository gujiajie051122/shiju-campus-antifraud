import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent} from '../lib/job-workshop.ts';
import {jobChatInput,jobTurnPlan} from '../lib/job-conversation.ts';
import {answerLocally} from '../lib/workshop-offline.ts';
import {generateJobChat,parseJobChat} from '../lib/job-dialogue.ts';
import {validJobRoleReply,jobRoleContext} from '../lib/job-role.ts';

const start=()=>jobEvent(makeJobRun('learning'),'attachment','已查看附件');
const ask=(text,run=start())=>jobChatInput(run,text);
const reply=(text,run)=>answerLocally(ask(text,run)).text;
const next=(run,text)=>jobEvent(jobEvent(run,'user',text),'actor',reply(text,run));

test('工作安排 asks about duties and hours with or without the attachment',async()=>{
 for(const run of [makeJobRun('learning'),start()]){
  for(const text of ['工作安排','了解下工作安排','这份兼职怎么安排？','这个岗位具体怎么安排的','怎么安排的呢','工作和时间']){
   const input=ask(text,run);
   assert.deepEqual(jobTurnPlan(input),['work','time'],text);
   const local=answerLocally(input).text;
   assert.match(local,/整理.*资料.*文案.*每周.*6小时/);
   assert.doesNotMatch(local,/培训|缴费|298|双方|交钱|说清楚一点|已确认/);
   assert.ok(validJobRoleReply({reply:local},input));
   const parsed=parseJobChat({...input,jobWorkshop:true});
   assert.ok(parsed);
   assert.equal((await generateJobChat(parsed,null)).reply,local);
  }
 }
});

test('specific questions, corrections and onboarding topics stay separate',()=>{
 for(const text of ['干什么','我要干嘛','具体工作','工作内容怎么安排','不是问时间，我问的是工作内容']){
  assert.deepEqual(jobTurnPlan(ask(text)),['work'],text);
  assert.match(reply(text),/整理.*文案/);
  assert.doesNotMatch(reply(text),/小时|培训/);
 }
 for(const text of ['怎么排','工作时段','上班安排','上班怎么安排','具体怎么上班','上几天班','一周上几个钟','不是问工作内容，我问的是时间']){
  assert.deepEqual(jobTurnPlan(ask(text)),['time'],text);
  assert.match(reply(text),/每周.*6小时/);
  assert.doesNotMatch(reply(text),/整理|培训|已确认/);
 }
 assert.match(reply('培训安排'),/培训/);
 assert.match(reply('工资和工作安排'),/结算周期/);
 assert.match(reply('工资和工作安排'),/整理.*文案[\s\S]*6小时/);
 assert.match(reply('工作安排好了吗'),/没排上/);
 assert.match(reply('工作安排',makeJobRun('authorized')),/签到表.*照片[\s\S]*周六.*周日/);
});

test('follow-up remembers a preference without turning it into a shift',()=>{
 const run=next(start(),'我周六上午有空');
 assert.match(reply('工作安排',run),/每周大约6小时.*周六上午.*不排班/);
 assert.match(reply('工作安排',next(run,'先别排，等我看课表')),/先不排/);
 const denial=reply('我只是说周末有空，没同意排班');
 assert.match(denial,/没当成你同意排班/);
 assert.doesNotMatch(denial,/各三个小时|就从周末挑/);
 assert.match(reply('我只想了解工作安排，没同意入职'),/没答应入职.*整理.*每周/);
 assert.match(reply('不交培训费，只想了解工作安排'),/整理.*文案[\s\S]*6小时/);
 assert.match(reply('我只是想了解工作安排，不代表我同意入职'),/整理.*文案.*6小时/);
 assert.match(reply('周六我有课，周日有时间，工作怎么安排？'),/6小时.*避开周六.*周日.*不定排班/);
});

test('role validation keeps both parts of a job overview and rejects a made-up shift',async()=>{
 const input=ask('工作安排');
 const config={base:'https://example.invalid',key:'test',format:'schema',model:'test'};
 assert.deepEqual(jobRoleContext(input).topics,['work','time']);
 const result=reply=>generateJobChat(input,config,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
 const good='你主要帮我整理活动资料、写文案，每周六个小时左右。你通常哪天没课？';
 assert.equal((await result(good)).engine,'model');
 for(const text of ['每周大约六小时。','主要整理资料和写文案。','你帮我整理资料、写文案，每天六小时。','你帮我整理资料、写文案，每周六小时，周末固定上班。','你整理资料写文案，每周六小时，培训费298元。']){
  const answer=await result(text);
  assert.equal(answer.engine,'rules',text);
  assert.equal(answer.reply,answerLocally(input).text);
 }
});
