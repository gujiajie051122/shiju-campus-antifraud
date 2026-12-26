import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {postAI,replyProblem,AIRequestUnavailable,IncompleteAIResponse} from '../lib/ai-client.ts';
import {requestJobWorkshopReply,requestTradeWorkshopReply} from '../lib/workshop-chat-client.ts';
import {flowHeaders} from '../lib/flow-stream.ts';

function without(t,object,name){
 const original=Object.getOwnPropertyDescriptor(object,name);
 Object.defineProperty(object,name,{value:undefined,configurable:true});
 t.after(()=>Object.defineProperty(object,name,original));
}
for(const method of ['any','timeout','throwIfAborted']){
 test('缺少 AbortSignal.'+method+' 时两个演练都能发起单次 JSON 对话',async t=>{
  without(t,method==='throwIfAborted'?AbortSignal.prototype:AbortSignal,method);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
   const input=JSON.parse(init.body);
   calls.push([url,init.headers.Accept,input.text]);
   return Response.json({engine:'model',reply:input.jobWorkshop?'主要帮我整理活动资料和写校园活动文案，每周大约6小时，具体哪天咱们再商量。':'这本书是我自己上课用的。'});
  });
  const parent=new AbortController();
  const metas=[];
  const first=await requestJobWorkshopReply({mode:'learning',opened:true,history:[],text:'工作安排'},parent.signal,undefined,x=>metas.push(x),()=>{});
  assert.match(first,/6小时/);
  const next=await requestTradeWorkshopReply({history:[],text:'你是帮别人买书吗？'},parent.signal,()=>{});
  assert.match(next.text,/我自己/);
  assert.equal(next.meta.engine,'model');
  assert.equal(metas[0].engine,'model');
  assert.deepEqual(calls,[['/api/dialogue','application/json','工作安排'],['/api/dialogue','application/json','你是帮别人买书吗？']]);
  assert.equal(getEventListeners(parent.signal,'abort').length,0);
 });
}
test('缺少流读取能力时，问答和复盘在发出前选 JSON',async t=>{
 without(t,globalThis,'TextDecoder');
 const requests=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  requests.push([url,init.headers.Accept]);return {ok:true,status:200,headers:new Headers({'Content-Type':'application/json'}),json:async()=>({ok:true})};
 });
 for(const path of ['/api/knowledge','/api/reflection']){
  const {data}=await postAI(path,{question:'演练'},new AbortController().signal,500,()=>{});
  assert.equal(data.ok,true);
 }
 assert.deepEqual(requests,[['/api/knowledge','application/json'],['/api/reflection','application/json']]);
});
test('主动停止与已取消的请求都不能产生新的发送，取消后移除监听',async t=>{
 let calls=0;
 const c=new AbortController();
 t.mock.method(globalThis,'fetch',async(_,init)=>{
  calls++;
  return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason)));
 });
 const pending=postAI('/api/dialogue',{},c.signal,2000,()=>{});
 c.abort();
 await assert.rejects(pending,{name:'AbortError'});
 await assert.rejects(postAI('/api/dialogue',{},c.signal,2000),{name:'AbortError'});
 assert.equal(calls,1);assert.equal(getEventListeners(c.signal,'abort').length,0);
});
test('上游 502 不当成成功，也不重复请求',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('gateway',{status:502});});
 await assert.rejects(postAI('/api/dialogue',{},new AbortController().signal,1000,()=>{}),e=>{
  assert.ok(e instanceof AIRequestUnavailable);assert.match(replyProblem(e),/服务暂时不可用/);return true;
 });
 assert.equal(calls,1);
});
test('NDJSON 截断不显示半条回复，不自动重发，下一次操作切换为 JSON',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async(_,init)=>{
  calls.push(init.headers.Accept);
  return calls.length===1?new Response('{"type":"stage","stage":"generating"}\n{"type":"result",',{headers:{'Content-Type':flowHeaders.Accept}}):Response.json({reply:'完整'});
 });
 const c=new AbortController();
 await assert.rejects(postAI('/api/dialogue',{},c.signal,1200,()=>{}),IncompleteAIResponse);
 assert.deepEqual(calls,[flowHeaders.Accept]);
 const {data}=await postAI('/api/dialogue',{},c.signal,1200,()=>{});
 assert.deepEqual(calls,[flowHeaders.Accept,'application/json']);assert.equal(data.reply,'完整');
});
test('超时覆盖响应正文的读取，超时后不会中断同一个父控制器的新请求',async t=>{
 let count=0;
 const c=new AbortController();
 t.mock.method(globalThis,'fetch',async(_,init)=>{
  if(++count>1)return Response.json({reply:'可以再问'});
  return {headers:new Headers(),status:200,ok:true,json:async()=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new Error('aborted'))))};
 });
 await assert.rejects(postAI('/api/knowledge',{},c.signal,25),{name:'TimeoutError'});
 assert.equal(c.signal.aborted,false);
 assert.equal(getEventListeners(c.signal,'abort').length,0);
 assert.equal((await postAI('/api/knowledge',{},c.signal,500)).data.reply,'可以再问');
});
