import test from 'node:test';
import assert from 'node:assert/strict';
import {sqliteD1} from './budget-sqlite.mjs';
import {budgetPolicy,metered,usageSnapshot,RESERVE_SQL} from '../lib/ai-budget.ts';
import {requestCompletion} from '../lib/model-service.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {readFlow,flowHeaders} from '../lib/flow-stream.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';

const env={SHIJU_BAILIAN_ENABLED:'true',SHIJU_QWEN_ONLY:'true',DASHSCOPE_API_KEY:'mock-provider'};
const config={provider:'bailian',base:'https://example.invalid',model:'qwen3.8-flash',key:'mock-provider',format:'json'};
const model=()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'每周约6小时，具体时段咱们再商量。'})}}]});
const input={mode:'learning',text:'每周工作几个小时？',opened:true,history:[]};
function delayFirstReservation(db){
 const booked=Promise.withResolvers(),resume=Promise.withResolvers();
 let waiting=true;
 const delayed={prepare(query){
  if(query!==RESERVE_SQL||!waiting)return db.prepare(query);
  waiting=false;
  return {bind(...values){return {async run(){
   const result=await db.prepare(query).bind(...values).run();
   booked.resolve();await resume.promise;
   return result;
  }}}};
 }};
 return {booked:booked.promise,resume:resume.resolve,db:delayed};
}

test('取消与预留同时发生时，未发出的请求不占并发或每日额度',async t=>{
 const {db,sql}=sqliteD1();t.after(()=>sql.close());
 const stalled=delayFirstReservation(db);
 let calls=0;
 const ctx={db:stalled.db,userId:'visitor',policy:{...budgetPolicy({}),bailianDaily:1},transport:async()=>{calls++;return model();}};
 const pending=new AbortController();
 const start=signal=>metered(ctx,'dialogue',config,(c,send)=>generateJobChat(input,c,signal,send));
 const active=start(pending.signal);
 await stalled.booked;pending.abort();stalled.resume();
 await assert.rejects(active,{name:'AbortError'});
 assert.equal(calls,0);
 const before=await usageSnapshot(ctx,true);
 assert.equal(before.available,true);
 assert.equal(before.used,0);
 assert.equal((await start(new AbortController().signal)).engine,'model');
 assert.equal(calls,1);
 assert.equal((await usageSnapshot(ctx,true)).used,1);
});

test('已发出的请求即使在读响应时中断也只记一次，不自动切换',async t=>{
 const {db,sql}=sqliteD1();t.after(()=>sql.close());
 const ctl=new AbortController();
 let calls=0,closed=0;
 const ctx={db,userId:'chat',policy:budgetPolicy({}),transport:async()=>{
  calls++;
  const body=new ReadableStream({
   start(c){c.enqueue(new TextEncoder().encode('{"choices":['));setTimeout(()=>ctl.abort(),5);},
   cancel(){closed++;}
  });
  return new Response(body);
 }};
 await assert.rejects(createModelRouter().run(ctx,'dialogue',ctl.signal,
  (c,send)=>generateJobChat(input,c,ctl.signal,send),false,env),{name:'AbortError'});
 assert.equal(calls,1);assert.equal(closed,1);
 assert.equal(sql.prepare('SELECT outcome FROM ai_requests').get().outcome,'cancelled');
 const snapshot=await usageSnapshot(ctx,true);
 assert.equal(snapshot.used,1);assert.equal(snapshot.available,false);
});

