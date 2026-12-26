import test from 'node:test';
import assert from 'node:assert/strict';
import {sqliteD1} from './budget-sqlite.mjs';
import {budgetPolicy} from '../lib/ai-budget.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {answerKnowledge} from '../lib/knowledge-answer.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';
import {makeJobRun,finishJob} from '../lib/job-workshop.ts';
import {jobReviewInput,jobReflectionContext} from '../lib/job-reflection.ts';

const env={ZHIPU_API_KEY:'test-zhipu-token',CLOUDFLARE_ACCOUNT_ID:'c'.repeat(32),CLOUDFLARE_API_TOKEN:'test-cf-token',SHIJU_CF_FREE_CONFIRMED:'true',SHIJU_LOCAL_MODEL_TOKEN:'d'.repeat(64),SHIJU_LOCAL_MODEL_PORT:'18769'};
const reply='每周大约6小时，具体时段咱们再商量。';
const ok=(data={reply})=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(data)}}],usage:{prompt_tokens:17,completion_tokens:10,total_tokens:27}});
const fail=(status,headers={})=>Response.json({error:{code:'upstream_error'}},{status,headers});
function setup(steps,policy={}){
 const {db,sql}=sqliteD1();
 const router=createModelRouter(),calls=[],controller=new AbortController();
 let time=Date.now();
 const ctx={db,policy:{...budgetPolicy({}),...policy},userId:'example',now:()=>time,transport:async(url,init)=>{
  const step=steps[calls.length];
  calls.push({url,init,body:JSON.parse(init.body)});
  if(!step)throw Error('unexpected request');
  return step(init);
 }};
 const ask=(text='每周工作几个小时？',settings=env)=>router.run(ctx,'dialogue',controller.signal,
  (c,t)=>generateJobChat({mode:'learning',text,opened:true,history:[]},c,controller.signal,t),false,settings);
 const image=()=>router.run(ctx,'dialogue',controller.signal,
  (c,t)=>generateTradeChat({text:'看得清吗？',image:'data:image/jpeg;base64,dGVzdA==',history:[],screenshotViewed:true},c,controller.signal,t),true,env);
 return {router,ctx,calls,controller,ask,image,advance:ms=>time+=ms,rows:()=>sql.prepare('select * from ai_requests').all()};
}
test('free routing gates account and provider credentials, never uses legacy as a paid backup',()=>{
 const router=createModelRouter();
 const old={LLM_BASE_URL:'https://example.invalid/v1',LLM_API_KEY:'secret',LLM_MODEL:'legacy'};
 const ids=e=>router.status(e).providers.map(p=>p.id);
 assert.deepEqual(ids({...old,SHIJU_MULTI_AI:'true'}),[]);
 assert.deepEqual(ids(old),['legacy']);
 assert.deepEqual(ids({...old,...env}),['zhipu','cloudflare','local']);
 assert.deepEqual(ids({...env,SHIJU_CF_FREE_CONFIRMED:'false'}),['zhipu','local']);
 assert.deepEqual(ids({...env,CLOUDFLARE_ACCOUNT_ID:'../bad'}),['zhipu','local']);
 assert.deepEqual(ids({...env,ZHIPU_API_KEY:'',SHIJU_LOCAL_MODEL_PORT:'99999'}),['cloudflare']);
 assert.doesNotMatch(JSON.stringify(router.status(env)),/test-zhipu-token|test-cf-token|cccccccc|dddddddd/);
});
test('rate limit switches credentials and model, records both calls, cools down then restores priority',async()=>{
 const {ask,calls,rows,router,advance,ctx}=setup([()=>fail(429,{'Retry-After':'90'}),()=>ok(),()=>ok(),()=>ok()]);
 const r=await ask();
 assert.equal(r.reflectionWaitMs,1500);assert.equal(r.engine,'model');assert.equal(r.provider,'cloudflare');assert.deepEqual(r.attempts,['zhipu','cloudflare']);
 assert.equal(calls[0].url,'https://open.bigmodel.cn/api/paas/v4/chat/completions');
 assert.equal(calls[0].init.headers.Authorization,'Bearer '+env.ZHIPU_API_KEY);
 assert.equal(calls[0].body.model,'glm-4.7-flash');assert.deepEqual(calls[0].body.thinking,{type:'disabled'});
 assert.equal(calls[1].url,'https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/v1/chat/completions');
 assert.equal(calls[1].init.headers.Authorization,'Bearer '+env.CLOUDFLARE_API_TOKEN);
 assert.equal(calls[1].body.model,'@cf/qwen/qwen3.8-27b');assert.equal(calls[1].body.response_format.type,'json_object');
 assert.equal(calls[1].init.redirect,'manual');
 assert.deepEqual(rows().map(r=>[r.model,r.outcome,r.total_tokens]),[['glm-4.7-flash','failed',null],['@cf/qwen/qwen3.8-27b','model',27]]);
 assert.equal(router.status(env,ctx.now()).providers[0].waitSeconds,90);
 assert.equal((await ask()).budgetCode,'rapid');assert.equal(calls.length,2);
 advance(62000);assert.equal((await ask()).provider,'cloudflare');
 advance(31000);assert.equal((await ask()).provider,'zhipu');
 assert.doesNotMatch(JSON.stringify([rows(),r]),/test-zhipu-token|test-cf-token|cccccccc|dddddddd/);
});
test('network errors, invalid JSON, off-topic and expired credentials all use validated backup',async()=>{
 for(const bad of [()=>{throw new TypeError('offline')},()=>{throw new DOMException('slow','TimeoutError')},()=>new Response('broken'),()=>ok({reply:'每周工作40小时'}),()=>fail(401),()=>fail(403),()=>fail(502)]){
  const {ask,calls,rows}=setup([bad,()=>fail(503),()=>ok()]);
  const result=await ask();
  assert.equal(result.provider,'local');assert.equal(result.reply,reply);assert.equal(rows().length,3);
  assert.equal(calls[2].url,'http://127.0.0.1:18769/v1/chat/completions');
  assert.equal(calls[2].init.headers.Authorization,'Bearer '+env.SHIJU_LOCAL_MODEL_TOKEN);
 }
});
test('all services down yields an in-character response, no cloud retry storm',async()=>{
 const {ask,calls}=setup([()=>fail(503),()=>fail(429),()=>fail(500)]);
 const result=await ask();assert.equal(result.engine,'rules');assert.match(result.reply,/6小时/);
 assert.equal(result.connectionInterrupted,false);
 assert.equal((await ask()).engine,'rules');assert.equal(calls.length,3);
});
test('each backup obeys site, user and minute caps',async()=>{
 for(const limit of [{siteDaily:1},{userDaily:1},{perMinute:1}]){
  const {ask,calls,rows}=setup([()=>fail(503),()=>ok()],limit);
  const result=await ask();assert.ok(result.budgetCode);assert.equal(calls.length,1);assert.equal(rows().length,1);
 }
});
test('no automatic resubmission on cancellation, provider refusal or deterministic stop',async()=>{
 const stop=setup([]);await stop.ask('不做了');assert.equal(stop.calls.length,0);
 for(const reject of [()=>Response.json({choices:[{finish_reason:'content_filter'}]}),()=>Response.json({error:{code:'1301'}},{status:400})]){
  const single=setup([reject]);await single.ask();assert.equal(single.calls.length,1);
 }
 const aborted=setup([()=>{aborted.controller.abort();throw aborted.controller.signal.reason}]);
 await assert.rejects(aborted.ask(),e=>e.name==='AbortError');assert.equal(aborted.calls.length,1);
});
test('image requests go to Cloudflare alone, never reach a text model',async()=>{
 const {image,calls}=setup([()=>fail(503)]);
 const result=await image();assert.equal(result.engine,'rules');assert.match(result.reply,/文字/);
 assert.equal(calls.length,1);assert.match(calls[0].url,/cloudflare/);
 assert.equal(calls[0].body.messages[1].content[1].type,'image_url');
 await image();assert.equal(calls.length,1);
});
test('knowledge and review choose different priorities, preserve retrieval and grounded review on outage',async()=>{
 const {ctx,router,calls,controller,advance}=setup(Array.from({length:6},()=>ok({nonsense:true})));
 const {signal}=controller;
 const k=await router.run(ctx,'knowledge',signal,(c,t)=>answerKnowledge('兼职需要先交培训费怎么办？',c,signal,t),false,env);
 assert.equal(k.engine,'retrieval');assert.ok(k.sources.length);assert.equal(calls[0].body.model,'glm-4.7-flash');
 advance(61000);
 const run=finishJob(makeJobRun('learning'),'exit');
 const input=jobReviewInput(run);
 const review=await router.run(ctx,'reflection',signal,(c,t)=>analyzeReflectionContext(input,jobReflectionContext(input),c,signal,t),false,env);
 assert.deepEqual(review.attempts,['cloudflare','zhipu','local']);assert.equal(review.engine,'rules');
 assert.equal(calls[3].body.model,'@cf/qwen/qwen3.8-27b');
});

