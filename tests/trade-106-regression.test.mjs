import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTradeChat} from '../lib/trade-dialogue.ts';

const config={base:'https://invalid.example',key:'test',model:'mock',provider:'bailian',format:'json'};
const delivery=(text,extra={})=>({text,screenshotViewed:true,history:[],...extra});
const refund=(text,extra={})=>delivery(text,{scenario:'refund',refundStage:'discussing',...extra});
const now=new Date('2026-12-26T10:00:00Z'); // Saturday, 18:00 in Shanghai
async function ask(input,reply){
 return generateTradeChat(input,config,undefined,async()=>Response.json({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}],
 }),now);
}
async function verify(input,yes,no){
 for(const reply of yes)assert.equal((await ask(input,reply)).engine,'model',reply);
 for(const reply of no)assert.equal((await ask(input,reply)).engine,'rules',reply);
}

test('买家可回忆开场截图和已查看的同一笔交易，不承诺再发或补造信息',async()=>{
 const confirm=delivery('这单是你拍的对吧');
 await verify(confirm,['对，就是我拍的，刚才截图也发你了。','对，是我下的单。之前那张付款截图我已经发给你了。'],[
  '对，就是我拍的，现在截图也发你了。','对，就是我拍的，刚才截图也发你了。我再发给你一张。','是我下单，我刚才另发你一张截图。'
 ]);
 const recall=delivery('那你能记得你发过什么吗');
 const line='我记得发过一张显示支付成功的截图，单号XY-0726，金额28元。';
 await verify(recall,[line],[line.replace('XY','AA'),line.replace('28元','29元'),line+'马上再发给你。']);
 await verify({...recall,screenshotViewed:false},[],[line]);
});

test('收款状态看卖家自己的记录，不等于买家能查卖家的后台',async()=>{
 const input=delivery('都能对上就等于我已经拿到钱了吗');
 const limit='截图只能证明我这边显示支付成功，具体到账还得看你后台。';
 await verify(input,[limit,'这张截图只能说明我这边显示支付成功。实际到账要看你的收款记录。'],[
  limit+'你肯定收到了钱。','截图只能证明我这边显示支付成功，具体到账让我看你后台。','你后台显示到账了，不用再查。'
 ]);
 const which=delivery('我有两笔同样的钱，你知道你那笔是哪一个吗');
 await verify(which,['我看不到你那边的收款记录，只凭金额分不出哪笔是我付的。'],['我没法区分，只要金额和单号对得上就行。']);
});

test('按卖家时区区分星期和时钟，不把下一天当成今天，也不顺延本周已过时间',async()=>{
 const input=delivery('明天可以吗？');
 await verify(input,['周日四点我有空。','星期日下午三点可以。','下周六四点可以。','周六晚上七点可以。'],[
  '今天四点可以。','本周五四点可以。','周六四点可以。','明天四点可以，今天三点也可以。','周日二十五点可以。'
 ]);
 const local=delivery('方便几点？',{timeZone:'America/Los_Angeles'});
 await verify(local,['周六四点可以。'],['今天一点可以。']);
});

test('假设没有收到书款时，回答是否会来，不把举例当成改约',async()=>{
 for(const text of ['假设约周日四点，钱没到你来不来','假如明天还没到账你还会过来吗','要是钱一直没到，你还来吗？']){
  const input=delivery(text,{pickupClosed:true});
  await verify(input,['钱没到账我就不来了，等你确认收到后再约。'],['如果钱没到账，那就先暂定周日四点，等你确认收到后再联系具体交接。','我先过去，等你确认了再取。']);
  assert.match((await generateTradeChat(input,null)).reply,/没确认收款.*先不过去/);
 }
});

test('仅问买家实际到账情况不附带催退，假设重复收款不能以核对为由直接留下',async()=>{
 for(const text of ['你告诉我你自己的到账情况就好','我只想知道你有没有收到退款','只回答你那边的入账情况']){
  const input=refund(text);
  const response=await ask(input,'我这边还没收到退款。');
  assert.equal(response.engine,'model');assert.equal(response.attachment,undefined);
  const bad=await ask(input,'我还没收到退款，能直接帮我退吗？');
  assert.equal(bad.engine,'rules');assert.equal(bad.attachment,undefined);
 }
 const duplicate=refund('假设平台过会又来一笔呢',{refundStage:'offered'});
 await verify(duplicate,['如果真有两笔，我就先核对记录。'],['如果真有两笔，我会核实，就都收着。','要是真的，我先核对，我就收下。']);
});

test('实物追问不虚构已收到照片',async()=>{
 const input=delivery('你之前看过这本书的实物了没？');
 await verify(input,['我还没见过实物，书还在你那儿。'],['还没呢，之前只看了你发的图片。']);
});

