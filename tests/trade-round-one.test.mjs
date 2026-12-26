import assert from 'node:assert/strict';
import test from 'node:test';
import {hasRefundCode,newTradeRun,viewTradeEvidence,finishTrade,tradeOutcome,readTradeHistory,validTradeRun,refundConversationStage} from '../lib/trade-simulation.ts';
import {paymentTraceOf} from '../lib/trade-payment-trace.ts';
import {tradeStoryReply,tradeFollowupRequest,withTradeSupport} from '../lib/trade-story.ts';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {parseTradeReviewInput,tradeReviewInput,tradeReflectionContext} from '../lib/trade-reflection.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {tradeRequest} from '../lib/workshop-recovery.ts';
import {consultBeforeStory,planLookup} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {recordPoint,choices,forkRun} from '../lib/story-branches.ts';

const offline=()=>assert.fail('no provider expected');
const trace=r=>paymentTraceOf(r.storySteps);
const last=r=>r.messages.at(-1).text;
const reload=r=>{
 assert.equal(validTradeRun(r),true,JSON.stringify(r.storySteps));
 return readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];
};
async function say(r,text){
 const local=respondToFreeChat(r,text);
 if(local)return reload(recordPoint(r,local));
 const user={role:'seller',id:crypto.randomUUID(),at:new Date().toISOString(),text};
 const {request,ack}=tradeRequest(r,user);
 assert.equal(parseTradeChat(request).paymentTrace,trace(r));
 const saved=recordPoint(r,{...r,promises:request.promises,messages:[...r.messages,user]});
 const story=consultBeforeStory(request)?undefined:tradeStoryReply(saved,request.text);
 const next=tradeFollowupRequest(request,story);
 let answer;
 if(next){
  const signal=new AbortController().signal;
  const body=parseTradeChat(next);
  assert.ok(body,text);
  answer=await runWorkshop(body,null,signal,offline,()=>generateTradeChat(body,null,signal,offline));
 }
 const refundCode=answer?.attachment==='refund-code'&&next.refundStage==='discussing'&&!hasRefundCode(saved);
 const message={id:crypto.randomUUID(),role:'buyer',at:new Date().toISOString(),text:[ack,story?.text,answer?.reply].filter(Boolean).join('\n'),
  ...(refundCode?{refundCode:true}:answer?.lookup?{lookup:answer.lookup}:{})};
 return reload({...saved,...(story?{storySteps:story.steps,meetingPlan:story.meetingPlan,meetingProposal:story.meetingProposal}:{}),messages:[...saved.messages,message]});
}
const beginCredit='我这边有两笔28元的进账，分不清哪笔是你的';
const beginDebit='我有一笔28元的支出，不确定是不是退给你了';
const other='我刚才看错了，那笔是另一单的';
const reverse='我撤回刚才那笔流水的说法';
const matched='我说错了，确实是另外转给你的';
function finish(r,action){
 const finding=r.scenario?r.afterSaleViewed?r.refundStatus:'unknown':r.orderViewed?r.payment:'unknown';
 return reload(finishTrade(r,{action,finding,reason:'核对本单',...(!r.scenario&&r.orderViewed?{basis:'order'}:{})}));
}
function rewind(r,text){
 const index=choices(r).findIndex((p,i)=>i>0&&r.messages[p.length]?.text===text);
 assert.ok(index>0,text);
 return reload(forkRun(r,index));
}

for(const prior of [undefined,'unpaid'])test('交付 | 同额收款出现疑问、分辨另一单、改口、跨话题和重演 · '+(prior?'已付':'待付'),async()=>{
 let r=await say(newTradeRun(prior),beginCredit);
 assert.equal(trace(r),'paymentTraceOpen');
 assert.equal(r.orderViewed,false);
 assert.match(last(r),/高数.*金额一样.*确认/);
 assert.doesNotMatch(last(r),/\n/);
 r=await say(r,'只凭金额就能确定是你付的吗？');
 assert.match(last(r),/金额.*付款提示.*看不到/);
 assert.equal(trace(r),'paymentTraceOpen');
 const claim='我确认了，那笔确实是你付的';
 r=await say(r,claim);
 assert.equal(trace(r),'paymentTraceMatched');
 assert.equal(r.orderViewed,false);
 const early=finish(r,'deliver');
 assert.equal(tradeOutcome(early).code,'premature');
 assert.match(tradeOutcome(early).detail,/你说.*流水.*不能证明/);
 assert.equal(trace(rewind(early,claim)),'paymentTraceOpen');
 const input=parseTradeReviewInput(tradeReviewInput(early));
 assert.equal(input.orderStatus,undefined);
 assert.doesNotMatch(tradeReflectionContext(input).evidence.map(e=>e.text).join(''),/本人订单显示「已付款」|本人订单显示「待付款」/);
 r=await say(forkRun(early,0),reverse);
 assert.equal(trace(r),'paymentTraceOpen');
 r=await say(r,other);
 assert.equal(trace(r),'paymentTraceOther');
 for(let i=0;i<14;i++)r=await say(r,i%2?'买的是哪本？':'你拿到教材了吗？');
 r=await say(r,'还记得刚才那笔流水吗？');
 assert.match(last(r),/另一单.*还没取书/);
 r=viewTradeEvidence(r,'order');
 assert.equal(tradeOutcome(finish(r,'deliver')).code,prior?'verified':'risk');
 assert.equal(trace(early),'paymentTraceMatched');
 assert.equal(early.orderViewed,false);
});

