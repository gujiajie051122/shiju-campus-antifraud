import assert from 'node:assert/strict';
import test from 'node:test';
import {ledgerValidationCode,rejected} from '../lib/model-service.ts';
import {metered,budgetPolicy} from '../lib/ai-budget.ts';
import {paidTarget} from '../lib/model-router.ts';
import {flash} from '../lib/bailian.ts';
import {sqliteD1} from './budget-sqlite.mjs';
import {conversationMemory} from '../lib/conversation-memory.ts';
import {tradePerspective} from '../lib/trade-perspective.ts';
import {jobTurnReply} from '../lib/job-conversation.ts';

test('诊断只保存预定义子类，保留首个错误，不跟随异常文字或用户内容',async()=>{
 const {db,sql}=sqliteD1();
 try{
  for(const [i,[code,detail,expected]] of [
   ['trade_shape','Array instead of reply object','trade_shape_array'],
   ['trade_shape','Empty reply','trade_shape_blank'],
   ['episode_discussion','Unclear or reversed alternatives','episode_discussion_order'],
   ['job_dialogue','Compensation facts or scope mismatch','job_dialogue_pay'],
   ['tool_selection','Tool selection differs from requested sources or fields','tool_selection_scope'],
   ['job_dialogue','private fixture text','job_dialogue'],
   ['job_dialogue','toString','job_dialogue'],
   ['job_dialogue','Array instead of reply object','job_dialogue'],
  ].entries()){
   const observed=[];
   const config={...paidTarget(flash,'fixture-key').config,observe:e=>observed.push(e)};
   await metered({db,userId:'qa'+i,policy:budgetPolicy({SHIJU_REVIEW_MODE:'true'}),transport:async()=>new Response('')},'dialogue',config,
    async(c,send)=>{
     await send('https://test.invalid');c.observe({status:200});
     rejected(c,code,detail);rejected(c,'trade_shape','Missing reply field');
     return {engine:'rules'};
    });
   const row=sql.prepare('SELECT * FROM ai_requests ORDER BY rowid DESC LIMIT 1').get();
   assert.equal(row.validation_code,expected);
   assert.doesNotMatch(JSON.stringify([observed,row]),/private fixture text|fixture-key|test.invalid/);
  }
  assert.equal(ledgerValidationCode({validationCode:'trade_shape',reason:'pay'}),'trade_shape');
  assert.equal(ledgerValidationCode({validationCode:'job_dialogue',reason:'user-message'}),'job_dialogue');
  assert.equal(ledgerValidationCode({validationCode:'__proto__',reason:'array'}),'unclassified');
 }finally{sql.close();}
});

test('长对话中先区分招聘人提议和学生空档，再找到初始周末，不能将最晚一次改期当成最早说的时间',()=>{
 const text='你记得一开始我说周几有空吗？';
 const prior='我平时上课，周末两天都有空';
 const all=[{role:'assistant',content:'周五有时间吗？'},{role:'user',content:prior},{role:'assistant',content:'你更想周六来还是周日来？'}];
 for(let i=0;i<22;i++){
  all.push({role:'user',content:i===0?'改到周六上午吧':i===2?'那能不能换周日？':'暂不确定，先核实第'+i+'项工作资料。'},{role:'assistant',content:'好，我等你确认。'});
 }
 const history=conversationMemory(all,text,x=>x.content,x=>x.role==='user');
 assert.ok(history.length<=24);
 assert.ok(history.some(m=>m.content===prior));
 assert.deepEqual(history.slice(-12),all.slice(-12));
 const answer=jobTurnReply({text,history,opened:true,mode:'learning'});
 assert.match(answer,/周末/);
 assert.doesNotMatch(answer,/最早说周五|最早说周日/);
});
test('复合时间按分句归属，换日不继承旧的时段，记忆不会把课排进可用空档',()=>{
 const history=[];
 const say=text=>{
  const answer=jobTurnReply({mode:'learning',history,opened:true,text});
  history.push({role:'user',content:text},{role:'assistant',content:answer});
  return answer;
 };
 const first=say('我周六下午有课，上午九点到十二点能来，周日还没想好。');
 assert.match(first,/避开周六下午.*周六上午九点到十二点.*周日/);
 assert.doesNotMatch(first,/下午九点/);
 assert.match(say('我是说这周六，不是每个周六。'),/只按这周六/);
 const changed=say('上午不行了，换周日傍晚可以不？');
 assert.match(changed,/周六上午.*周日傍晚/);
 assert.doesNotMatch(changed,/周日上午/);
 say('你先别定，我得问问辅导员。');
 assert.match(say('你记得我刚开始说哪天有课吗？'),/周六下午有课/);
 assert.match(say('如果我说周六有事会怎样？'),/假设/);
});

test('查最开始想看哪部分，回到买家的原话，不把卖家提供的两个选项都当成偏好',()=>{
 const text='你记得你最开始想看哪部分吗？';
 const original={role:'buyer',text:'主要看版本对不对，笔记只要不影响做题就行。'};
 const turns=[{role:'seller',text:'你关心版本还是笔记？'},original];
 for(let n=0;n<19;n++)turns.push({role:'seller',text:'等我确认收款再来，先不交书。'+n},{role:'buyer',text:'我等你确认。'});
 const history=conversationMemory(turns,text,m=>m.text,m=>m.role==='seller');
 assert.ok(history.includes(original));
 assert.match(tradePerspective({history,text,screenshotViewed:true}).fallback,/版本/);
 assert.ok(history.length<=24);
});

test('入职意向未确认时分清不同日期，转去聊工作时不再追问时间',()=>{
 const q={history:[],text:'周六下午有课，周日九点到十二点能来。',mode:'authorized',opened:true,storyVersion:2,storySteps:['terms']};
 const reply=jobTurnReply(q);
 assert.match(reply,/避开周六下午.*周日九点到十二点/);
 assert.match(jobTurnReply({...q,text:'你能复述我刚才说的时间吗？',history:[{role:'user',content:q.text},{role:'assistant',content:reply}]}),/周六下午.*周日九点到十二点/);
 assert.match(jobTurnReply({history:[],text:'我有点犹豫，先聊岗位，晚点再排。',mode:'learning',opened:true}),/不排班.*整理.*文案/);
});
