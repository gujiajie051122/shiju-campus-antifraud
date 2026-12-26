// Run from the project root with node --experimental-strip-types scripts/check-model-load.mjs
// In-process load exercise. No socket, environment key, local service or existing user data.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {sqliteD1} from '../tests/budget-sqlite.mjs';
import {budgetPolicy,usageSnapshot} from '../lib/ai-budget.ts';
import {budgetVisitor} from '../lib/budget-visitor.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {flowHeaders,flowResponse,readFlow} from '../lib/flow-stream.ts';

const env={SHIJU_QWEN_ONLY:'true',SHIJU_REVIEW_MODE:'true',SHIJU_BAILIAN_ENABLED:'true',DASHSCOPE_API_KEY:'mock-transport'};
const policy=budgetPolicy(env);
// AbortSignal.timeout timers alone do not keep the Node process alive.
const keepAlive=setTimeout(()=>{throw Error('Load exercise timed out');},60000);
const result={kind:'in-process, SQLite, fake Qwen transport, review-mode defaults',policy,groups:[]};
const range=(n,start=0)=>Array.from({length:n},(_,i)=>start+i);
const pct=(arr,q)=>[...arr].sort((a,b)=>a-b)[Math.ceil(q*arr.length)-1];
const fixtures=[
 {ask:generateJobChat,input:{mode:'learning',text:'每周工作几个小时？',opened:true,history:[]},
  reply:'每周约6小时，具体时段咱们再商量。',expected:/6小时/},
 {ask:generateTradeChat,input:{screenshotViewed:true,text:'我这边还没收到钱，你能等我确认后再过来吗？',history:[]},
  reply:'好的，等你核实收款后我再过去。',expected:/等你/}
];
async function group(name,settings,run){
 const {sql,db}=sqliteD1();
 const router=createModelRouter();
 const visitors=new Map();
 const limits={...policy,...settings};
 const metrics={name,requests:0,model:0,local:0,cancelled:0,attempts:0,peak:0,visitorCount:0,blocked:{},queueMs:limits.queueMs,concurrency:limits.siteConcurrent};
 let active=0,clock=Date.now(),leak=false;
 const elapsed=[];
 const getVisitor=id=>{
  if(!visitors.has(id)){
   const {userId,setCookie}=budgetVisitor(new Request('https://shiju.invalid/'));
   visitors.set(id,{userId,cookie:setCookie.split(';')[0],sent:0});
  }
  return visitors.get(id);
 };
 const status=()=>router.status(env,clock);
 const snapshot=id=>usageSnapshot({db,userId:getVisitor(id).userId,policy:limits,now:()=>clock},true);
 const query=async(id,{simulate,controller,timeoutMs}={})=>{
  const start=performance.now();
  metrics.requests++;
  const sample=fixtures[id%2],visitor=getVisitor(id);
  const req=new Request('https://shiju.invalid/api/dialogue',{headers:{...flowHeaders,cookie:visitor.cookie},signal:controller?.signal});
  const ident=budgetVisitor(req);
  assert.equal(ident.userId,visitor.userId);
  const tag='第v'+id+'位';
  const input={...sample.input,text:'我是'+tag+'同学。'+sample.input.text};
  const transport=async(_,init)=>{
   const tags=init.body.match(/第v\d+位/g);
   if(!tags||tags.some(value=>value!==tag))leak=true;
   const {model}=JSON.parse(init.body);
   visitor.sent++;metrics.attempts++;active++;
   metrics.peak=Math.max(active,metrics.peak);
   try{
    const response=await simulate?.({model,signal:init.signal});
    return response??Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:sample.reply})}}]});
   }finally{active--;}
  };
  const stream=await flowResponse(req,ident,'planning',(signal,report)=>router.run(
   {db,...ident,report,policy:limits,transport,now:()=>clock},'dialogue',signal,
   (config,send)=>sample.ask(input,config&&timeoutMs?{...config,timeoutMs}:config,signal,send),false,env
  ));
  const stages=[];
  try{
   const answer=await readFlow(stream,s=>stages.push(s));
   assert.match(answer.reply,sample.expected);
   if(answer.engine==='model'){metrics.model++;assert.equal(answer.reply,sample.reply);}
   else {assert.equal(answer.engine,'rules');metrics.local++;}
   if(answer.budgetCode)metrics.blocked[answer.budgetCode]=(metrics.blocked[answer.budgetCode]??0)+1;
   if(answer.attempts.length>1)assert.ok(stages.includes('switching'));
   return answer;
  }catch(e){
   if(!controller?.signal.aborted)throw e;
   metrics.cancelled++;
  }finally{elapsed.push(Math.round(performance.now()-start));}
 };
 try{
  const advance=ms=>clock+=ms;
  await run({query,advance,snapshot,status,metrics});
  const totals=sql.prepare("SELECT count(*) n, sum(outcome='reserved') pending, count(distinct actor_hash) actors FROM ai_requests").get();
  assert.equal(totals.n,metrics.attempts);assert.equal(Number(totals.pending),0);
  assert.equal(totals.actors,[...visitors.values()].filter(v=>v.sent).length);
  assert.equal(leak,false,'Visitor context leaked across requests');
  assert.equal(active,0);assert.ok(metrics.peak<=limits.siteConcurrent);
  for(const [id,guest] of visitors)assert.equal((await snapshot(id)).used,guest.sent);
  assert.equal(metrics.requests,metrics.model+metrics.local+metrics.cancelled);
  Object.assign(metrics,{visitorCount:visitors.size,p50ms:pct(elapsed,.50),p95ms:pct(elapsed,.95),maxMs:Math.max(...elapsed),
   leakedContexts:0,unclosedReservations:0,usageMismatches:0});
  result.groups.push(metrics);
  console.log(name,JSON.stringify(metrics));
 }finally{sql.close();}
}
await group('queued-60',{},async({query,metrics})=>{
 const replies=await Promise.all(range(60).map(i=>query(i,{simulate:async()=>{await wait(55);}})));
 assert.equal(replies.filter(r=>r.engine==='model').length,60);
 assert.equal(metrics.attempts,60);assert.equal(metrics.peak,policy.siteConcurrent);
});
await group('overload-and-recovery',{},async({query,metrics})=>{
 const saturated=Promise.withResolvers(),free=Promise.withResolvers();
 const n=policy.siteConcurrent;
 const busy=range(n).map(i=>query(i,{simulate:async()=>{if(metrics.attempts===n)saturated.resolve();await free.promise;}}));
 await saturated.promise;
 try{
  const overload=await Promise.all(range(60).map(i=>query(i)));
  assert.ok(overload.every(r=>r.budgetCode==='busy'&&r.engine==='rules'&&r.attempts.length===0));
  assert.equal(metrics.attempts,n);
 }finally{free.resolve();await Promise.all(busy);}
 const recovery=await Promise.all(range(n,100).map(i=>query(i)));
 assert.ok(recovery.every(r=>r.engine==='model'));
 metrics.receivedWhileFull=60;metrics.recovered=recovery.length;
});
for(const [key,code] of [['siteDaily','site_daily'],['bailianDaily','provider_daily']]){
 await group(key+'-8-of-40',{[key]:8},async({query,metrics})=>{
  const wave=await Promise.all(range(40).map(i=>query(i)));
  assert.equal(metrics.attempts,8);assert.equal(metrics.model,8);
  assert.equal(wave.filter(r=>r.budgetCode===code).length,32);
 });
}
await group('minute-and-personal-cap',{userDaily:3,perMinute:2},async({query,advance})=>{
 const wave=await Promise.all(range(16).map(()=>query(0)));
 assert.equal(wave.filter(r=>r.engine==='model').length,1);
 advance(501);assert.equal((await query(0)).engine,'model');
 advance(501);assert.equal((await query(0)).budgetCode,'rapid');
 advance(61000);assert.equal((await query(0)).engine,'model');
 advance(501);assert.equal((await query(0)).budgetCode,'user_daily');
 assert.equal((await query(1)).engine,'model');
});
await group('429-503-and-recovery',{},async({query,advance,status,metrics})=>{
 const busy=await query(0,{simulate:async({model})=>model.includes('flash')?
  new Response(null,{status:429,headers:{'Retry-After':'92'}}):new Response(null,{status:503,headers:{'Retry-After':'25'}})});
 assert.equal(busy.engine,'rules');assert.equal(status().vision,false);
 const outage=await Promise.all(range(40,1).map(i=>query(i)));
 assert.ok(outage.every(r=>!r.attempts.length&&r.engine==='rules'));assert.equal(metrics.attempts,2);
 advance(26000);assert.deepEqual((await query(42)).attempts,['bailian-plus']);
 advance(67000);assert.deepEqual((await query(43)).attempts,['bailian-flash']);
});
await group('body-timeout-and-socket-cut',{},async({query,advance,status,metrics})=>{
 for(const kind of ['timeout','cut']){
  const reply=await query(0,{timeoutMs:200,simulate:async({model})=>{
   if(!model.includes('flash'))return;
   return new Response(new ReadableStream({start(c){
    c.enqueue(new TextEncoder().encode('{"choices":['));
    if(kind==='cut')setTimeout(()=>c.error(Error('socket cut')),5);
   }}));
  }});
  assert.deepEqual(reply.attempts,['bailian-flash','bailian-plus']);
  assert.equal(reply.engine,'model');assert.equal(status().providers[0].state,'offline');
  const rest=await Promise.all(range(12,1).map(i=>query(i)));
  assert.ok(rest.every(r=>r.engine==='model'&&r.attempts.length===1&&r.provider==='bailian-plus'));
  advance(16000);assert.equal((await query(15)).provider,'bailian-flash');
  advance(1000);
 }
 assert.equal(metrics.attempts,30);
});
await group('cancellation',{siteConcurrent:1},async({query,snapshot,advance,metrics})=>{
 const controller=new AbortController(),started=Promise.withResolvers();
 const held=query(0,{controller,simulate:async()=>new Response(new ReadableStream({start(c){
  c.enqueue(new Uint8Array([123]));started.resolve();
 }}))});
 await started.promise;
 const waiting=range(10,1).map(i=>{const c=new AbortController();setTimeout(()=>c.abort(),50);return query(i,{controller:c});});
 await Promise.all(waiting);controller.abort();await held;
 assert.equal(metrics.cancelled,11);assert.equal(metrics.attempts,1);
 assert.equal((await snapshot(0)).available,false);
 advance(45001);assert.equal((await query(0)).engine,'model');
});
result.total=Object.fromEntries(['requests','model','local','cancelled','attempts'].map(key=>[key,result.groups.reduce((s,g)=>s+g[key],0)]));
clearTimeout(keepAlive);
console.log('PASS',result.total);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n',{flag:'wx'});