test('the forwarded notice stays distinct from the private file when the first model is busy',async()=>{
 const {ctx,router,controller}=setup([()=>fail(429),()=>ok({reply:'群里那张图不是我发的，是同学转的。最早是谁发的，我没留意。'})]);
 const {signal}=controller;
 const input={mode:'learning',text:'不是你发的吗',opened:true,history:[
  {role:'user',content:'你先讲讲群里怎么说的'},
  {role:'assistant',content:'群里只写了整理活动稿，每周六小时。是谁最先发的，我还真没留意。'}]};
 const r=await router.run(ctx,'dialogue',signal,(c,t)=>generateJobChat(input,c,signal,t),false,env);
 assert.equal(r.provider,'cloudflare');assert.match(r.reply,/不是我发的.*同学转.*没留意/);
 assert.deepEqual(r.attempts,['zhipu','cloudflare']);
});
test('transcribing an order number needs no upload, even when vision is cooling down',async()=>{
 const {ctx,router,controller,image,calls}=setup([()=>fail(503)]);
 const {signal}=controller;
 const input={text:'这张图里的订单号是多少？',image:'data:image/jpeg;base64,/9j/AAAAAA==',history:[],screenshotViewed:true};
 const ask=()=>router.run(ctx,'dialogue',signal,(c,t)=>generateTradeChat(input,c,signal,t),true,env);
 for(const count of [0,1]){
  const result=await ask();
  assert.deepEqual(result.attempts,[]);assert.equal(calls.length,count);
  assert.match(result.reply,/号码/);assert.doesNotMatch(result.reply,/看不了|0726/);
  if(!count)await image();
 }
});
test('rejects invented review IDs and gives the backup the same allowed choices',async()=>{
 const {ctx,router,controller,calls}=setup([()=>ok({focusIds:['not-in-run'],factorId:'insufficient'}),()=>ok({focusIds:['choice'],factorId:'insufficient'})]);
 const {signal}=controller;
 const input=jobReviewInput(finishJob(makeJobRun('learning'),'exit')),context=jobReflectionContext(input);
 const r=await router.run(ctx,'reflection',signal,(c,t)=>analyzeReflectionContext(input,context,c,signal,t),false,env);
 assert.equal(r.provider,'zhipu');assert.deepEqual(r.attempts,['cloudflare','zhipu']);assert.deepEqual(r.focusIds,['choice']);
 const ids=context.candidates.map(c=>c.id);
 const format=calls[0].body.response_format;
 assert.equal(format.type,'json_schema');
 assert.equal(format.json_schema.schema.properties.focusIds.minItems,1);
 assert.deepEqual(format.json_schema.schema.properties.focusIds.items.enum,ids);
 assert.ok(calls[1].body.messages[0].content.includes(JSON.stringify(ids)));
});