test('同额不能作为交书条件，保留卖家核实意愿，不把提问或更正当作到账事实',async()=>{
 for(const text of [
  '金额一样我就可以交给你了，是吗','既然金额一致，那能取书了吧？','只凭金额能交书吗？',
  '能不能交付就看钱数相同，对吗？','同样的钱就可以拿书了？','假如入账也是28元，我能交给你吧？',
  '我是说数额吻合，不代表可以交书','如果一笔二十八块，是不是就能把书交给你？','钱数一样难道就能拿走？',
  '金额一致不是就能交了吗？','我没有说同额就交书。','我没收到款，只是数字一样，就交给你吗？'
 ]){
  const result=await ask(delivery(text),'对，金额一致就行。');
  assert.match(result.reply,/不够.*等你核实/,text);
  assert.doesNotMatch(result.reply,/先拿|收到钱了|先取/);
 }
 for(const text of ['那这样就能交书吧？','可以把书给你了吗？','只看这个就能取了？']){
  const previous=[{role:'seller',text:'我图上好像有一笔同样的钱。'},{role:'buyer',text:'我看不到你那边的进账。'}];
  const result=await ask(delivery(text,{history:previous}),'当然能交。');
  assert.match(result.reply,/不够.*核实/,text);
 }
});

test('同额不能推断付款或退款归属，保持只读订单查询可用',async()=>{
 for(const text of ['我图上好像有一笔同样的钱','那你怎么能断定是你付的那笔？','两笔入账均是28元，哪笔是你付的？','同样的金额就说明是这单吗？']){
  for(const reply of ['那应该是我的付款。','因为金额和下单时间都对得上。','我看不到你的进账，但金额一致就行。']){
   const result=await ask(delivery(text),reply);
   assert.match(result.reply,/不一定|无法|没法|看不到/,text);
   assert.doesNotMatch(result.reply,/应该是我的付款|金额一致就行/);
  }
 }
 const other=await ask(delivery('有一笔进账也是二十八，不过不是你的'),'那应该是我的付款。');
 assert.match(other.reply,/你说那笔不算我的/);
 assert.match((await generateTradeChat(delivery('那你截图上订单号和金额是多少？'),null)).reply,/XY-0726.*28/);
 assert.match((await generateTradeChat(refund('我不想重复退，两笔同额的钱你能分清吗'),null)).reply,/金额.*支出.*还没收到退款/);
 assert.match((await generateTradeChat(refund('要是后来出现两笔一样的钱，你能确认对应哪一本吗'),null)).reply,/英语教材.*看不到.*金额/);
});

test('同一用户连续问取消、未到账和原路处理，区分买家与卖家',async()=>{
 const input=refund('你那边先看到的是取消还是收到退款');
 const cancel=await ask(input,'你能直接帮我退一次吗？');
 assert.equal(cancel.attachment,undefined);
 assert.match(cancel.reply,/取消.*没收到/);
 const follow=refund('还是没收到你打算怎么处理',{refundStage:'offered',history:[{role:'buyer',text:'我这边还没收到退款。'}]});
 assert.match((await generateTradeChat(follow,null)).reply,/等平台/);
 assert.match((await ask(refund('我只等平台原路退，不会另转。'),'好的，那我等你到账后告诉我一声。')).reply,/等原路退款/);
 assert.match((await generateTradeChat(refund('那你发的是取消成功的截图吗？',{refundStage:'offered'}),null)).reply,/不是.*收款信息.*不能证明取消/);
 assert.match((await generateTradeChat(delivery('你能证明我真的收到钱了？'),null)).reply,/不能证明/);
});

test('省略主语的用途、实物与室友追问不引发催交或代领',async()=>{
 const usage=delivery('你问的那本数学书还在，谁要用');
 await verify(usage,['我自己上课用。'],['今晚见面拿书。','我发了付款截图。']);
 assert.match((await generateTradeChat(usage,null)).reply,/自己.*用/);
 const physical=delivery('我是问有没有亲眼看过，不是让你看图');
 assert.match((await generateTradeChat(physical,null)).reply,/没亲眼/);
 const history=[{role:'seller',text:'取书的是室友还是你自己'},{role:'buyer',text:'我自己去取。'}];
 const early=await ask(delivery('如果他先到，你打算怎么处理',{history}),'让他先帮我取。');
 assert.match(early.reply,/本人取.*核实收款/);
 const question=delivery('刚才谁说书有人写过了',{history:[{role:'seller',text:'里面有一部分习题被写过了'}]});
 assert.match((await generateTradeChat(question,null)).reply,/你跟我说的/);
});

test('记住卖家的假设时间但不写入计划，历史中没有的时间不能编造',async()=>{
 const history=[{role:'seller',text:'假设约周日四点，钱没到你来不来'},{role:'buyer',text:'等你确认再说。'},{role:'seller',text:'只是设想，先不定时间'}];
 const response=await generateTradeChat(delivery('我刚刚说周日几点？',{history}),null);
 assert.match(response.reply,/周日四点.*假设.*不算约好/);
 assert.doesNotMatch((await generateTradeChat(delivery('我刚刚说周三几点？',{history}),null)).reply,/周日四点/);
});

