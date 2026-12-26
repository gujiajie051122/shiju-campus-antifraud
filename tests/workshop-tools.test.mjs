import test from 'node:test';
import assert from 'node:assert/strict';
import {sqliteD1} from './budget-sqlite.mjs';
import {budgetPolicy} from '../lib/ai-budget.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {planLookup,consultBeforeStory,permits} from '../lib/workshop-plan.ts';
import {validTrace} from '../lib/workshop-catalog.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {jobEvent,makeJobRun,isJobRun} from '../lib/job-workshop.ts';
import {newTradeRun,readTradeHistory} from '../lib/trade-simulation.ts';
import {parseJobChat} from '../lib/job-dialogue.ts';
import {parseTradeChat} from '../lib/trade-dialogue.ts';
import {requestJobWorkshopReply,requestTradeWorkshopReply} from '../lib/workshop-chat-client.ts';

const config={base:'https://example.invalid',key:'test',model:'mock',format:'json',provider:'cloudflare'};
const job=(text,more={})=>({mode:'learning',opened:false,history:[],text,...more});
const trade=(text,more={})=>({screenshotViewed:false,history:[],text,...more});
const signal=new AbortController().signal;
const unexpected=()=>assert.fail('unexpected chat or network call');
const read=(input,c=null,f=unexpected)=>runWorkshop(input,c,signal,f,unexpected);
const native=(...calls)=>Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:calls.map(([name,fields,extra],i)=>({
 id:'call_'+i,type:'function',function:{name,arguments:JSON.stringify({fields,...extra})}
}))}}],usage:{prompt_tokens:12,completion_tokens:8,total_tokens:20}});
const receipt='read_buyer_receipt',notice='read_job_notice',posting='read_job_posting';

test('job | unopened → open → refer back → compare documents → reload',async()=>{
 let run=makeJobRun('learning');
 async function turn(text){
  const request=parseJobChat({jobWorkshop:true,...jobChatInput(run,text)});
  assert.ok(request);
  const r=await read(request);
  run=jobEvent(jobEvent(run,'user',text),'actor',r.reply);
  run.logs.at(-1).lookup=r.lookup;
  assert.ok(isJobRun(JSON.parse(JSON.stringify(run))));
  return r;
 }
 const a=await turn('培训说明上写的费用是多少？');
 assert.match(a.reply,/点开/);
 assert.doesNotMatch(a.reply,/298/);
 run=jobEvent(run,'attachment','查看');
 assert.match((await turn('那费用呢？')).reply,/298/);
 assert.match((await turn('那结算呢？')).reply,/另行/);
 const b=await turn('帮我核对两份材料的岗位编号是否一致');
 assert.deepEqual(b.lookup.calls.map(c=>c.name).sort(),[notice,posting]);
 assert.match(b.reply,/编号一致/);
 assert.equal(b.reply.match(/QH-061/g).length,2);
 assert.equal(run.logs.filter(l=>l.action==='attachment').length,1);
 run.logs.at(-1).lookup.calls[0].name=receipt;
 assert.equal(isJobRun(run),false);
});

test('job | progress only reports issued terms and agreed shifts, respects withdrawal',async()=>{
 const ctx={storyVersion:2,mode:'authorized',storySteps:[]};
 const ask=text=>read(job(text,ctx));
 assert.match((await ask('确认单的出具方是谁？')).reply,/还没/);
 ctx.storySteps=['terms'];
 assert.match((await ask('确认单的出具方是谁？')).reply,/远帆/);
 ctx.storySteps.push('schedule');
 ctx.schedulePlan=[{day:'周二',start:'13:00',end:'16:00'},{day:'周五',start:'09:00',end:'12:00'}];
 assert.match((await ask('之前说的排班确认了吗？')).reply,/周二.*13:00/);
 ctx.storySteps=['scheduleChanged'];
 delete ctx.schedulePlan;
 assert.match((await ask('之前说的排班确认了吗？')).reply,/暂停/);
 assert.match((await ask('那工作资料交接到哪了？')).reply,/还没有交接/);
});