test('其他访问者正在预留时首选模型进入冷却，跳过未发出的预留，按访问者分别记账',async t=>{
 const {db,sql}=sqliteD1();t.after(()=>sql.close());
 const stalled=delayFirstReservation(db);
 const router=createModelRouter(),calls=[];
 const signal=new AbortController().signal;
 const ask=(userId,store)=>router.run({userId,db:store,policy:budgetPolicy({}),
  transport:async(_,init)=>{
   const modelId=JSON.parse(init.body).model;
   calls.push([userId,modelId]);
   return modelId===config.model?Response.json({},{status:429,headers:{'Retry-After':'100'}}):model();
  }
 },'dialogue',signal,(c,send)=>generateJobChat(input,c,signal,send),false,env);
 const first=ask('A',stalled.db);await stalled.booked;
 const other=await ask('B',db);stalled.resume();const result=await first;
 assert.deepEqual(other.attempts,['bailian-flash','bailian-plus']);
 assert.deepEqual(result.attempts,['bailian-plus']);
 assert.equal(result.engine,'model');
 assert.deepEqual(calls.map(([user])=>user),['B','B','A']);
 for(const [userId,used] of [['A',1],['B',2]]){
  const snapshot=await usageSnapshot({userId,db,policy:budgetPolicy({})},true);
  assert.equal(snapshot.used,used);
 }
});

test('503 在 Retry-After 期间只调用可用模型，期限过后恢复原顺序',async t=>{
 const {db,sql}=sqliteD1();t.after(()=>sql.close());
 const router=createModelRouter(),signal=new AbortController().signal;
 let now=Date.now(),calls=0,closed=0;
 const ask=()=>router.run({userId:'reviewer',db,policy:budgetPolicy({}),now:()=>now,
  transport:async()=>++calls===1?new Response(new ReadableStream({cancel(){closed++;}}),
   {status:503,headers:{'Retry-After':'95'}}):model()
 },'dialogue',signal,(c,send)=>generateJobChat(input,c,signal,send),false,env);
 assert.equal((await ask()).provider,'bailian-plus');assert.equal(closed,1);
 assert.equal(router.status(env,now).providers[0].waitSeconds,95);
 now+=50000;assert.deepEqual((await ask()).attempts,['bailian-plus']);
 now+=46000;assert.deepEqual((await ask()).attempts,['bailian-flash']);
});

test('读取模型响应时对超长流提前停止，跨字节中文正常还原',async()=>{
 const encoder=new TextEncoder();
 const telemetry=[];let closed=0;
 const send=async()=>new Response(new ReadableStream({
  start(c){c.enqueue(encoder.encode('中'.repeat(40001)));},
  cancel(){closed++;}
 }));
 await assert.rejects(requestCompletion({...config,observe:event=>telemetry.push(event)}, {},undefined,send),/response_size/);
 assert.equal(closed,1);
 assert.equal(telemetry.at(-1).validationCode,'response_size');
 const bytes=encoder.encode(JSON.stringify({choices:[{message:{content:'中文'}}]}));
 const result=await requestCompletion(config,{},undefined,async()=>new Response(new ReadableStream({
  start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close();}
 })));
 assert.equal(result.message.content,'中文');
});

test('上游已返回 HTTP 200 却没有发送正文时，停止读取并保留专用诊断类别',async()=>{
 const controller=new AbortController(),events=[];
 let closed=false;
 const send=async()=>new Response(new ReadableStream({
  start(){setTimeout(()=>controller.abort(new DOMException('slow body','TimeoutError')),5);},
  cancel(){closed=true;}
 }));
 await assert.rejects(requestCompletion({...config,observe:e=>events.push(e)}, {},controller.signal,send),{name:'TimeoutError'});
 assert.equal(closed,true);
 assert.deepEqual(events,[{status:200},{validationCode:'response_timeout'}]);
});

test('已收到完整结果后，长时间未关闭的进度流不会阻塞展示',async()=>{
 let cancelled=false;
 const body=new ReadableStream({
  start(c){c.enqueue(new TextEncoder().encode('{"type":"result","value":{"reply":"已完成"}}\n'));},
  cancel(){cancelled=true;return new Promise(()=>{});}
 });
 const result=await readFlow(new Response(body,{headers:{'Content-Type':flowHeaders.Accept}}));
 assert.equal(cancelled,true);assert.equal(result.reply,'已完成');
});
