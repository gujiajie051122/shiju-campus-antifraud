// Local transport only. Exercise actual routing, cancellation and the SQLite-backed D1 adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {sqliteD1} from './budget-sqlite.mjs';
import {budgetPolicy,usageSnapshot} from '../lib/ai-budget.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';

const env={SHIJU_BAILIAN_ENABLED:'true',SHIJU_QWEN_ONLY:'true',DASHSCOPE_API_KEY:'fake-transport'};
const input={mode:'learning',text:'每周工作几个小时？',opened:true,history:[]};
const good=()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"reply":"每周约6小时，具体时段咱们再商量。"}'}}]});
function broken(){
 return new Response(new ReadableStream({
  start(c){c.enqueue(new TextEncoder().encode('{"choices":['));},
  pull(c){c.error(Error('simulated socket closed'));},
 }));
}
function setup(t,transport,policy={}){
 const {db,sql}=sqliteD1();t.after(()=>sql.close());
 const router=createModelRouter();
 let time=Date.now();
 const context={db,policy:{...budgetPolicy({SHIJU_REVIEW_MODE:'true'}),...policy},transport,now:()=>time};
 return {sql,advance:ms=>time+=ms,info:()=>router.status(env,time),
  snapshot:userId=>usageSnapshot({...context,userId},true),
  ask:(userId,{signal=new AbortController().signal,lookup=false}={})=>router.run(
   {...context,userId,lookup},'dialogue',signal,(config,send)=>generateJobChat(input,config,signal,send),false,env
  )};
}
test('断流与不合格回答分开记录，后续访客跳过断流模型并在冷却后恢复',async t=>{
 for(const lookup of [true,false]){
  let next=true;
  const ctx=setup(t,async()=>{
   if(next){next=false;return broken();}
   return good();
  });
  const primary=lookup?'bailian-plus':'bailian-flash',secondary=lookup?'bailian-flash':'bailian-plus';
  const first=await ctx.ask('first',{lookup});
  assert.deepEqual(first.attempts,[primary,secondary]);assert.equal(first.engine,'model');
  assert.equal(ctx.sql.prepare("SELECT validation_code FROM ai_requests WHERE outcome='fallback'").get().validation_code,'response_interrupted');
  assert.equal(ctx.info().providers.find(p=>p.id===primary).waitSeconds,15);
  for(const id of ['second','third'])assert.deepEqual((await ctx.ask(id,{lookup})).attempts,[secondary]);
  assert.equal((await ctx.snapshot('first')).used,2);
  assert.equal((await ctx.snapshot('second')).used,1);
  ctx.advance(15001);
  assert.deepEqual((await ctx.ask('fourth',{lookup})).attempts,[primary]);
 }
});
test('两款模型均不可用时识图状态同步关闭；恢复任一款即可重新启用',async t=>{
 let calls=0;
 const ctx=setup(t,async()=>++calls===1?broken():calls===2?new Response(null,{status:503,headers:{'Retry-After':'40'}}):good());
 assert.equal(ctx.info().vision,true);
 assert.equal((await ctx.ask('a')).engine,'rules');
 assert.equal(ctx.info().available,false);assert.equal(ctx.info().vision,false);
 assert.equal((await ctx.ask('b')).engine,'rules');assert.equal(calls,2);
 ctx.advance(15001);
 assert.equal(ctx.info().vision,true);
 assert.deepEqual((await ctx.ask('b')).attempts,['bailian-flash']);
});

test('用户取消自己的读取不会让其他访客的模型进入冷却',async t=>{
 const ctl=new AbortController();
 let n=0;
 const ctx=setup(t,async()=>++n===1?new Response(new ReadableStream({
  start(c){c.enqueue(new Uint8Array([123]));setTimeout(()=>ctl.abort(),5);}
 })):good());
 await assert.rejects(ctx.ask('A',{signal:ctl.signal}),{name:'AbortError'});
 const second=await ctx.ask('B');
 assert.deepEqual(second.attempts,['bailian-flash']);
 assert.equal((await ctx.snapshot('A')).used,1);
 assert.equal((await ctx.snapshot('B')).used,1);
 assert.equal(ctx.sql.prepare("SELECT count(*) AS n FROM ai_requests WHERE outcome='cancelled'").get().n,1);
});
