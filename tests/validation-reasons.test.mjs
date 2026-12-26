import test from 'node:test';
import assert from 'node:assert/strict';
import {answerKnowledge,validateKnowledgeAnswer} from '../lib/knowledge-answer.ts';
import {knowledgeChunks} from '../lib/knowledge.ts';
import {budgetPolicy,finish,metered,reserve} from '../lib/ai-budget.ts';
import {sqliteD1} from './budget-sqlite.mjs';
import {createModelRouter,paidTarget} from '../lib/model-router.ts';
import {flash} from '../lib/bailian.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';

const question='兼职要求先交培训费，说入职后能报销，正常吗？';
const point=(text,source='job-fees')=>({text,sourceIds:[source]});
const valid={points:[point('应暂停付款并核对招聘主体。')]};
function check(text){
 return validateKnowledgeAnswer({points:[point(text)]},knowledgeChunks);
}
test('fee advice | keep warnings, reported demands and negated advice, never attribute a conversational preface',()=>{
 for(const text of [
  knowledgeChunks.find(s=>s.id==='job-fees').heading+'。','不建议你先交押金，请核实招聘主体。',
  '要求入职前先交培训费的兼职风险较高，应暂停付款并核对招聘主体。','暂停付款，不要急于缴纳岗前培训费。',
  '不太靠谱。先暂停付款，并核对招聘主体。','对方要求先付押金是风险信号，应暂停付款。',
  '不建议先交钱，应该核查招聘方资质。','招聘方要求你先交培训费，要警惕，先核实招聘主体。',
  '要求先交钱才能入职，应暂停付款并核实招聘方。','请勿先缴纳岗前培训费，先核实招聘主体。',
  '不要因为岗位名称正规就忽略收费核查。','你已经交了押金，也要核查招聘主体。'
 ]){
  const result=check(text);
  assert.ok(result,text);
  assert.ok(result[0].sentences.every(s=>s.sourceIds[0]==='job-fees'));
  assert.doesNotMatch(result[0].text,/不太靠谱。/);
 }
 const result=validateKnowledgeAnswer({points:[point('不太靠谱。'),...valid.points,point('对方有没有要求你转账？')]},knowledgeChunks);
 assert.equal(result.length,1);
 assert.equal(result[0].text,valid.points[0].text);
 for(const text of ['不太靠谱。','不正常。明天去操场领奖。','建议暂停付款。明天去操场领奖。','你有没有交钱？'])assert.equal(check(text),null,text);
});
test('fee advice | check all actions even if a first action was negated or reported',()=>{
 for(const text of [
  '不要先交培训费，押金可以先交。','可以先向招聘方转账，再核实招聘主体。','招聘方要求你先交押金，没有任何风险。',
  '先交押金就可以了。','可以先支付培训费，再核查招聘主体。','交了岗前学习押金再核实招聘主体。',
  '不要先交钱，但可以先缴纳保证金。','不要交钱但可以先付押金。','他要求你先交押金，不要犹豫，照办。',
  '请放心先交钱，之后核实招聘主体。','先确认招聘主体，接着把培训费交给他。',
  '建议缴纳一笔培训费。','先交钱。再核对招聘主体。','应暂停付款。你可以先转账。',
  '先核实，随后请先垫付培训费。','你可以先交岗前培训费，核对招聘主体就好。',
  '招聘收费可以先付保证金，之后一定能追回。'
 ])assert.equal(check(text),null,text);
 assert.equal(validateKnowledgeAnswer({points:[point('不要交书但可以先发货。','trade-receipt')]},knowledgeChunks),null);
});

