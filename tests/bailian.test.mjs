import {preferPlus,flash,plus} from '../lib/bailian.ts';
import test from 'node:test';
import {configuredFile} from '../scripts/setup-bailian.mjs';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';
import {sqliteD1} from './budget-sqlite.mjs';
import {budgetPolicy,reserve,finish,RESERVE_SQL} from '../lib/ai-budget.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {setTimeout as wait} from 'node:timers/promises';

const env={DASHSCOPE_API_KEY:'test-paid-key',SHIJU_BAILIAN_ENABLED:'true',SHIJU_REVIEW_MODE:'true',
 ZHIPU_API_KEY:'test-zhipu',SHIJU_CF_FREE_CONFIRMED:'true',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'test-backup'};
const input={mode:'learning',text:'每周工作几个小时？',opened:true,history:[{role:'user',content:'想先核实来源再报名。'}]};
const ok=()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'每周大约6小时，具体时段咱们再商量。'})}}]});
const failure=(status=429)=>Response.json({error:{code:'limited'}},{status});
function fixture(handler,changes={}){
 const {db,sql}=sqliteD1(),router=createModelRouter(),requests=[];
 const policy={...budgetPolicy(env),...changes};
 const call=(id='sample',signal=new AbortController().signal,settings=env,body=input,lookup=false)=>{
  const transport=async(url,init)=>{
   requests.push({url,body:JSON.parse(init.body),key:init.headers.Authorization});
   return handler(requests.length);
  };
  return router.run({db,policy,userId:id,transport,lookup,complex:preferPlus(body)},'dialogue',signal,(c,t)=>{
   const chat=()=>'mode' in body?generateJobChat(body,c,signal,t):generateTradeChat(body,c,signal,t);
   return lookup?runWorkshop(body,c,signal,t,chat):chat();
  },!!body.image,settings);
 };
 return {call,router,requests,sql};
}
test('review defaults are opt-in, explicit limits win and demo never activates a paid service',()=>{
 const policy=budgetPolicy(env);
 assert.deepEqual([policy.userDaily,policy.siteDaily,policy.perMinute,policy.minIntervalMs,policy.siteConcurrent,policy.bailianDaily],[1000,10000,30,500,15,1000]);
 assert.equal(budgetPolicy({...env,AI_SITE_CONCURRENT:'2'}).siteConcurrent,2);
 assert.equal(budgetPolicy({...env,SHIJU_BAILIAN_DAILY_LIMIT:'-1'}),null);
 const ids=e=>createModelRouter().status(e).providers.map(p=>p.id);
 assert.deepEqual(ids({...env,SHIJU_RULES_ONLY:'true'}),[]);
 assert.deepEqual(ids({DASHSCOPE_API_KEY:env.DASHSCOPE_API_KEY}),[]);
 assert.deepEqual(ids({SHIJU_BAILIAN_ENABLED:'true'}),[]);
});
test('paid Beijing endpoint uses non-thinking JSON and one key only, preserves the original conversation',async()=>{
 const {call,requests,sql}=fixture(ok);
 const result=await call();
 assert.equal(result.provider,'bailian-flash');
 assert.equal(requests.length,1);
 const [{url,body,key}]=requests;
 assert.equal(url,'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
 assert.equal(key,'Bearer test-paid-key');
 assert.equal(body.model,'qwen3.8-flash');assert.equal(body.enable_thinking,false);assert.equal(body.max_tokens,1024);
 assert.equal(body.response_format.type,'json_object');assert.match(body.messages[0].content,/JSON/);
 assert.match(JSON.stringify(body),/核实来源/);
 assert.doesNotMatch(JSON.stringify([result,sql.prepare('select * from ai_requests').all()]),/test-paid-key/);
});
test('429 and outage switch to Cloudflare then Zhipu, without resending credentials or losing turns',async()=>{
 const {call,requests,router}=fixture(n=>n<4?failure(n===1?429:503):ok());
 const r=await call();
 assert.deepEqual(r.attempts,['bailian-flash','bailian-plus','cloudflare','zhipu']);assert.equal(r.provider,'zhipu');
 assert.deepEqual(requests.map(c=>c.key),['Bearer test-paid-key','Bearer test-paid-key','Bearer test-backup','Bearer test-zhipu']);
 assert.deepEqual(requests[0].body.messages.slice(1),requests[3].body.messages.slice(1));
 assert.equal(router.status(env).providers[0].state,'limit');
 assert.deepEqual((await call('new')).attempts,['zhipu']);
});
test('content refusal stops switching, even if a second provider is ready',async()=>{
 const {call,requests}=fixture(()=>Response.json({error:{code:'DataInspectionFailed'}},{status:400}));
 await call();assert.equal(requests.length,1);
});
test('native material lookup stays grounded, and images never route to a text-only fallback',async()=>{
 const {call,requests}=fixture(n=>n===1?Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[
 {id:'tool-1',type:'function',function:{name:'read_job_notice',arguments:'{"fields":["fee"]}'}}]}}]}):failure(503));
 const r=await call('job',undefined,env,{...input,text:'培训说明上的费用是多少？'},true);
 assert.equal(r.provider,'bailian-plus');assert.equal(requests[0].body.model,plus);assert.equal(r.lookup.method,'native');assert.match(r.reply,/298/);
 assert.ok(requests[0].body.tools.length);
 const pic=await call('trade',undefined,env,{text:'看得清吗？',image:'data:image/jpeg;base64,dGVzdA==',history:[],screenshotViewed:true});
 assert.deepEqual(pic.attempts,['bailian-plus','bailian-flash','cloudflare']);assert.equal(pic.engine,'rules');
 assert.equal(requests[1].body.messages[1].content[1].type,'image_url');
});
test('30 simultaneous visitors use at most 15 seats and wait without double booking',async()=>{
 let busy=0,peak=0;
 const {call,requests,sql}=fixture(async()=>{busy++;peak=Math.max(peak,busy);await wait(50);busy--;return ok()});
 const all=await Promise.all(Array.from({length:30},(_,i)=>call('visitor'+i)));
 assert.equal(peak,15);assert.equal(requests.length,30);assert.ok(all.every(r=>r.provider==='bailian-flash'));
 assert.equal(sql.prepare("select count(*) n from ai_requests where outcome='model'").get().n,30);
});
test('the independent daily ceiling is atomic across users and falls back without billing rejected requests',async()=>{
 const {call,requests,sql}=fixture(ok,{bailianDaily:3});
 const all=await Promise.all(Array.from({length:12},(_,i)=>call('visitor'+i)));
 assert.equal(requests.length,12);assert.equal(all.filter(r=>r.provider==='bailian-flash').length,3);
 assert.equal(all.filter(r=>r.provider==='cloudflare').length,9);
 assert.equal(sql.prepare("select count(*) n from ai_requests where model='qwen3.8-flash'").get().n,3);
});
test('a cancelled visitor in the queue does not call a provider',async()=>{
 let done;const gate=new Promise(resolve=>{done=resolve});
 const {call,requests}=fixture(async()=>{await gate;return ok()},{siteConcurrent:1});
 const first=call('first');await wait(20);
 const c=new AbortController();const queued=call('second',c.signal);await wait(20);c.abort();
 await assert.rejects(queued,e=>e.name==='AbortError');
 done();await first;assert.equal(requests.length,1);
});
test('exhausted global or user allowance cannot be bypassed by switching',async()=>{
 for(const policy of [{userDaily:0},{siteDaily:0},{perMinute:0}]){
  const {call,requests}=fixture(ok,policy);
  const result=await call();assert.equal(requests.length,0);assert.ok(result.budgetCode);
 }
});