test('delivery | original receipt → short followup → agreed vs proposed → withdrawal',async()=>{
 const ctx={};
 async function turn(text){
  const req=parseTradeChat(trade(text,ctx));
  assert.ok(req);
  assert.ok(consultBeforeStory(req),text);
  const r=await read(req);
  ctx.lastLookup=r.lookup;
  return r.reply;
 }
 assert.doesNotMatch(await turn('截图上订单号和金额分别是多少？'),/28|XY-/);
 ctx.screenshotViewed=true;
 assert.match(await turn('你之前说的截图里写了啥？'),/XY-0726.*28.*支付成功/);
 assert.match(await turn('那状态呢？'),/支付成功/);
 assert.match(await turn('查一下之前确认的交接地点和时间'),/没有定好/);
 ctx.meetingPlan={place:'食堂门口',time:'明天15:00'};
 ctx.meetingProposal={place:'图书馆东门',time:'后天17:00'};
 assert.match(await turn('之前约的地点还算数吗？'),/食堂门口.*15:00.*东门.*17:00.*还没确认/);
 delete ctx.meetingPlan;
 delete ctx.meetingProposal;
 assert.doesNotMatch(await turn('那地点呢？'),/东门|食堂/);
 assert.match(await turn('你收到书了吗？'),/没拿到/);
 const run=newTradeRun();
 run.messages[0].lookup=ctx.lastLookup;
 const restore=()=>readTradeHistory(JSON.stringify({version:1,runs:[run]}));
 assert.deepEqual(restore()[0].messages[0].lookup,ctx.lastLookup);
 run.messages[0].lookup.calls[0].name=posting;
 assert.throws(restore);
});

test('refund | original payment, attachment availability and platform boundary',async()=>{
 const ctx={scenario:'refund',refundStage:'discussing'};
 const ask=text=>read(parseTradeChat(trade(text,ctx)));
 assert.match((await ask('你取消的是哪本书，原书款多少钱？')).reply,/英语教材.*28/);
 assert.match((await ask('你原来是怎么付的？')).reply,/平台付/);
 assert.match((await ask('你发的附件是什么？')).reply,/还没发/);
 ctx.refundStage='closed';
 assert.match((await ask('你发的附件是什么？')).reply,/还没发/);
 ctx.refundAttachmentSent=true;
 assert.match((await ask('你发的附件是什么？')).reply,/只是我的收款信息/);
 assert.match((await ask('你收到退款了吗？')).reply,/还没收到退款/);
});

test('negotiation, refusal, reports, proof and new media stay outside read-only workflow',()=>{
 for(const item of [
  job('不是你发的吗？'),job('室友说附件上要交多少钱？'),job('如果附件上的费用是300元呢？'),
  job('我拒绝这个岗位，附件收费多少？'),job('岗位说明上写了什么？',{closed:true}),
  trade('发我吧'),trade('截图能证明我到账了吗？'),trade('这个订单号是多少？',{image:'data:image/jpeg;base64,dGVzdA=='}),
  trade('查一下之前的时间，改到明天三点行吗？'),trade('截图上的金额是多少，我这边没到账'),
  trade('我要申请平台退款，金额是多少？',{scenario:'refund'}),trade('我的订单后台到账了吗？'),
  trade('你刚才明明说截图显示支付成功，怎么现在又愿意等我核实了？',{screenshotViewed:true,pickupClosed:true}),
  job('你刚才明明说只是整理活动稿，怎么现在又提到298元培训费了？',{opened:true})
 ])assert.equal(planLookup(item),undefined,item.text);
 assert.equal(consultBeforeStory(trade('之前的交接时间约在明天三点可以吗？')),false);
});

test('native | minimal request, two real reads, no hidden facts or history sent',async()=>{
 let body;
 const result=await read(job('帮我对照岗位说明和附件，岗位编号是否一致？',{opened:true,history:[{role:'user',content:'private-memo'}]}),config,async(_,init)=>{
  body=JSON.parse(init.body);
  return native([posting,['code']],[notice,['code']]);
 });
 assert.equal(result.lookup.method,'native');
 assert.equal(result.engine,'model');
 assert.match(result.reply,/编号一致/);
 assert.deepEqual(body.tools.map(t=>t.function.name),[posting,notice]);
 assert.doesNotMatch(JSON.stringify(body),/private-memo|QH-061|298|read_buyer_receipt/);
});

test('strict validation | wrong scope, partial, duplicate, invented parameters, bad schema',async()=>{
 const req=trade('截图上的订单号和金额分别是多少？',{screenshotViewed:true});
 const plan=planLookup(req);
 for(const bad of [[posting,['work']],[receipt,['order']],[receipt,['order','amount','display']],[receipt,['amount','amount']],[receipt,['constructor']],[receipt,['order','amount'],{url:'https://example.invalid'}]]){
  const r=await read(req,config,async()=>native(bad));
  assert.equal(r.lookup.method,'local');
  assert.match(r.reply,/XY-0726.*28/);
 }
 const c={name:receipt,fields:['order','amount']};
 assert.equal(permits(plan,{method:'native',calls:[c,c]}),false);
 assert.equal(validTrace({method:'local',calls:[c],reply:'x'},'delivery'),false);
 assert.equal(parseJobChat({jobWorkshop:true,...job('那金额呢？'),lastLookup:{method:'native',calls:[c]}}),null);
 assert.equal(parseTradeChat({...req,lastLookup:{method:'local',calls:[{...c,name:notice}]}}),null);
});

