import test from 'node:test';
import assert from 'node:assert/strict';
import {flowHeaders,flowResponse,readFlow} from '../lib/flow-stream.ts';
import {sqliteD1} from './budget-sqlite.mjs';
import {budgetPolicy} from '../lib/ai-budget.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {requestJobWorkshopReply,requestTradeWorkshopReply} from '../lib/workshop-chat-client.ts';
import {withSecurityHeaders} from '../lib/security-headers.ts';
const req=()=>new Request('http://localhost/api/dialogue',{method:'POST',headers:flowHeaders});

test('Progress is visible before completion, keeps quota cookie and emits one final JSON',async()=>{
 const gate=Promise.withResolvers();
 const res=await flowResponse(req(),{setCookie:'visitor=test; HttpOnly'},'retrieving',async(_,report)=>{
  report('retrieving');
  report('raw model output');
  await gate.promise;
  report('explaining');
  return {answer:'已校验的来源'};
 });
 assert.match(res.headers.get('set-cookie'),/HttpOnly/);
 assert.match(res.headers.get('cache-control'),/no-store/);
 const stream=res.body.getReader();
 const decode=async()=>new TextDecoder().decode((await stream.read()).value);
 assert.deepEqual(JSON.parse(await decode()),{type:'stage',stage:'retrieving'});
 gate.resolve();
 assert.equal(JSON.parse(await decode()).stage,'explaining');
 assert.equal(JSON.parse(await decode()).value.answer,'已校验的来源');
 assert.equal((await stream.read()).done,true);
});

test('Cancellation aborts execution, a provider error leaks no body and JSON clients still work',async()=>{
 let aborted=false;
 const stream=await flowResponse(req(),{},'reviewing',signal=>new Promise(resolve=>{
  signal.addEventListener('abort',()=>{aborted=true;resolve({});});
 }));
 await stream.body.cancel();
 assert.equal(aborted,true);
 const failed=await flowResponse(req(),{},'reviewing',async()=>{throw Error('PRIVATE_ERROR');});
 assert.doesNotMatch(await failed.text(),/PRIVATE_ERROR/);
 const old=await flowResponse(new Request('https://example.invalid'),{},'planning',async()=>({reply:'旧版'}));
 assert.deepEqual(await readFlow(old),{reply:'旧版'});
});

test('UTF-8 boundaries and invalid or incomplete NDJSON',async()=>{
 const chunks=text=>new Response(new ReadableStream({start(c){
  for(const b of new TextEncoder().encode(text))c.enqueue(new Uint8Array([b]));
  c.close();
 }}),{headers:{'Content-Type':flowHeaders.Accept}});
 const events=[];
 const ok=await readFlow(chunks('{"type":"stage","stage":"image"}\n{"type":"result","value":{"reply":"识局"}}\n'),s=>events.push(s));
 assert.deepEqual(events,['image']);assert.equal(ok.reply,'识局');
 for(const s of ['{"type":"stage","stage":"planning"}\n','{"type":"stage","stage":"constructor"}\n','{"type":"error"}\n'])
  await assert.rejects(readFlow(chunks(s)));
});

test('A real router on mock transports reports one 429 switch, validates and reads the chosen fields',async t=>{
 const {db,sql}=sqliteD1();
 const env={ZHIPU_API_KEY:'test-zhipu-token',CLOUDFLARE_ACCOUNT_ID:'c'.repeat(32),CLOUDFLARE_API_TOKEN:'test-cf-token',SHIJU_CF_FREE_CONFIRMED:'true'};
 const input={mode:'learning',opened:true,history:[],text:'附件上的费用是多少？'};
 let calls=0;
 const transport=async()=>++calls===1?Response.json({},{status:429}):Response.json({choices:[{
  finish_reason:'tool_calls',message:{tool_calls:[{type:'function',function:{name:'read_job_notice',arguments:'{"fields":["fee"]}'}}]}
 }]});
 t.mock.method(globalThis,'fetch',async(_,init)=>{
  assert.equal(init.headers.Accept,flowHeaders.Accept);
  return flowResponse(req(),{},'planning',(signal,report)=>createModelRouter().run({
   db,policy:budgetPolicy({}),userId:'test',transport,lookup:true,report
  },'dialogue',signal,(config,send)=>runWorkshop(input,config,signal,send,async()=>assert.fail(),report),false,env));
 });
 const stages=[];
 let tool,meta;
 const reply=await requestJobWorkshopReply(input,req().signal,x=>tool=x,x=>meta=x,s=>stages.push(s));
 assert.match(reply,/298/);assert.equal(tool.method,'native');
 assert.deepEqual(stages,['planning','selecting','switching','validating','reading']);
 assert.deepEqual(meta.attempts,['zhipu','cloudflare']);
 assert.equal(sql.prepare('select * from ai_requests').all().length,2);
 sql.close();
});

test('Offline buyer lookup never invents payment or leaks unopened receipt',async t=>{
 let input;
 t.mock.method(globalThis,'fetch',async()=>flowResponse(req(),{},'planning',(signal,report)=>
  runWorkshop(input,null,signal,async()=>assert.fail(),async()=>assert.fail(),report)));
 for(const screenshotViewed of [false,true]){
  input={text:'付款截图上订单号和金额分别是多少？',history:[],screenshotViewed};
  const stages=[];
  const result=await requestTradeWorkshopReply(input,req().signal,s=>stages.push(s));
  assert.equal(result.lookup.method,'local');
  assert.deepEqual(stages,['planning','reading']);
  assert.equal(result.text.includes('XY-0726'),screenshotViewed);
  assert.doesNotMatch(result.text,/卖家已到账/);
 }
 const policy=withSecurityHeaders(new Response()).headers.get('permissions-policy');
 assert.match(policy,/microphone=\(self\)/);
 assert.match(policy,/camera=\(\)/);
});