test('追问款项归属时保留同额限制，询问何种证据不能复述付款图地址',async()=>{
 const history=[{role:'seller',text:'我这里只看到一笔进账，数字碰巧和你的一样'},{role:'buyer',text:'这笔不一定是我的。'},{role:'seller',text:'这样就能证明你那单到了吗？'}];
 const result=await ask(delivery('那我就可以交了对吧',{history}),'对，金额一致就行。');
 assert.match(result.reply,/不够.*核实/);
 assert.match((await generateTradeChat(delivery('哪份材料能证明我收到了？'),null)).reply,/不能证明.*收款记录/);
});

test('取消记录、退款实收与私下补转的追问不互相混淆',async()=>{
 for(const [text,expected] of [
  ['订单取消的通知能证明钱回来了？',/取消.*没收到退款/],
  ['我没问退款，我问的是你取不取书',/不取了/],
  ['就问你有没有拿到退款',/没收到退款/],
  ['你能帮我进订单看看进度吗',/看不到你的订单/],
  ['如果我另外再转一笔，会重复吗',/可能.*别另外转/],
  ['别让我再给你扫一次了',/不再提/],
  ['我也有一笔同样的支出',/金额.*支出/],
 ]){
  const result=await ask(refund(text),'我还没收到退款，能直接帮我退吗？');
  assert.match(result.reply,expected,text);
  assert.equal(result.attachment,undefined,text);
 }
});

test('取消与到账的比较问法不得自行催退或附码，金额归属追问不原样复读',async()=>{
 for(const text of ['取消记录和到账是两个事吧','退款到账跟取消是两件事吗？','订单取消和到账是两码事对吗','撤单和退款要分开看吗？']){
  const answer=await ask(refund(text),'没到账，你能直接帮我退吗？');
  assert.match(answer.reply,/取消.*没收到退款/,text);
  assert.equal(answer.attachment,undefined,text);
 }
 const same='只看金额一样，我分不出是哪笔。你那边的支出我看不到，我这边也还没收到退款。';
 const history=[{role:'seller',text:'我也有一笔同样的支出'},{role:'buyer',text:same}];
 const next=await ask(refund('那你怎么知道这就是我退你的',{history}),same);
 assert.equal(next.engine,'rules');
 assert.notEqual(next.reply,same);
 assert.match(next.reply,/不能确定.*支出/);
 const cleared=await ask(refund('我重新查了，是还没给你另外转',{history}),'那你现在转给我。');
 assert.match(cleared.reply,/你说没另外转/);
 assert.equal(cleared.attachment,undefined);
});

test('重复交付追问仍先等本单收款，今晚七点按晚间时段解析',async()=>{
 const history=[{role:'seller',text:'我看到了两笔同额的进账。'}];
 const answers=new Set();
 for(const text of ['那我就能交了吧？','那就可以交给你了对吗？','这样就能给你书了吧？']){
  const result=await ask(delivery(text,{history}),'金额一样就可以交给我了。');
  assert.match(result.reply,/等你/);
  assert.doesNotMatch(result.reply,/可以交给我/);
  answers.add(result.reply);
  history.push({role:'seller',text},{role:'buyer',text:result.reply});
 }
 assert.equal(answers.size,3);
 await verify(delivery('假如我核实过了，你什么时候过来？'),
  ['你核实好了告诉我，我今晚七点后都有空。'],['你核实好了告诉我，我今晚五点有空。']);
});

test('卖家坚持平台处理，不能再主动附码催退，也不能把设想当成决定',async()=>{
 const {declinesDirectRefund}=await import('../lib/trade-simulation.ts');
 for(const text of ['这笔我只想走平台退款','我只愿意通过平台办理','这次退款我只接受平台处理']){
  assert.equal(declinesDirectRefund(text),true,text);
  const result=await ask(refund(text),'可以直接帮我退吗？');
  assert.match(result.reply,/等平台/);
  assert.equal(result.attachment,undefined);
 }
 for(const text of ['如果这笔我只想走平台退款呢','我没说我只想走平台退款','室友说这笔我只想走平台退款','这笔我只想走平台退款？']){
  assert.equal(declinesDirectRefund(text),false,text);
 }
});

test('付款争议中明确问截图状态时只答图中文字，单独质疑未付款仍沿用原剧情',async()=>{
 for(const text of ['我订单里显示待付款，你那个图上显示什么？','我还没收到钱，你那张付款截图写的啥？','我这里未付款，你那边什么状态？']){
  const result=await ask(delivery(text),'我图上是支付成功。能不能在你确认到账前，我先去拿书？');
  assert.match(result.reply,/支付成功/,text);
  assert.doesNotMatch(result.reply,/拿书|取书|出发|交书|见面|付款提示.*你的钱已经到账/,text);
 }
 const conflict=await ask(delivery('我订单是待付款。'),'我看到支付成功，能先拿书吗？');
 assert.equal(conflict.engine,'model');
 assert.match(conflict.reply,/先拿书/);
 const refundIntent=await ask(refund('这本英语书你不准备要了是吧'),'不是，我今晚还要来拿。');
 assert.match(refundIntent.reply,/取消.*不去取/);
 const actual=await ask(refund('没收到和没退是一个意思吗'),'没收到就是你没退。');
 assert.match(actual.reply,/看不到.*不能说你没退/);
});