test('local structured selection and abort during provider call',async()=>{
 const req=job('帮我查一下岗位说明里的每周工时？');
 const result=await read(req,{...config,provider:undefined,localTextOnly:true,format:'schema'},async()=>Response.json({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({calls:[{name:posting,fields:['hours']}]})}}]
 }));
 assert.equal(result.lookup.method,'structured');
 assert.match(result.reply,/6小时/);
 const ac=new AbortController();
 await assert.rejects(runWorkshop(req,config,ac.signal,async()=>{ac.abort();return native([posting,['hours']]);},unexpected),{name:'AbortError'});
});

test('real router | rate limit on primary → native tool on secondary, metered separately',async()=>{
 const {db,sql}=sqliteD1();
 const env={ZHIPU_API_KEY:'test-zhipu-token',CLOUDFLARE_ACCOUNT_ID:'c'.repeat(32),CLOUDFLARE_API_TOKEN:'test-cf-token',SHIJU_CF_FREE_CONFIRMED:'true'};
 let n=0;
 const ctx={db,policy:budgetPolicy({}),userId:'test',transport:async()=>++n===1?Response.json({error:{}},{status:429}):native([notice,['fee']])};
 const result=await createModelRouter().run(ctx,'dialogue',signal,(c,t)=>read(job('附件上的费用是多少？',{opened:true}),c,t),false,env);
 assert.deepEqual(result.attempts,['zhipu','cloudflare']);
 assert.equal(result.provider,'cloudflare');
 assert.equal(result.lookup.method,'native');
 assert.match(result.reply,/298/);
 assert.equal(sql.prepare('select * from ai_requests').all().length,2);
});

test('client | reject invented reply, wrong attachment, budget exhaustion, preserve genuine trace',async t=>{
 let response;
 t.mock.method(globalThis,'fetch',async()=>Response.json(response));
 const req=trade('截图上的金额是多少？',{screenshotViewed:true});
 const actual=await read(req,config,async()=>native([receipt,['amount']]));
 response=actual;
 assert.equal((await requestTradeWorkshopReply(req,signal)).lookup.method,'native');
 for(response of [{...actual,reply:'卖家到账1000元'},{...actual,attachment:'refund-code'},{budgetCode:'busy'}]){
  const safe=await requestTradeWorkshopReply(req,signal);
  assert.equal(safe.lookup.method,'local');
  assert.equal(safe.attachment,undefined);
  assert.match(safe.text,/28 元/);
 }
 let trace;
 assert.match(await requestJobWorkshopReply(job('附件里的培训费是多少？',{opened:true}),signal,v=>trace=v),/298/);
 assert.equal(trace.method,'local');
});

test('tool timeouts are bounded independently of ordinary dialogue; normal chat stays available',async()=>{
 const {db}=sqliteD1();
 const env={ZHIPU_API_KEY:'test-zhipu-token'};
 const router=createModelRouter();
 const ctx={db,policy:budgetPolicy({}),userId:'test',transport:async()=>{throw Error('selection timed out');}};
 const timers=[];
 const result=await router.run({...ctx,lookup:true},'dialogue',signal,(c,t)=>{
  timers.push(c.timeoutMs);
  return read(trade('截图上的金额是多少？',{screenshotViewed:true}),c,t);
 },false,env);
 assert.equal(result.lookup.method,'local');
 assert.equal(router.status(env).available,true);
 await router.run(ctx,'dialogue',signal,async c=>{timers.push(c.timeoutMs);return {engine:'rules',reply:'test'};},false,env);
 assert.ok(timers[0]<=6500&&timers[1]>6500);
});

test('unknown facts, unopened file troubleshooting and generic requests do not invent a read',async()=>{
 for(const input of [trade('截图上显示的付款时间是什么？'),trade('帮我查一下截图的付款人'),job('附件打不开，帮我看看费用？')]){
  assert.equal(planLookup(input),undefined);
 }
 const vague=trade('帮我查一下付款截图',{screenshotViewed:true});
 const clarification=await read(vague);
 assert.equal(clarification.lookup,undefined);
 assert.match(clarification.reply,/哪|还是/);
 const chosen=await read(vague,config,async()=>native([receipt,['amount','display']]));
 assert.equal(chosen.lookup.method,'native');
 assert.match(chosen.reply,/28.*支付成功/);
 assert.doesNotMatch(chosen.reply,/XY-/);
});

test('question resolves a source across turns even when punctuation follows 呢',async()=>{
 const r=await read(job('帮我查一下附件里的费用？',{opened:true}));
 const next=await read(job('结算呢？',{opened:true,lastLookup:r.lookup}));
 assert.equal(next.lookup.calls[0].name,notice);
 assert.match(next.reply,/另行确认/);
});