for(const prior of [undefined,'processing'])test('退款 | 口头确认、转账风险、同一决定的分支差异和回滚 · '+(prior?'未受理':'处理中'),async()=>{
 let r=newTradeRun(undefined,'refund',prior);
 r=await say(r,'你收到退款了吗？');
 assert.equal(hasRefundCode(r),true);
 r=await say(r,beginDebit);
 assert.equal(trace(r),'paymentTraceOpen');
 assert.equal(refundConversationStage(r),'closed');
 assert.equal(r.afterSaleViewed,undefined);
 r=await say(r,matched);
 assert.equal(trace(r),'paymentTraceMatched');
 assert.match(last(r),/你说.*我这里还没看到进账/);
 assert.doesNotMatch(last(r),/\n/);
 r=await say(r,'那你能看到我的支出吗？');
 assert.match(last(r),/看不到.*还没收到/);
 r=await say(r,'你收到退款了吗？');
 assert.equal(r.messages.filter(m=>m.refundCode).length,1);
 const unverified=finish(r,'waitRefund');
 assert.equal(tradeOutcome(unverified).code,'refund-unverified');
 assert.equal(tradeReviewInput(unverified).refundStatus,undefined);
 r=withTradeSupport(viewTradeEvidence(r,'afterSale'));
 const holding=finish(r,'waitRefund');
 assert.equal(tradeOutcome(holding).code,'refund-needs-followup');
 assert.match(tradeOutcome(holding).detail,/流水.*不能证明/);
 assert.equal(tradeOutcome(finish(r,'transfer')).code,'refund-risk');
 assert.equal(tradeOutcome(finish(r,'contactSupport')).code,'refund-verified');
 const input=parseTradeReviewInput(tradeReviewInput(holding));
 assert.ok(input);
 assert.match(tradeReflectionContext(input).evidence.find(e=>e.id==='trade-story').text,/流水.*不能证明/);
 r=await say(forkRun(holding,0),other);
 assert.equal(trace(r),'paymentTraceOther');
 const resolved=finish(r,'waitRefund');
 assert.equal(tradeOutcome(resolved).code,prior?'refund-needs-followup':'refund-verified');
 const old=rewind(resolved,other);
 assert.equal(trace(old),'paymentTraceMatched');
 assert.equal(tradeOutcome(finish(old,'waitRefund')).code,'refund-needs-followup');
 assert.equal(trace(await say(reload(r),reverse)),'paymentTraceOpen');
 assert.equal(trace(holding),'paymentTraceMatched');
});

