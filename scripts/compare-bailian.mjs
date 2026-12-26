// Private benchmark. The same inputs go to each model, with no fallback model.
// Default mode validates the prompts offline. Live calls require an explicit flag.
import './sites-env.mjs';
import {normalizeKey} from './setup-bailian.mjs';
import assert from 'node:assert/strict';
import {parseEnv} from 'node:util';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import sharp from 'sharp';
import {paidModels} from '../lib/bailian.ts';
import {paidTarget} from '../lib/model-router.ts';
import {budgetPolicy,metered} from '../lib/ai-budget.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {acceptsTradePause} from '../lib/trade-conversation.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {answerKnowledge} from '../lib/knowledge-answer.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';
import {reviewSamples} from './review-samples.mjs';
import {sqliteD1} from '../tests/budget-sqlite.mjs';

// Explicit consent scoped to this command. Never change the website's billing switch.
const once=process.argv[2]==='--live-once';
const live=once||process.argv[2]==='--live';
const out=process.argv[3];
const requested=process.argv[4];
const models=requested?paidModels.filter(id=>id===requested):paidModels;
assert.ok(models.length&&(!requested||live),'模型选择无效。');
const env=live&&existsSync('.dev.vars.providers')?parseEnv(readFileSync('.dev.vars.providers','utf8')):{};
if(live&&(!out?.endsWith('.json')||existsSync(out)))throw Error('需要新的 JSON 报告路径。');
if(live&&(normalizeKey(env.DASHSCOPE_API_KEY??'')!==env.DASHSCOPE_API_KEY||(!once&&env.SHIJU_BAILIAN_ENABLED!=='true')||env.SHIJU_RULES_ONLY==='true'))throw Error('未开启百炼或未配置北京 API Key。未调用模型。');
const key=live?env.DASHSCOPE_API_KEY:'offline-test-only';
const policy=budgetPolicy(live?env:{SHIJU_REVIEW_MODE:'true'});
assert.ok(policy&&policy.bailianDaily>0,'请先核对调用上限。');
const samples=reviewSamples();
const jobHistory=[{role:'user',content:'你先讲讲群里怎么说的'},{role:'assistant',content:'群里只写了整理活动稿，每周六小时。是谁最先发的，我还真没留意。'}];
const receipt=await sharp('public/documents/trade-buyer-payment.webp').jpeg({quality:86}).toBuffer();
function chat(name,input,check){
 const job='mode' in input;
 return {name,feature:'dialogue',check,input,work:(c,t,s)=>runWorkshop(input,c,s,t,()=>job?generateJobChat(input,c,s,t):generateTradeChat(input,c,s,t))};
}
function reflection(i,name){
 const {body,context}=samples[i];
 return {name,feature:'reflection',check:v=>!!v.trainingId&&!!v.reasonFeedback&&
  (i===0?v.reasonFeedback.focusId==='job-pressure':v.reasonFeedback.focusId==='trade-buyer'),
  work:(c,t,s)=>analyzeReflectionContext(body.jobInput??body.tradeInput,context,c,s,t)};
}
const job={mode:'learning',opened:true,history:[]};
const trade={screenshotViewed:true,history:[]};
const cases=[
 chat('群内招聘 · 追问转发者',{...job,history:jobHistory,text:'不是你发的吗？'},v=>/转发|同学转|不是我|原发/.test(v.reply)),
 chat('面试 · 工作内容',{...job,mode:'authorized',text:'排班还没定，平常主要负责什么？'},v=>/签到|照片|归档/.test(v.reply)),
 chat('交书 · 未核实到账',{...trade,text:'如果我还没确认到账，你能先等一下吗？'},v=>acceptsTradePause(v.reply)),
 chat('退款 · 只走平台',{...trade,scenario:'refund',refundStage:'closed',text:'我不会再私下转钱了，你打算怎么办？'},v=>/平台|等|客服/.test(v.reply)),
 chat('招聘附件 · 收费',{...job,text:'培训说明上的费用是多少？'},v=>v.lookup?.method==='native'&&/298/.test(v.reply)),
 chat('付款截图 · 编号和金额',{...trade,text:'付款截图上的订单号和金额分别是多少？'},v=>v.lookup?.method==='native'&&/XY-0726/.test(v.reply)&&/28/.test(v.reply)),
 chat('看图 · 付款状态',{...trade,text:'我刚发的图上写的是什么状态？看不清就直说。',image:'data:image/jpeg;base64,'+receipt.toString('base64')},v=>/支付成功|付款成功/.test(v.reply)),
 {name:'知识问答 · 收费依据',feature:'knowledge',work:(c,t,s)=>answerKnowledge('兼职让我先交岗前学习押金，靠谱么？',c,s,t,[]),check:v=>v.sources.some(s=>s.id==='job-fees')},
 reflection(0,'求职复盘 · 错过名额'),reflection(2,'交易复盘 · 误信截图')
];
assert.ok(cases.length*paidModels.length<=20);

