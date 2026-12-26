import test from 'node:test';
import assert from 'node:assert/strict';
import {createModelRouter} from '../lib/model-router.ts';
import {budgetPolicy} from '../lib/ai-budget.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {sqliteD1} from './budget-sqlite.mjs';
const env={SHIJU_QWEN_ONLY:'true',SHIJU_BAILIAN_ENABLED:'true',DASHSCOPE_API_KEY:'test-fixture-provider',
 ZHIPU_API_KEY:'test-other-token',CLOUDFLARE_ACCOUNT_ID:'1'.repeat(32),CLOUDFLARE_API_TOKEN:'test-other-token',SHIJU_CF_FREE_CONFIRMED:'true'};
const input={mode:'learning',history:[],opened:true,text:'培训说明上要交多少钱？'};
async function exercise(cap,transport,router=createModelRouter()){
 const {db,sql}=sqliteD1(),events=[];
 const signal=AbortSignal.timeout(10000);
 const report=stage=>events.push(stage);
 try{
  const output=await router.run({db,userId:'test-case',policy:{...budgetPolicy({}),bailianDaily:cap},lookup:true,transport,report},
   'dialogue',signal,(config,send)=>runWorkshop(input,config,signal,send,async()=>assert.fail(),report),false,env);
  return {output,events,charged:sql.prepare('SELECT COUNT(*) AS n FROM ai_requests').get().n};
 }finally{sql.close();}
}
test('Qwen-only preview honors opt-in and never enables other configured providers',()=>{
 const status=createModelRouter().status;
 assert.deepEqual(status(env).providers.map(p=>p.id),['bailian-flash','bailian-plus']);
 for(const overrides of [{SHIJU_RULES_ONLY:'true'},{SHIJU_BAILIAN_ENABLED:'false'},{DASHSCOPE_API_KEY:''}])
  assert.deepEqual(status({...env,...overrides}).providers,[]);
 assert.ok(status({...env,SHIJU_QWEN_ONLY:'false'}).providers.some(p=>p.id==='zhipu'));
});
test('both Qwen routes unavailable: keep a usable local answer and explain the paid cap',async()=>{
 for(const cap of [0,1]){
  const {output,charged,events}=await exercise(cap,async()=>Response.json({},{status:429}));
  assert.equal(charged,cap);
  assert.equal(output.budgetCode,'provider_daily');
  assert.match(output.warning,/上限/);
  assert.equal(output.lookup.method,'local');
  assert.match(output.reply,/298/);
  assert.deepEqual(events.slice(-2),['local','reading']);
 }
});
test('two 429s isolate provider cooldown; local read is emitted exactly once on each turn',async()=>{
 const router=createModelRouter();
 const first=await exercise(5,async()=>Response.json({},{status:429,headers:{'Retry-After':'120'}}),router);
 assert.deepEqual(first.events,['selecting','switching','local','reading']);
 assert.equal(first.charged,2);
 const second=await exercise(5,async()=>assert.fail(),router);
 assert.equal(second.charged,0);
 assert.deepEqual(second.events,['local','reading']);
 assert.match(second.output.reply,/298/);
});
test('invalid tool arguments must never create a successful reading event before retry',async()=>{
 const {events,charged,output}=await exercise(4,async()=>Response.json({choices:[{finish_reason:'tool_calls',message:{
  tool_calls:[{type:'function',function:{name:'read_job_notice',arguments:'{"fields":["bad"]}'}}]
 }}]}));
 assert.deepEqual(events,['selecting','validating','switching','validating','local','reading']);
 assert.equal(charged,2);
 assert.equal(output.lookup.method,'local');
});