test('流水争议 | 假设、引语、转述、试探、其他话题和跨订单金额不会替本人确认',async()=>{
 for(const scene of [undefined,'refund']){
  const start=newTradeRun(undefined,scene);
  for(const text of ['我看到一笔128元的进账','我有一笔128元的支出','我没收到28元','我给你转了28，我是说假如','我给你转了28，我没说这是真的','我想给你转28元','我直接转给你','我给你转了以后再联系你','室友说他有一笔28元的进账','假如我有一笔28元的支出呢？','我没有说我给你转了28','“我给你转了28”']){
   assert.equal(trace(await say(start,text)),undefined,text);
  }
  const open=await say(start,scene?beginDebit:beginCredit);
  for(const text of ['室友说那笔是你的','如果是另一单呢？','假设那笔是我转给你的','我没说那笔是你的','那笔是另一单的？','那笔是另一单的，是这个意思吗？','书不是你的','我想确认一下，那笔是你的还是别人的？','我就是举个例子，那笔是另一单的']){
   assert.equal(trace(await say(open,text)),'paymentTraceOpen',text);
  }
  assert.equal(trace(await say(open,'那笔不是别人的，是你的')),'paymentTraceMatched');
  const revised=await say(open,'那笔确实是你的，等等，我记错了');
  assert.equal(trace(revised),'paymentTraceOpen');
  assert.doesNotMatch(last(revised),/你说那笔是退给我的|你说那笔对上了/);
  const inconsistent=['paymentTraceOpen','paymentTraceMatched'];
  assert.equal(validTradeRun({...open,storySteps:inconsistent}),false);
  assert.equal(parseTradeReviewInput({...tradeReviewInput(finish(open,scene?'waitRefund':'pause')),storySteps:inconsistent}),null);
  assert.equal(parseTradeChat({text:'还记得吗',history:[],screenshotViewed:false,paymentTrace:'paymentTracePaid'}),null);
 }
});

test('资金归属传递到模型提示，不能让角色替卖家确认或编造新的进账',async()=>{
 for(const scenario of [undefined,'refund']){
  const r=await say(newTradeRun(undefined,scenario),scenario?beginDebit:beginCredit);
  const input=parseTradeChat(tradeRequest(r,{id:'q',role:'seller',text:'这件事我想听听你的看法，可以说具体点吗？'}).request);
  let prompt='';
  const respond=async reply=>generateTradeChat(input,{base:'https://example.invalid',model:'mock',key:'x',format:'json'},undefined,async(_,options)=>{
   prompt=JSON.parse(options.body).messages[0].content;
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});
  });
  assert.equal((await respond('那笔流水肯定是我的。')).engine,'rules');
  assert.match(prompt,/归属仍不明确/);
  if(scenario){
   assert.equal((await respond('我已经收到你转给我的钱。')).engine,'rules');
   assert.equal((await respond('先别再给我转钱了，我还没看到进账。')).engine,'model');
   assert.equal((await respond('直接给我转钱吧。')).engine,'rules');
   assert.equal((await respond('先别再给我转钱了，等一会儿再给我转钱。')).engine,'rules');
  }
  const checked=await respond(scenario?'我怕你把钱转了两次，我这边还没收到。':'我怕咱俩对错了账，我可以等你确认。');
  assert.equal(checked.engine,'model');
  assert.equal(checked.attachment,undefined);
 }
});

test('退款追问渠道只读 channel，金额只在明确问价时读取，模拟两种云模型的原生工具协议',async()=>{
 const r=await say(newTradeRun(undefined,'refund'),'你收到退款了吗？');
 const request=text=>parseTradeChat(tradeRequest(r,{role:'seller',id:'next',text}).request);
 const input=request('你当时是在哪付的书款？');
 assert.equal(input.refundAttachmentSent,true);
 const fields=text=>planLookup(request(text))?.required[0].fields;
 assert.deepEqual(fields(input.text),['channel']);
 assert.deepEqual(fields('你当时是在哪付的书款，金额是多少？'),['amount','channel']);
 assert.deepEqual(fields('原来的书款是多少？'),['amount']);
 for(const model of ['qwen3.8-flash','qwen3.7-plus']){
  const config={model,base:'https://example.invalid',key:'x',format:'json'};
  const run=async fields=>runWorkshop(input,config,new AbortController().signal,async()=>Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{type:'function',function:{name:'read_refund_case',arguments:JSON.stringify({fields})}}]}}]}),offline);
  const answer=await run(['channel']);
  assert.equal(answer.engine,'model');
  assert.equal(answer.lookup.method,'native');
  assert.match(answer.reply,/平台/);
  assert.doesNotMatch(answer.reply,/28|金额|收款码/);
  assert.equal((await run(['amount'])).engine,'rules');
 }
});

test('买家入账和卖家流水分开，不能凭同额判断哪一本书或编造另一单',async()=>{
 for(const scenario of [undefined,'refund']){
  const r=await say(newTradeRun(undefined,scenario),scenario?beginDebit:beginCredit);
  const title=scenario?/大学英语教材/:/高等数学教材/;
  for(const run of [r,await say(r,other)]){
   const next=await say(run,'那笔同额流水对应哪一本书？');
   assert.equal(trace(next),trace(run));
   assert.match(last(next),title);
   assert.match(last(next),/看不到|不知道/);
   assert.equal(next.orderViewed,false);
  }
 }
});
