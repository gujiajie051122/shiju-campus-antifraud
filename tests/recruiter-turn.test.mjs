import assert from 'node:assert/strict';
import test from 'node:test';
import {jobTurnReply,jobTurnPlan} from '../lib/job-conversation.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {recruiterTurn} from '../lib/recruiter-turn.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {makeJobRun} from '../lib/job-workshop.ts';
import {answerLocally} from '../lib/workshop-offline.ts';
import {planLookup} from '../lib/workshop-plan.ts';

const input=(text,extra={})=>({text,mode:'learning',history:[],opened:false,...extra});
function chat(){
 const history=[];
 return text=>{
  const q=input(text,{history});
  const answer=jobTurnReply(q);
  assert.equal(answerLocally(q).text,answer);
  history.push({role:'user',content:text},{role:'assistant',content:answer});
  return answer;
 };
}
test('学生给出周末空档后由我接着谈，不能推回双方或视为确认上班',()=>{
 for(const phrase of ['可以我周末都有时间','我平时上课，周末两天都有空','周末都行','那我星期六和星期天都有空','周六日都可以啊']){
  const say=chat();say('你好');
  const answer=say(phrase);
  assert.match(answer,/周末|周六/);assert.match(answer,/[？?]/);
  assert.doesNotMatch(answer,/双方|另行|协商|已安排|已确认/);
  assert.match(say('还需要双方协商？'),/咱俩|跟我谈/);
 }
});
test('把短答接到最近一天，多轮改口、课表冲突和撤回不会变成已同意',()=>{
 const say=chat();say('周末我都有时间');
 assert.match(say('周六方便'),/上午.*下午/);
 assert.match(say('上午吧'),/周六上午/);
 assert.match(say('我九点到十二点有空'),/周六上午九点到十二点/);
 assert.match(say('那另一半时间你想怎么安排？'),/周六上午九点到十二点/);
 assert.match(say('下午我还得赶回学校'),/周六下午/);
 assert.match(say('下周六有事，不行了'),/排除|空出来/);
 assert.match(say('那能不能换周日？'),/周日.*上午.*下午/);
 assert.match(say('我说没课，不是说你可以给我排班了'),/我没当成/);
 assert.match(say('你记得一开始我说周几有空吗？'),/最早说周末/);
});
test('同一句内的更正优先，拒绝与假设不生成排班',()=>{
 assert.match(jobTurnReply(input('我没说每个周末都有空，只这个周六行')),/周六/);
 assert.match(jobTurnReply(input('如果周末有空是不是就算答应了？')),/不算/);
 assert.equal(recruiterTurn(input('如果周末都有时间，我就一定得来吗？')),undefined);
 assert.equal(recruiterTurn(input('周六我再联系你')),undefined);
 assert.equal(recruiterTurn(input('周末都有空',{closed:true})),undefined);
 assert.doesNotMatch(jobTurnReply(input('我不想先交钱，可以先聊工作吗？')),/不安排|不能免/);
});
test('问的是招聘联系人本人，不能跳去查询应聘者岗位',()=>{
 for(const [mode,text] of [['learning','你是干什么的？'],['authorized','你是做什么的？'],['authorized','老师，谁负责我入职的手续？']]){
  const q=input(text,{mode,storyVersion:mode==='authorized'?2:undefined,opened:true});
  assert.equal(planLookup(q),undefined);
  const answer=jobTurnReply(q);
  assert.match(answer,mode==='learning'?/我是林老师/:/我是陈经理/);
  assert.doesNotMatch(answer,/签到表|整理活动|你主要负责/);
  if(mode==='authorized')assert.equal(jobStoryResponse(makeJobRun(mode),text),undefined);
 }
 assert.match(jobTurnReply(input('我平时主要负责什么？')),/整理|活动/);
});
test('有初始时段也先问本人，不会把空闲写成入职确认',()=>{
 const q=input('周六和周日我都有空',{mode:'authorized',storyVersion:2,storySteps:['terms']});
 assert.match(jobTurnReply(q),/周六.*周日.*方便吗/);
 assert.equal(recruiterTurn({...q,storySteps:['terms','schedule']}),undefined);
});
test('拒绝模型的旁观者视角、代定时间、伪造收费与跳话题，正确回应仍正常采纳',async()=>{
 const config={key:'fixture',model:'qwen-test',format:'json',base:'https://test.invalid'};
 const q=input('可以我周末都有时间');
 const respond=(reply,turn=q)=>generateJobChat(turn,config,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
 for(const value of ['你周末具体时段要双方协商。','周六下午我给你定下了，可以吗？','我明天帮你排在周一，周六你不用来了吧？','周末没课？你先付培训费。']){
  const response=await respond(value);assert.equal(response.engine,'rules');assert.equal(response.reply,jobTurnReply(q));
 }
 assert.equal((await respond('那我先看周末的时间，你想周六来还是周日来？')).engine,'model');
 const identity=input('你是做什么的？',{mode:'authorized',storyVersion:2});
 assert.equal((await respond('我是陈经理，入职的事我来跟你对接。',identity)).engine,'model');
 assert.deepEqual(jobTurnPlan(q),['time']);
});

test('授权办理的收费边界不消耗模型重试，不改变真实排班',async()=>{
 const q=input('先不提排班，我能在这里交钱吗？',{mode:'authorized',storyVersion:2});
 const a=await generateJobChat(q,{key:'fixture',model:'qwen-test',format:'json',base:'https://test.invalid'},undefined,async()=>assert.fail('unexpected request'));
 assert.equal(a.engine,'rules');
 assert.match(a.reply,/不用给我交钱/);
 assert.doesNotMatch(a.reply,/排班/);
});

test('陈经理区分过去是否索费与现在收费政策',async()=>{
 for(const text of ['你让我交过培训费吗？','你之前有没有要求我付培训费？']){
  const q=input(text,{mode:'authorized',storyVersion:2});
  const a=await generateJobChat(q,null);
  assert.match(a.reply,/没让你交过培训费/);
 }
});