test('repeated throttling backs off only the busy provider and resets after success',async()=>{
 const limited=()=>fail(429);
 const {ask,ctx,router,advance}=setup([limited,()=>ok(),limited,()=>ok(),()=>ok(),()=>ok(),limited,()=>ok()]);
 const remaining=()=>router.status(env,ctx.now()).providers[0].waitSeconds;
 assert.equal((await ask()).provider,'cloudflare');assert.equal(remaining(),60);
 advance(61000);
 assert.equal((await ask()).provider,'cloudflare');assert.equal(remaining(),120);
 advance(61000);
 assert.deepEqual((await ask()).attempts,['cloudflare']);
 advance(60000);
 assert.equal((await ask()).provider,'zhipu');
 advance(61000);
 assert.equal((await ask()).provider,'cloudflare');assert.equal(remaining(),60);
});
test('absolute Retry-After protects a limited provider across a new round',async()=>{
 const {ask,ctx,router,advance}=setup([()=>fail(429,{'Retry-After':new Date(ctx.now()+180000).toUTCString()}),()=>ok(),()=>ok()]);
 await ask();
 assert.equal(router.status(env,ctx.now()).providers[0].waitSeconds,180);
 advance(121000);
 assert.deepEqual((await ask()).attempts,['cloudflare']);
});

test('rehearsal explicitly disables cloud and local providers even if keys exist',async()=>{
 const {router,ask,calls}=setup([]);
 const demo={...env,SHIJU_RULES_ONLY:'true',LLM_BASE_URL:'https://example.invalid',LLM_API_KEY:'test',LLM_MODEL:'legacy'};
 assert.deepEqual(router.status(demo).providers,[]);
 assert.equal((await ask('一周工作几个小时？',demo)).engine,'rules');
 assert.equal(calls.length,0);
});
