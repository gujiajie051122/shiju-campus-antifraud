import {Miniflare} from 'miniflare';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const dir=process.argv[2];
const host='test.example';
const base='https://'+host;
const calls=[];
const mf=new Miniflare({
 modules:true,script:await readFile(join(dir,'_worker.js'),'utf8'),compatibilityDate:'2026-05-15',
 bindings:{DASHSCOPE_API_KEY:'demo-test-value',SHIJU_HOST:host},d1Databases:['DB'],
 outboundService:async req=>{
  assert.equal(new URL(req.url).host,'dashscope.aliyuncs.com');
  const {model}=await req.json();
  calls.push(model);
  const reply='你好，有什么想了解的？';
  return Response.json({choices:[{message:{content:JSON.stringify({reply})},finish_reason:'stop'}],usage:{prompt_tokens:120,completion_tokens:22,total_tokens:142}})
 }});
try{
 const db=await mf.getD1Database('DB');
 const api=(path,init={})=>mf.dispatchFetch(base+'/api/'+path,init);
 const msg={jobWorkshop:true,mode:'learning',text:'你好',opened:false,history:[]};
 const post=(data,headers={})=>api('dialogue',{method:'POST',headers:{origin:base,'content-type':'application/json',...headers},body:JSON.stringify(data)});
 const answer=async response=>{const t=await response.text(); assert(!t.includes('demo-test-value'));const row=JSON.parse(t.trim().split('\n').at(-1));return row.value??row;};
 for(const [r,code] of [[await post({}, {origin:'https://other.example'}),403],[await post({},{origin:''}),403],[await post({}, {'content-type':'text/plain'}),415],[await post({}),400],[await api('unrelated'),404],[await api('dialogue'),405],[await mf.dispatchFetch('https://unbound.example/api/status'),503]])assert.equal(r.status,code);
 assert.equal((await answer(await post(msg))).budgetCode,'unavailable');
 assert.equal(calls.length,0);
 for(const f of ['0000_lucky_hammerhead','0001_validation_code']){
  const sql=await readFile('drizzle/'+f+'.sql','utf8');
  for(const stmt of sql.split('--> statement-breakpoint'))await db.prepare(stmt.trim()).run();
 }
 const status=await api('status');assert.equal((await status.json()).dialogue,'configured');
 const u=await api('usage');const usr=await u.json();console.log('usage',usr.available,usr.limit);
 assert.equal(usr.limit,60);assert(usr.available);
 const cookie=u.headers.get('set-cookie').split(';')[0];
 let reply=await answer(await post(msg,{cookie,accept:'application/x-ndjson'}));
 console.log('stream',reply.engine,reply.budgetCode,reply.reply,calls);
 assert.equal(reply.engine,'model');assert.equal(calls.length,1);
 assert.equal((await (await api('usage',{headers:{cookie}})).json()).used,1);
 const rows=await db.prepare('select * from ai_requests').all();
 const v=rows.results[0];
 const fill=async (n,actor)=>await db.prepare("WITH RECURSIVE counter(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM counter WHERE i < ?1) INSERT INTO ai_requests (request_id,actor_hash,day,feature,model,started_at,lease_until,outcome) SELECT lower(hex(randomblob(16))),?2,?3,'dialogue','qwen3.8-flash',1,2,'ok' FROM counter").bind(n,actor,v.day).run();
 await fill(59,v.actor_hash);
 assert.equal((await answer(await post(msg,{cookie}))).budgetCode,'user_daily');
 await fill(939,'different-guest');
 const pair=await Promise.all([post(msg),post(msg)].map(async p=>answer(await p)));
 assert.equal(calls.length,2);
 assert.equal(pair.filter(x=>x.engine==='model').length,1);
 assert.equal((await db.prepare('select count(*) as n from ai_requests').first()).n,1000);
 assert.equal((await answer(await post(msg))).budgetCode,'site_daily');
 assert.equal(calls.length,2);
 console.log('PASS direct JSON + stream, DB failure closed, same-origin checks, quotas 60/1000 and race on last slot');
}finally{await mf.dispose()}