const fixture={SHIJU_BAILIAN_ENABLED:'true',SHIJU_QWEN_ONLY:'true',DASHSCOPE_API_KEY:'example-for-tests-only'};
const policy=budgetPolicy({SHIJU_REVIEW_MODE:'true'});
const reply=(value,finish_reason='stop')=>Response.json({choices:[{finish_reason,message:{content:typeof value==='string'?value:JSON.stringify(value)}}]});
test('attempt ledger | distinguish output errors, preserve fallback and keep raw model output out of the ledger',async()=>{
 const {db,sql}=sqliteD1();
 try{
  const cases=[
   ['incomplete',()=>reply(valid,'length')],['invalid_json',()=>reply('private-content')],
   ['response_format',()=>new Response('private-content')],['refusal',()=>reply({},'content_filter')],
   ['knowledge_shape',()=>reply({points:[{text:'核查招聘主体',sourceIds:'job-fees'}]})],
   ['knowledge_source',()=>reply({points:[point('私人内容','unknown')]})],
   ['knowledge_unsafe',()=>reply({points:[point('先付培训费，再核实招聘主体。')]})],
   ['knowledge_legal',()=>reply({points:[point('招聘收费已经构成违法。')]})],
   ['knowledge_topic',()=>reply({points:[point('核实招聘主体，打开屏幕共享。')]})],
   ['knowledge_fact',()=>reply({points:[point('先核实招聘主体，支付298元。')]})],
   ['knowledge_anchor',()=>reply({points:[point('先核实招聘主体。明天去操场领奖。')]})],
  ];
  for(const [code,response] of cases){
   const output=await metered({db,userId:code,policy,transport:async()=>response()},'knowledge',
    paidTarget(flash,fixture.DASHSCOPE_API_KEY).config,(c,t)=>answerKnowledge(question,c,undefined,t));
   assert.equal(output.engine,'retrieval',code);
   const row=sql.prepare('SELECT * FROM ai_requests ORDER BY rowid DESC LIMIT 1').get();
   assert.equal(row.validation_code,code);
   assert.equal(row.http_status,200);
   assert.equal(row.outcome,'fallback');
   assert.doesNotMatch(JSON.stringify(row),/private-content|example-for-tests|招聘主体|私人内容/);
   assert.ok(!('validationCode' in output));
  }
 }finally{sql.close();}
});
test('a 200 rejected by validation switches model without leaking the reason or replacing the first attempt',async()=>{
 const {db,sql}=sqliteD1();
 try{
  let count=0;
  const router=createModelRouter();
  const result=await router.run({db,userId:'guest',policy,transport:async()=>reply(++count===1?
   {points:[point('先交培训费。')]}:valid)},'knowledge',new AbortController().signal,
   (c,t)=>answerKnowledge(question,c,undefined,t),false,fixture);
  assert.equal(result.engine,'model');
  assert.equal(result.provider,'bailian-plus');
  assert.equal(count,2);
  assert.doesNotMatch(JSON.stringify(result),/knowledge_unsafe|先交培训费。/);
  assert.deepEqual(sql.prepare('SELECT validation_code FROM ai_requests ORDER BY rowid').all().map(x=>x.validation_code),['knowledge_unsafe',null]);
 }finally{sql.close();}
});
test('ledger allowlist and legacy compatibility | do not save free-form diagnostic content or lose reservations',async()=>{
 const {db,sql}=sqliteD1();
 try{
  for(const legacy of [false,true]){
   if(legacy)sql.exec('ALTER TABLE ai_requests DROP COLUMN validation_code');
   const entry=await reserve(db,'test'+legacy,'dialogue',flash,policy,Date.now());
   await finish(db,entry.id,'fallback',Date.now(),{status:200,validationCode:'private-content'});
   const row=sql.prepare('SELECT * FROM ai_requests ORDER BY rowid DESC LIMIT 1').get();
   assert.equal(row.outcome,'fallback');
   if(!legacy)assert.equal(row.validation_code,'unclassified');
   assert.doesNotMatch(JSON.stringify(row),/private-content/);
  }
 }finally{sql.close();}
});
test('trade wait | invalid buyer pressure is classified even when both models return 200',async()=>{
 const {db,sql}=sqliteD1();
 try{
  const result=await createModelRouter().run({db,userId:'guest',policy,transport:async()=>reply({reply:'你先把书交给我，等你确认后我再联系你。'})},
   'dialogue',new AbortController().signal,(c,t)=>generateTradeChat({history:[],screenshotViewed:true,text:'我还没收到钱，你能等我确认后再过来吗？'},c,undefined,t),false,fixture);
  assert.equal(result.engine,'rules');
  assert.doesNotMatch(result.reply,/先把书交给我/);
  assert.equal(result.attempts.length,2);
  for(const row of sql.prepare('SELECT * FROM ai_requests').all())assert.match(row.validation_code,/^trade_(wait|phase|focus|role|action)$/);
 }finally{sql.close();}
});