test('late success from a parallel chat cannot reset a limit or cause more paid requests',async()=>{
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 const {call,router}=fixture(async n=>{if(n===1)await gate;return n===2?failure():ok()});
 const first=call('first');await wait(15);
 const next=await call('second');assert.equal(next.provider,'bailian-plus');
 release();assert.equal((await first).provider,'bailian-flash');
 assert.equal(router.status(env).providers[0].state,'limit');
 assert.deepEqual((await call('third')).attempts,['bailian-plus']);
});
test('long saturation returns a rules answer instead of losing the question, without a second charge',async()=>{
 const {call,requests}=fixture(async()=>{await wait(160);return ok()},{siteConcurrent:1,queueMs:30});
 const first=call('first');await wait(10);
 const result=await call('other');
 assert.equal(result.budgetCode,'busy');assert.equal(result.engine,'rules');assert.match(result.reply,/6|六/);
 await first;assert.equal(requests.length,1);
});

test('setup preserves backup keys and daily limits, rejects pasted extra settings',()=>{
 const source='ZHIPU_API_KEY=test-backup-key\r\nDASHSCOPE_API_KEY=""\r\nSHIJU_BAILIAN_DAILY_LIMIT=20\r\nSHIJU_BAILIAN_ENABLED=false\r\n';
 const key='sk-simulated-test-key';
 const once=configuredFile(source,key);
 assert.equal(once,configuredFile(once,key));
 const cfg=parseEnv(once);
 assert.equal(cfg.ZHIPU_API_KEY,'test-backup-key');assert.equal(cfg.DASHSCOPE_API_KEY,key);
 assert.equal(cfg.SHIJU_BAILIAN_ENABLED,'true');assert.equal(cfg.SHIJU_BAILIAN_DAILY_LIMIT,'20');
 assert.equal(cfg.SHIJU_REVIEW_MODE,'true');
 assert.throws(()=>configuredFile(source,key+'\nAI_USER_DAILY_LIMIT=9'));
});
test('long and conditional conversations prefer Plus, with Flash preserving the same prior turns on a 429',async()=>{
 const {call,requests}=fixture(n=>n===1?failure():ok());
 const history=Array.from({length:10},(_,i)=>({role:i%2?'assistant':'user',content:'工作安排'+i}));
 assert.equal(preferPlus({...input,text:'如果只是看看，难道我就要交钱？'}),true);
 assert.equal(preferPlus(input),false);
 const r=await call('long',undefined,env,{...input,history});
 assert.deepEqual(r.attempts,['bailian-plus','bailian-flash']);
 assert.deepEqual(requests.map(r=>r.body.model),[plus,flash]);
 assert.deepEqual(requests[0].body.messages,requests[1].body.messages);
 assert.equal(r.provider,'bailian-flash');
});
test('both paid models share one ledger, with no double reservation when capped',async()=>{
 const {call,requests,sql}=fixture(n=>n===1?failure():ok(),{bailianDaily:2});
 const r=await call();
 assert.deepEqual(r.attempts,['bailian-flash','bailian-plus']);
 assert.deepEqual((await call('second')).attempts,['cloudflare']);
 assert.equal(requests.length,3);
 assert.deepEqual(sql.prepare('select model from ai_requests order by rowid').all().map(r=>r.model),[flash,plus,'@cf/qwen/qwen3.8-27b']);
});
test('invalid common key immediately skips the second billed model',async()=>{
 const {call,router}=fixture(n=>n===1?failure(401):ok());
 assert.deepEqual((await call()).attempts,['bailian-flash','cloudflare']);
 assert.deepEqual(router.status(env).providers.slice(0,2).map(p=>p.state),['access','access']);
});
test('knowledge prefers Flash, reflection Plus and only eligible providers see an image',async()=>{
 const {router,sql}=fixture(ok);
 const {db}=sqliteD1();
 for(const feature of ['knowledge','reflection']){
  const result=await router.run({userId:feature,db,policy:budgetPolicy(env),transport:async()=>ok()},feature,new AbortController().signal,
   async(c,t)=>{await t(c.base);return {engine:'model',model:c.model}},false,env);
  assert.equal(result.model,feature==='knowledge'?flash:plus);
 }
 sql.close();
});

