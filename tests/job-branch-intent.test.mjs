import test from 'node:test';
import assert from 'node:assert/strict';
import {jobTurnPlan} from '../lib/job-conversation.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {answerLocally} from '../lib/workshop-offline.ts';
import {planLookup} from '../lib/workshop-plan.ts';

const learning=(text,extra={})=>({mode:'learning',text,history:[],opened:true,...extra});
async function replay(q,reply){
 const cfg={model:'qwen-test',format:'json',base:'https://test.invalid',key:'fixture'};
 const result=await generateJobChat(q,cfg,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
 return result.engine;
}

test('招聘联系人不虚构审核人或承诺代改，明确未定的回答可以通过',async()=>{
 for(const text of ['我只是打听，稿子写好是你审核，还是有人帮我改？','文案写完谁来审稿？']){
  const q=learning(text,{opened:false});
  const safe=answerLocally(q).text;
  assert.match(safe,/谁审核.*修改.*还没/);
  assert.equal(await replay(q,safe),'model');
  for(const claim of ['稿子写完是我这边审核。目前还没定具体的修改流程，也没说会有人帮你改。','有编辑负责审核，修改流程还没定。',safe+'我会帮你改稿。'])
   assert.equal(await replay(q,claim),'rules',claim);
 }
});

test('目录未查到编号和消息首发是不同事实，不推断工作室发布',async()=>{
 const text='我查过公开目录，没查到这个编号，原来的招聘消息是你发布的吗？';
 const q=learning(text,{checks:['directory','contact']});
 const safe=answerLocally(q).text;
 assert.match(safe,/同学转.*最早.*没核实.*目录.*没有这个编号/);
 assert.equal(await replay(q,safe),'model');
 assert.equal(await replay(q,'招聘消息是工作室发的，但我不是授权联系人。'),'rules');
 assert.equal(await replay(q,safe+'不过招聘消息是工作室发的。'),'rules');
 assert.doesNotMatch(answerLocally(learning(text)).text,/目录.*没有/);
});

test('试写意向有条件，明示索要题目仍提供现成练习，不能引导缴费',async()=>{
 for(const text of ['如果我只愿意免费试写，请把要求发我看一下','我只想免费试写，给我看看题目','要是只接受免费试稿，能不能把要求发给我？']){
  const q=learning(text);
  assert.deepEqual(jobTurnPlan(q),['material']);
  assert.equal(planLookup(q),undefined);
  const answer=answerLocally(q).text;
  assert.match(answer,/不用交钱.*不算报名[\s\S]*校运会[\s\S]*4×100[\s\S]*三个不同的标题/);
  assert.doesNotMatch(answer,/298|培训费|已报名|已登记/);
  assert.equal((await generateJobChat(q,null)).reply,answer);
 }
 assert.ok(!jobTurnPlan(learning('如果我只愿意免费试写，是不是就会被录用？')).includes('material'));
});

test('面试询问要整理的材料与每周时长，工具读取职责和工时两个字段',()=>{
 const q={...learning('这份工作平时要整理哪些材料，每周要花多少时间？'),mode:'authorized',storyVersion:2,storySteps:[],opened:false};
 assert.deepEqual(jobTurnPlan(q),['work','time']);
 assert.deepEqual(planLookup(q).required,[{name:'read_job_posting',fields:['work','hours']}]);
 assert.match(answerLocally(q).text,/签到表.*照片文件名.*按活动日期归档资料.*每周大约6小时/);
});

test('先不排班后等待本人确定不等于确认排班，后文另有承诺仍要拦截',async()=>{
 const q=learning('我只是在问，先不要给我排班。');
 const safe='好，我先不排班。等你确定了再告诉我。';
 assert.equal(await replay(q,safe),'model');
 for(const claim of ['排班已经定了。','我替你确认。','就按这个安排。','明天直接来上班。']){
  assert.equal(await replay(q,safe+claim),'rules',claim);
 }
});