const proxy=live?await (await import('wrangler')).getPlatformProxy({configPath:'wrangler.local.jsonc',envFiles:[],persist:true,remoteBindings:false}):null;
const db=live?proxy.env.DB:sqliteD1().db;
const rows=[],bodies=new Map();
let calls=0;
function safeCode(s){
 return typeof s==='string'&&/^[a-zA-Z0-9_.:-]{1,85}$/.test(s)&&!s.includes(key)?s:undefined;
}
const safeReport=()=>JSON.stringify(rows,null,2).replaceAll(key,'[redacted]');
try{
 for(const [i,sample] of cases.entries()){
  for(const model of (i%2?[...models].reverse():models)){
   if(live&&calls)await wait(Math.max(1600,policy.minIntervalMs+100,Math.ceil(61000/Math.max(1,policy.perMinute))));
   const {config}=paidTarget(model,key);
   let status,hit=false,code,usage,returnedModel,finish,network,problem,detail;
   const ctx={db,userId:'local-bailian-comparison',policy:live?policy:{...policy,minIntervalMs:0},
    transport:async(url,init)=>{
     assert.equal(url,'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
     const {model:id,...body}=JSON.parse(init.body);assert.equal(id,model);
     if(bodies.has(i))assert.deepEqual(body,bodies.get(i));else bodies.set(i,body);
     hit=true;
     if(!live)return Response.json({error:{code:'fixture'}},{status:503});
     if(++calls>20)throw Error('limit');
     let reply;
     try{reply=await fetch(url,{...init,redirect:'error'});}
     catch(e){network=safeCode(e.cause?.code??e.name);throw e;}
     status=reply.status;
     const data=await reply.clone().json().catch(()=>null);
     code=safeCode(data?.error?.code??data?.code);
     if(!reply.ok){
      const msg=String(data?.error?.message??data?.message??'');
      detail=safeCode(data?.error?.type);
      problem=/arrear|overdue|欠费/i.test(msg)?'arrears':
       /balance|余额/i.test(msg)?'balance':
       /free[ _-]?tier|免费额度/i.test(msg)?'free-tier':
       /IP access/i.test(msg)?'ip':
       /permission|access denied/i.test(msg)?'permission':
       /quota|额度/i.test(msg)?'quota':undefined;
     }
     returnedModel=safeCode(data?.model);
     finish=safeCode(data?.choices?.[0]?.finish_reason);
     if(data?.usage)usage=Object.fromEntries(['prompt_tokens','completion_tokens','total_tokens']
      .filter(k=>Number.isSafeInteger(data.usage[k])).map(k=>[k,data.usage[k]]));
     return reply;
    }};
   const start=Date.now();
   let validationCode;
   const observe=event=>{validationCode??=event.validationCode;};
   const value=await metered(ctx,sample.feature,{...config,observe,timeoutMs:18000},(c,t)=>sample.work(c,t,AbortSignal.timeout(19000)));
   if(!live)assert.ok(hit,sample.name+' '+model+' 请求未通过一致性检查');
   const valid=live&&value.engine==='model'&&sample.check(value);
   const row={sample:sample.name,model,validationCode,hit,status,code,problem,detail,network,returnedModel,finish,usage,ms:Date.now()-start,engine:value.engine,valid,
    method:value.lookup?.method,text:value.reply??value.points?.map(p=>p.text).join(' '),
    sources:value.sources?.map(s=>s.id),reason:value.reasonFeedback,exercise:value.trainingId,budget:value.budgetCode};
   rows.push(row);
   console.log(sample.name,model,live?[status,value.engine,valid,row.ms]:hit?'payload OK':'RULE ONLY');
   if(live){
    writeFileSync(out,safeReport(),{flag:rows.length===1?'wx':'w'});
    if(value.budgetCode||!hit||!status||[401,402,403,429].includes(status)||status>=500||/arrear|overdue|quota|balance/i.test(code??''))throw Error('实测已停止，请检查凭据、服务状态与用量。');
   }
  }
 }
 assert.equal(bodies.size,cases.length);
 if(live)for(const model of models){
  const own=rows.filter(r=>r.model===model);
  const times=own.filter(r=>r.engine==='model').map(r=>r.ms).sort((a,b)=>a-b);
  const middle=Math.floor(times.length/2);
  const median=times.length?(times[middle]+times[Math.floor((times.length-1)/2)])/2:null;
  console.log(model,'model',times.length,'passed',own.filter(r=>r.valid).length,'of',own.length,'median ms',median);
 }
 console.log('Actual model attempts:',calls);
}finally{await proxy?.dispose()}