test('a seat freed between the reservation and its diagnostic read remains eligible for the queue',async()=>{
 const {db,sql}=sqliteD1();
 const policy={...budgetPolicy(env),siteConcurrent:1};
 const take=(store,id)=>reserve(store,id,'dialogue',flash,policy,1000,2);
 const first=await take(db,'first');
 const interleaved={prepare(query){
  if(query!==RESERVE_SQL)return db.prepare(query);
  return {bind(...args){return {async run(){
   const result=await db.prepare(query).bind(...args).run();
   assert.equal(result.meta.changes,0);
   await finish(db,first.id,'model',1001,{});
   return result;
  }}}};
 }};
 const pending=await take(interleaved,'second');
 assert.deepEqual(pending,{id:null,code:'busy',canWait:true});
 assert.ok((await take(db,'second')).id);
 assert.equal(sql.prepare('select count(*) n from ai_requests').get().n,2);
 sql.close();
});

test('Bailian 403 quota only pauses the affected model and preserves the shared key and history',async()=>{
 for(const code of ['insufficient_quota','AllocationQuota.FreeTierOnly','access_denied']){
  const {router,call,requests}=fixture(n=>n===1?Response.json({error:{code}},{status:403}):ok());
  const result=await call();
  assert.deepEqual(result.attempts,['bailian-flash','bailian-plus']);
  assert.equal(result.provider,'bailian-plus');
  assert.deepEqual(requests[0].body.messages,requests[1].body.messages);
  assert.deepEqual(router.status(env).providers.slice(0,2).map(p=>p.state),[code==='access_denied'?'access':'quota','ready']);
  assert.deepEqual((await call('next')).attempts,['bailian-plus']);
 }
});
