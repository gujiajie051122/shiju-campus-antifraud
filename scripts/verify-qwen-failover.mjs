// Fault injection is confined to this CLI. The website never accepts a provider override.
import './sites-env.mjs';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {parseEnv,isDeepStrictEqual} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {createModelRouter} from '../lib/model-router.ts';
import {budgetPolicy} from '../lib/ai-budget.ts';
import {flash,plus,preferPlus} from '../lib/bailian.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {planLookup} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {sqliteD1} from '../tests/budget-sqlite.mjs';
import {normalizeKey} from './setup-bailian.mjs';

const live=process.argv[2]==='--live';
const path=process.argv[3];
if(live&&(!path?.endsWith('.json')||existsSync(path)))throw Error('请使用新的 JSON 文件名。');
const settings=live?parseEnv(readFileSync('.dev.vars.providers','utf8')):{SHIJU_REVIEW_MODE:'true'};
const key=live?normalizeKey(settings.DASHSCOPE_API_KEY??''):'fixture-offline';
if(live&&(settings.SHIJU_BAILIAN_ENABLED!=='true'||settings.SHIJU_RULES_ONLY==='true'))throw Error('百炼未启用');
const env={DASHSCOPE_API_KEY:key,SHIJU_BAILIAN_ENABLED:'true'};
const policy=budgetPolicy(settings);
if(!policy||!policy.bailianDaily)throw Error('请核对站内限额');
const inputs=[
 {mode:'learning',opened:false,text:'每周需要工作多长时间？',history:[
  {role:'user',content:'我想先了解一下兼职。'},{role:'assistant',content:'主要是整理活动稿，你想了解什么？'}]},
 {screenshotViewed:true,text:'付款截图上的订单号和金额分别是多少？',history:[
  {role:'seller',text:'我先看看截图。'},{role:'buyer',text:'好，我发的那张你先看一下。'}]}
];
const rows=[];
let calls=0;
for(const [index,input] of inputs.entries()){
 const router=createModelRouter();
 // Isolate the injected failures from the user's live usage statistics.
 const {db,sql}=sqliteD1();
 const primary=index?plus:flash,secondary=index?flash:plus;
 const row={primary,secondary,live,events:[],attempts:[]};
 let body;
 const transport=async(url,init)=>{
  if(url!=='https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions')throw Error('Unexpected URL');
  const {model,...rest}=JSON.parse(init.body);
  if(!body&&model===primary){
   body=rest;
   row.attempts.push({model,simulated:true,status:429});
   return Response.json({error:{code:'rate_limit_exceeded'}},{status:429,headers:{'Retry-After':'30'}});
  }
  row.sameRequest=isDeepStrictEqual(body,rest);
  if(!row.sameRequest||model!==secondary||row.attempts.length!==1||calls>=2)throw Error('Unexpected retry');
  const trace={model,simulated:!live};
  row.attempts.push(trace);
  let response;
  if(live){
   calls++;
   try{response=await fetch(url,{...init,redirect:'error'});}
   catch(error){trace.network=String(error.cause?.code??error.name).replace(/[^A-Za-z_0-9]/g,'').slice(0,48);throw error;}
  }else{
   response=Response.json({choices:[index?{finish_reason:'tool_calls',message:{tool_calls:[
    {type:'function',function:{name:'read_buyer_receipt',arguments:'{"fields":["order","amount"]}'}}
   ]}}:{finish_reason:'stop',message:{content:'{"reply":"每周大概六小时，具体哪天咱们可以商量。"}'}}]});
  }
  trace.status=response.status;
  const detail=await response.clone().json().catch(()=>null);
  if(!response.ok)trace.code=String(detail?.error?.code??'unknown').replace(/[^A-Za-z0-9._-]/g,'').slice(0,52);
  if(detail?.model===model)trace.modelConfirmed=true;
  if(Number.isInteger(detail?.usage?.total_tokens))trace.tokens=detail.usage.total_tokens;
  return response;
 };
 const emit=stage=>row.events.push(stage);
 const signal=AbortSignal.timeout(22000);
 const start=Date.now();
 const result=await router.run({db,userId:'test-user',policy,transport,lookup:!!planLookup(input),complex:preferPlus(input),report:emit},
  'dialogue',signal,(config,send)=>runWorkshop(input,config,signal,send,()=>index?
    generateTradeChat(input,config,signal,send):generateJobChat(input,config,signal,send),emit),false,env);
 row.ms=Date.now()-start;
 row.engine=result.engine;
 row.provider=result.provider;
 row.reply=result.reply;
 row.method=result.lookup?.method;
 row.cooldown=router.status(env).providers.map(p=>[p.id,p.state]);
 row.ok=Boolean((!live||row.attempts[1]?.modelConfirmed)&&row.sameRequest&&row.attempts[1]?.status===200&&result.engine==='model'&&result.provider===(index?'bailian-flash':'bailian-plus')&&
  (index?row.method==='native'&&/XY-0726/.test(result.reply)&&/28/.test(result.reply):/[6六].*小时/.test(result.reply)));
 sql.close();
 rows.push(row);
 const safe=JSON.stringify({live,calls,rows},null,2).replaceAll(key,'[redacted]');
 if(live)writeFileSync(path,safe,{mode:0o600});
 console.log(JSON.stringify(row).replaceAll(key,'[redacted]'));
 if(live&&index===0)await delay(Math.max(1200,policy.minIntervalMs));
}
if(rows.some(r=>!r.ok))process.exitCode=1;
