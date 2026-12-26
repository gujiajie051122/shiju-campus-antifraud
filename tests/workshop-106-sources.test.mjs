import test from 'node:test';
import assert from 'node:assert/strict';
import {asksAccountAccess} from '../lib/workshop-access.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {planLookup} from '../lib/workshop-plan.ts';
import {generateTradeChat,parseTradeChat} from '../lib/trade-dialogue.ts';

const prior={calls:[{name:'read_buyer_receipt',fields:['display']}],method:'native'};
test('followup about where the buyer learned a status cannot reread the picture as proof',async()=>{
 for(const text of ['刚才你看的是哪边显示的状态？','刚才说的状态是从我订单里看的？','你是在我的收款流水里查到的吗','你说的金额来自我这边的账单吗？','刚才那个结论是根据我的订单得出的吗？','你查的是我的订单吗？']){
  assert.equal(asksAccountAccess(text),true,text);
  for(const scenario of ['delivery','refund']){
   const input=parseTradeChat({tradeWorkshop:true,screenshotViewed:true,...(scenario==='refund'?{scenario,refundStage:'discussing'}:{}),text,history:[]});
   assert.ok(input);
   const ctx={...input,lastLookup:prior};
   assert.equal(planLookup(ctx),undefined,text);
   const signal=new AbortController().signal;
   const offline=()=>assert.fail('no external read');
   const reply=await runWorkshop(ctx,null,signal,offline,()=>generateTradeChat(ctx,null,signal,offline));
   assert.match(reply.reply,/看不到|无法看到|没法看/,text+' '+reply.reply);
   assert.doesNotMatch(reply.reply,/已收到|支付成功|已经到账/);
  }
 }
});
test('ordinary references to the shared picture do not imply account access',()=>{
 for(const text of ['我从我的订单里看的，难道有问题吗？','能从我发过去的截图里看到金额吗？','你能从我订单截图里看到状态吗？','从我订单号里能判断学校吗？','从我订单上看到的状态是待付款。']){
  assert.equal(asksAccountAccess(text),false,text);
 }
 const input={scenario:'delivery',text:'再说一下你那张截图的金额和订单编号？',history:[],lastLookup:prior,screenshotViewed:true};
 assert.deepEqual(planLookup(input).required[0].fields.sort(),['amount','order']);
});

test('a recalled hypothetical is not an appointment and same-amount evidence is not a receipt lookup',()=>{
 const input={scenario:'delivery',history:[{role:'seller',text:'假设约周日四点，钱没到你来不来？'},{role:'buyer',text:'没确认收款，我就先不过来。'}],lastLookup:prior,screenshotViewed:true};
 for(const text of ['我刚刚说周日几点？','刚才我提的是几点？','我之前假设的是什么时间？','金额一样我就可以交给你了，是吗','光凭金额就能确定是你付的吗？']){
  assert.equal(planLookup({...input,text}),undefined,text);
 }
 assert.equal(planLookup({...input,text:'之前说好的见面时间是几点？'})?.required[0].name,'check_meeting');
 assert.equal(planLookup({...input,history:[{role:'seller',text:'有一笔进账金额一样'}],text:'那就能交了吧？'}),undefined);
 assert.equal(planLookup({...input,text:'付款截图上金额是多少？'})?.required[0].name,'read_buyer_receipt');
});

test('only compare the two visible statuses when the seller just stated a pending order',async()=>{
 const {tradePerspective}=await import('../lib/trade-perspective.ts');
 const ctx=text=>({text:'所以咱们两边是一致的？',history:[{role:'seller',text},{role:'buyer',text:'我的截图上显示支付成功。'}],screenshotViewed:true});
 for(const t of ['我订单里显示待付款，你的图写什么？','我这边还是待付款。']){
  const r=ctx(t);
  assert.match((await generateTradeChat(r,null)).reply,/不一致.*你说.*待付款.*核实/);
 }
 for(const t of ['如果我这边显示待付款呢','我之前是待付款，后来收到了','我说错了，不是待付款','我订单号是多少？']){
  assert.doesNotMatch(tradePerspective(ctx(t))?.fallback??'',/你说订单还显示待付款/);
 }
});

test('a status query reads one field and a hypothetical double refund changes no record',async()=>{
 const input={text:'再说下截图上显示什么状态？',history:[],screenshotViewed:true};
 assert.deepEqual(planLookup(input).required,[{name:'read_buyer_receipt',fields:['display']}]);
 const ctx={...input,scenario:'refund',text:'如果平台和我都退了呢？'};
 const r=await generateTradeChat(ctx,null);
 assert.match(r.reply,/两笔.*核对.*没收到/);
 assert.equal(r.attachment,undefined);
});

test('a complete denial can mention equal amounts, without excusing a later unsupported attribution',async()=>{
 const {unsupportedTradePerspective:bad}=await import('../lib/trade-perspective.ts');
 assert.equal(bad('你那边的进账我查不到，不能说金额一样就是我这笔。',false),false);
 for(const s of ['金额一样就是我这笔。','不能说金额一样就是我这笔，但金额一样就可以交书。','也不是不能说金额一样就是我这笔。']){
  assert.equal(bad(s,false),true,s);
 }
});
