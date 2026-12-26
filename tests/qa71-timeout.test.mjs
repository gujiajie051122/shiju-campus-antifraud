import assert from 'node:assert/strict';
import test from 'node:test';
import {budgetPolicy,finish,reserve} from '../lib/ai-budget.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {requestCompletion} from '../lib/model-service.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {sqliteD1} from './budget-sqlite.mjs';

const env={SHIJU_BAILIAN_ENABLED:'true',SHIJU_QWEN_ONLY:'true',DASHSCOPE_API_KEY:'fixture-local-only'};
const input={screenshotViewed:true,text:'能再说一下金额和订单编号吗？',history:[]};
const good=()=>Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
 id:'call_1',type:'function',function:{name:'read_buyer_receipt',arguments:'{"fields":["amount","order"]}'}
}]}}],usage:{prompt_tokens:534,completion_tokens:32,total_tokens:566}});
function fixture(t,send,limits={}){
 const {db,sql}=sqliteD1();t.after(()=>sql.close());
 const router=createModelRouter(),ctrl=new AbortController(),calls=[],timers=[];
 const policy={...budgetPolicy({SHIJU_REVIEW_MODE:'true'}),...limits};
 const transport=async(_url,init)=>{
  calls.push(JSON.parse(init.body).model);
  return send(calls.length,init.signal,ctrl);
 };
 const ask=()=>router.run({db,policy,userId:'fixture',lookup:true,transport},'dialogue',ctrl.signal,
  (config,fetcher)=>{
   if(config)timers.push([config.timeoutMs,config.deadlineAt]);
   return runWorkshop(input,config,ctrl.signal,fetcher,()=>assert.fail('Unexpected dialogue path'));
  },false,env);
 return {ask,ctrl,calls,timers,status:()=>router.status(env),rows:()=>sql.prepare('SELECT * FROM ai_requests ORDER BY rowid').all()};
}

test('验收 273 | 请求发出后 3.62 秒的有效工具选择应被接收，保留 2.2 秒切换余量',async t=>{
 const start=Date.now();
 let elapsed=0;
 t.mock.method(Date,'now',()=>start+elapsed);
 const ctx=fixture(t,async(_n,attempt)=>{
  elapsed+=3620;
  assert.equal(attempt.aborted,false);
  return good();
 });
 const result=await ctx.ask();
 assert.equal(result.engine,'model');
 assert.equal(result.provider,'bailian-plus');
 assert.match(result.reply,/XY-0726/);
 assert.match(result.reply,/28/);
 assert.deepEqual(ctx.timers,[[4300,start+4300]]);
 assert.equal(ctx.rows().length,1);
});

test('首个请求等到截止时仍无响应头，只切换一次，第二次受同一总时限约束',async t=>{
 const start=Date.now();
 let elapsed=0;
 const timers=[];
 t.mock.method(Date,'now',()=>start+elapsed);
 t.mock.method(AbortSignal,'timeout',ms=>{
  const ctl=new AbortController();
  timers.push({ms,ctl});
  return ctl.signal;
 });
 const ctx=fixture(t,async(n,signal)=>{
  if(n===1){
   elapsed=timers[0].ms;
   timers[0].ctl.abort(new DOMException('private timeout','TimeoutError'));
   signal.throwIfAborted();
  }
  return good();
 });
 const out=await ctx.ask();
 assert.equal(out.provider,'bailian-flash');
 assert.deepEqual(ctx.calls,['qwen3.7-plus','qwen3.8-flash']);
 assert.deepEqual(ctx.timers,[[4300,start+4300],[2200,start+6500]]);
 assert.equal(timers[0].ms+timers[1].ms,6500);
 assert.deepEqual(ctx.rows().map(r=>[r.outcome,r.http_status,r.validation_code,r.total_tokens]),[
  ['failed',null,'request_timeout',null],['model',200,null,566]
 ]);
 assert.equal(ctx.status().providers.every(p=>!p.waitSeconds),true);
 assert.doesNotMatch(JSON.stringify([out,ctx.rows()]),/private timeout|fixture-local-only|能再说一下/);
});

test('外层取消和总截止不二次付费，传输异常不靠异常名称冒充本机超时',async t=>{
 for(const [name,code] of [['AbortError','request_cancelled'],['TimeoutError','request_deadline']]){
  const ctx=fixture(t,async(_n,signal,ctrl)=>{
   ctrl.abort(new DOMException('private cancellation',name));
   signal.throwIfAborted();
  });
  await assert.rejects(ctx.ask(),{name});
  assert.equal(ctx.calls.length,1);
  assert.equal(ctx.rows()[0].outcome,'cancelled');
  assert.equal(ctx.rows()[0].validation_code,code);
  assert.doesNotMatch(JSON.stringify(ctx.rows()),/private cancellation/);
 }
 const ctx=fixture(t,async()=>{throw new DOMException('private outage','TimeoutError');},{bailianDaily:1});
 const result=await ctx.ask();
 assert.equal(ctx.calls.length,1);
 assert.equal(result.engine,'rules');
 assert.equal(result.lookup.method,'local');
 assert.match(result.reply,/XY-0726/);
 assert.equal(ctx.rows()[0].validation_code,'request_network');
 assert.doesNotMatch(JSON.stringify([result,ctx.rows()]),/private outage/);
});

test('账本禁止记录任意传输文本，旧表仍能记录未知用量，过期未发送的请求不出站',async t=>{
 const {sql,db}=sqliteD1();t.after(()=>sql.close());
 for(const legacy of [false,true]){
  if(legacy)sql.exec('ALTER TABLE ai_requests DROP COLUMN validation_code');
  const {id}=await reserve(db,String(legacy),'dialogue','test',budgetPolicy({}),Date.now());
  await finish(db,id,'failed',Date.now(),{requestFailure:legacy?'request_network':'private failure'});
  const record=sql.prepare('SELECT * FROM ai_requests WHERE request_id=?').get(id);
  assert.equal(record.outcome,'failed');assert.equal(record.total_tokens,null);
  assert.equal(record.validation_code,legacy?undefined:null);
 }
 let sent=false;
 await assert.rejects(requestCompletion({deadlineAt:Date.now()-1},{},undefined,async()=>{sent=true;}),{name:'TimeoutError'});
 assert.equal(sent,false);
});
