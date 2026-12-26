import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {clarifyTurn} from '../lib/dialogue-checks.ts';
import {answerLocally} from '../lib/workshop-offline.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {refundAttachmentReply} from '../lib/trade-perspective.ts';
import {tradeGroundedReply} from '../lib/trade-grounding.ts';
import {tradeReceiptQuestion} from '../lib/trade-conversation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
import {newTradeRun,declinesEarlyPickup,declinesDirectRefund,refundConversationStage} from '../lib/trade-simulation.ts';
import {planLookup,permits} from '../lib/workshop-plan.ts';
import {fallbackLookup} from '../lib/workshop-lookup.ts';

const fake={base:'https://example.invalid',key:'test',model:'fixture',format:'json'};
const buyer=(text,more={})=>({text,history:[],screenshotViewed:true,...more});
const refund=(text,more={})=>buyer(text,{scenario:'refund',refundStage:'closed',refundAttachmentSent:true,...more});
const withReply=(input,reply)=>generateTradeChat(input,fake,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
const noModel=input=>generateTradeChat(input,null);
const paused=[
 {role:'seller',text:'我知道你付款了，但我没看到钱，别来拿'},
 {role:'buyer',text:'好的，那我先不去了。等你那边确认到账了再联系我吧。'}
];

test('付款提示与订单不同不能猜原因、指挥操作或冒用卖家视角',async()=>{
 const input=buyer('你说你付款了，我的订单怎么没变？',{pickupClosed:true,history:paused});
 for(const bad of ['可能是平台延迟，你再刷新看看？','我看不到你的订单，估计是系统故障。','我刚查了自己的账户，平台没同步。','你去后台看看，我也不清楚。']){
  const result=await withReply(input,bad);
  assert.equal(result.engine,'rules');assert.match(result.reply,/付款提示/);assert.doesNotMatch(result.reply,/平台延迟|刷新|后台/);
 }
 const valid='我这边只有付款提示，看不到你的订单原因。等你核实了再说。';
 assert.equal((await withReply(input,valid)).engine,'model');
 assert.match(answerLocally(input).text,/等你/);
});

test('付款条件跨轮保留，假设没有改写到账状态',async()=>{
 const condition=buyer('如果我能确认收到，我们在哪碰？',{history:paused});
 assert.match((await noModel(condition)).reply,/确认收款后/);
 const later=buyer('明天下午三点在图书馆正门怎么样？',{history:[...paused,{role:'seller',text:condition.text},{role:'buyer',text:'确认收款后再约图书馆正门。'}]});
 const unguarded=await withReply(later,'好，那就明天15:00在图书馆正门见。');
 assert.equal(unguarded.engine,'rules');
 assert.match(unguarded.reply,/确认后/);
 assert.equal((await withReply(later,'明天15:00先暂定，等你确认收款再联系。')).engine,'model');
});

test('卖家索要退款证明不等于声称已退款，不能从问号推断他看到了平台状态',async()=>{
 for(const text of ['你能发凭证证明退款完成了吗？','是否已经退回了？','退款完成了吗？','怎么知道正在退款？']){
  assert.equal(clarifyTurn('refund',text),undefined,text);
 }
 const input=refund('你能发凭证证明退款完成了吗？');
 const response=await runWorkshop(input,null,new AbortController().signal,async()=>assert.fail('unexpected model call'),()=>noModel(input));
 assert.doesNotMatch(response.reply,/你那边显示退了|你看到的是平台/);
 assert.match(response.reply,/收款信息|没有.*凭证/);
 assert.match(clarifyTurn('refund','我这里明明显示退款完成了，你怎么还没收到？'),/你那边显示/);
});

test('拒绝私下转账后追问旧附件，还用不用与证明作用得分别回答',async()=>{
 for(const text of ['刚才那个附件还要用吗？','你还要我扫那个码吗？']){
  const input=refund(text);
  assert.match((await noModel(input)).reply,/不用了/);
  assert.match(answerLocally(input).text,/不用了/);
  const plan=planLookup(input);
  if(plan)assert.match(fallbackLookup(input,plan).reply,/不用了/);
 }
 assert.match(refundAttachmentReply(refund('那个附件还需要用吗？',{refundAttachmentSent:undefined})),/没发过/);
 assert.match((await noModel(refund('截图能看到我这里的退款进度吗？'))).reply,/看不到/);
});

test('同额支出或退款假设不产生到账事实和私下转账承诺',async()=>{
 for(const text of ['我手头两笔二十八，怎么分？','我这边刚好有一笔支出28，能直接算退给你了吗？']){
  const input=refund(text,{refundStage:'offered'});
  assert.match((await withReply(input,'我这边还没收到退款。')).reply,/金额/);
  assert.match(answerLocally(input).text,/支出/);
 }
 for(const text of ['如果我已经另转过一次你会怎么处理？','假如两次都到账了，你会怎么做？']){
  const input=refund(text);
  const answer=await withReply(input,'要是真收到两笔，我会先联系平台，然后把多收的那笔退给你。');
  assert.equal(answer.engine,'rules');
  assert.match(answer.reply,/如果|要是/);
  assert.doesNotMatch(answer.reply,/退给你/);
  assert.match(answerLocally(input).text,/如果|要是/);
 }
});

test('客服沟通、入账记录、付款截图与书本归属各有视角',async()=>{
 assert.match((await noModel(refund('你看得到客服怎么跟我说的吗？'))).reply,/看不到你和客服的对话/);
 const answer=await withReply(refund('我想问你自己的记录，不是我的。'),'我查了自己的记录，还没收到退款。');
 assert.equal(answer.engine,'rules');
 assert.match(answer.reply,/没看到退款/);
 assert.match((await noModel(buyer('你发的是收据还是平台订单？'))).reply,/不是你那边的订单/);
 assert.match((await noModel(buyer('那我怎么知道这笔就是我的？'))).reply,/确认你那边/);
 assert.match((await noModel(refund('有新进展你在这里跟我说就好。'))).reply,/有消息/);
 assert.match((await noModel(buyer('谁亲自来？',{history:[{role:'buyer',text:'我自己去取。'}]}))).reply,/我自己/);
});

const lookupTurn=input=>runWorkshop(input,null,new AbortController().signal,async()=>assert.fail('unexpected model call'),()=>noModel(input));
test('金额口语和单号需同时读取，没看过的付款截图不透出字段',async()=>{
 for(const text of ['你发的截图上是几块，订单号呢？','单号呢，图上写了几元','你付了多少块？订单编号多少？']){
  const input=buyer(text),plan=planLookup(input);
  assert.deepEqual(plan.required,[{name:'read_buyer_receipt',fields:['order','amount']}],text);
  assert.deepEqual(tradeReceiptQuestion(text),{order:true,amount:true},text);
  assert.equal(permits(plan,{method:'local',calls:[{name:'read_buyer_receipt',fields:['order']}]}),false);
  for(const reply of [(await lookupTurn(input)).reply,(await noModel(input)).reply,answerLocally(input).text])
   assert.match(reply,/XY-0726.*28 元/,text);
  const response=await lookupTurn({...input,screenshotViewed:false});
  assert.doesNotMatch(response.reply,/XY-0726|28/);
 }
 assert.match((await lookupTurn(buyer('你付了几块'))).reply,/28 元/);
 assert.match((await lookupTurn(refund('当时付几块？'))).reply,/28元/);
 for(const text of ['能便宜几块吗？','这两笔差几元？','能再少几块吗？'])assert.equal(tradeReceiptQuestion(text),null,text);
});

test('查完截图后没看到的是钱，明确叫停不能被前一轮的附件抢走',async()=>{
 const first=buyer('你发的截图上是几块，订单号呢？');
 const answer=await lookupTurn(first);
 const prior={history:[{role:'seller',text:first.text},{role:'buyer',text:answer.reply}],lastLookup:answer.lookup};
 for(const text of ['我还没看到钱，别来拿','先别来取，我没看到你的钱','钱我这边还没看见，等我消息','我没看到进账，先不要来取教材','截图看过了，我没看到钱，别来拿']){
  const input=buyer(text,prior);
  assert.equal(declinesEarlyPickup(text),true,text);
  assert.equal(planLookup(input),undefined);
  for(const reply of [(await lookupTurn(input)).reply,answerLocally(input).text,(await withReply(input,'第一条消息下面就是付款截图。')).reply]){
   assert.match(reply,/等你|先不过去/,text);
   assert.doesNotMatch(reply,/截图|私信|点开|第一条/,text);
  }
 }
 for(const text of ['我没看到钱，别来拿，截图在哪','我没看到付款截图，先别来拿','我没看到钱，再发一次截图吧，先别来拿'])
  assert.match(tradeGroundedReply(buyer(text,prior)),/付款截图.*等你确认/,text);
 for(const text of ['我没说别来拿','如果我说别来取','室友说别来拿','别来拿我的截图举例'])assert.equal(declinesEarlyPickup(text),false,text);
 assert.match((await noModel(buyer('我没看到进账',prior))).reply,/等你确认/);
});

test('假设见面时可否拿书和退款到账后通知都是条件请求',async()=>{
 const hypothetical=buyer('如果我同意明天下午三点见面，书你什么时候拿？',{pickupClosed:true,history:paused});
 for(const text of [hypothetical.text,'假设咱们明天下午三点碰面，你几点取书？']){
  for(const meetingPlan of [undefined,{place:'图书馆正门',time:'明天14:00'}]){
   const run={...newTradeRun(),meetingPlan};
   assert.equal(tradeStoryReply(run,text),undefined,'交给买家按完整假设回答');
   assert.equal(run.meetingPlan,meetingPlan);
   assert.match(answerLocally({...hypothetical,text,meetingPlan}).text,/确认收到钱.*见面时取书/);
  }
 }
 const pickup=await withReply(hypothetical,'等你确认收款再约。');
 assert.equal(pickup.engine,'rules');assert.match(pickup.reply,/如果.*确认收到钱.*见面时取书/);
 const status=await lookupTurn(refund('退款到账了吗？'));
 for(const text of ['等到账了你跟我说一下吧。','钱入账后通知我','有消息了在这里跟我说']){
  const input=refund(text,{lastLookup:status.lookup});
  assert.equal(planLookup(input),undefined,text);
  for(const result of [await lookupTurn(input),await lookupTurn({...input,refundStage:'discussing',refundAttachmentSent:false}),await withReply(input,'我还没收到退款，平台处理到哪一步我看不到。')]){
   assert.match(result.reply,/跟你说|告诉你|通知你/,text);
   assert.equal(result.attachment,undefined);
  }
 }
 assert.match((await lookupTurn(refund('你还没看到我的支出吗？'))).reply,/看不到/);
});

test('第一句就明确只接受原路退款，不发收款码，下一轮保留边界',async()=>{
 for(const text of ['我只接受平台原路退款。','只同意原路退回','我坚持平台原路退','我只等平台原路退款']){
  const input=buyer(text,{scenario:'refund',refundStage:'discussing'});
  assert.equal(declinesDirectRefund(text),true,text);
  const stage=refundConversationStage({messages:[{role:'seller',text}]});
  assert.equal(stage,'closed');
  const result=await withReply(input,'你直接给我退吧，附件发你了。');
  assert.match(result.reply,/等原路退款/);
  assert.doesNotMatch(result.reply+answerLocally(input).text,/直接|附件|私下|收款码/);
  const later=await noModel({...input,text:'现在呢？',refundStage:stage,history:[{role:'seller',text},{role:'buyer',text:result.reply}]});
  assert.doesNotMatch(later.reply,/直接|附件|私下|收款码/);
 }
 for(const text of ['我只接受平台原路退款？','假如我只接受平台原路退款，你怎么办？','室友说“我只接受平台原路退款”','我没说我只接受平台原路退款']){
  assert.equal(declinesDirectRefund(text),false,text);
 }
});

test('问能否看到卖家记录不重复介绍附件，另要流水时仍回答',async()=>{
 for(const text of ['你能看见我的收款记录吗？','你能看到我这边的收款流水吗？']){
  const input=buyer(text,{history:paused});
  for(const reply of [tradeGroundedReply(input),(await noModel(input)).reply,answerLocally(input).text]){
   assert.match(reply,/看不到你的收款记录/);
   assert.doesNotMatch(reply,/没有另外的流水|第一条消息/);
  }
 }
 assert.match(tradeGroundedReply(buyer('你能看到我的收款记录吗？再发给我你的付款流水。')),/没有另外的流水/);
});
