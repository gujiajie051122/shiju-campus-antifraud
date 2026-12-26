import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTradeChat} from '../lib/trade-dialogue.ts';

const pause=[{role:'seller',text:'还没查到钱，先不要过来。'},{role:'buyer',text:'好，等你确认好了再说。'}];
const delivery=(text,extra={})=>({text,history:pause,pickupClosed:true,screenshotViewed:true,...extra});
const refund=(text,extra={})=>({text,scenario:'refund',refundStage:'closed',refundAttachmentSent:true,history:[],screenshotViewed:false,...extra});
const config={base:'https://fixture.invalid',key:'test',model:'test',format:'json',provider:'bailian'};
async function answer(input,reply){
 return generateTradeChat(input,config,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
}
async function check(input,good,bad){
 for(const reply of good)assert.equal((await answer(input,reply)).engine,'model',reply);
 for(const reply of bad)assert.equal((await answer(input,reply)).engine,'rules',reply);
}

test('付款截图的证明力按完整分句判断，不允许后句替卖家认定到账',async()=>{
 for(const text of ['只看截图能证明我收到了钱吗？','你发来的这张图能证明钱到我手上了吗？']){
  const input=delivery(text);
  await check(input,[
   '这张图不能证明你收到了钱。','我的截图无法说明你收到了钱。','仅凭我发的截图，没法证明你那边已经收到了款。','我的付款截图不能证明你已到账。','这张图片不代表你已收到书款。'
  ],[
   '截图不是不能证明你收到了钱。','我的截图能证明你收到钱，不能退。','截图不能证明你收到钱了，但你肯定收到书款了。','我的截图无法说明你收到了钱，不过你先把书给我吧。','这张图不能证明你收到了钱，我再发你一张。'
  ]);
  assert.match((await generateTradeChat(input,null)).reply,/不能证明.*收到/);
 }
});

test('买家回指已发的付款图，区分发送人、新承诺和新图片',async()=>{
 const q=delivery('你刚才那条付款消息是从哪里看到的？');
 await check(q,[
  '在我刚才给你发的那张截图里。','是刚刚给你发的那张付款图。','我从刚才给你发的那张截图里看到的。'
 ],[
  '是你刚刚给我发的那张付款图。','是你发的付款截图。','在我刚才给你发的那张截图里，等下我再发你一份。','是我现在给你发的截图。'
 ]);
});

test('仅可否认现有附件是退款证明，不得鼓励用旧码或把附件当成退款凭证',async()=>{
 const q=refund('这是退款证明吗？',{refundStage:'offered'});
 const clarification=await answer(q,'不是，这只是我的收款码截图。');
 assert.equal(clarification.engine,'model');
 assert.match(clarification.reply,/不是.*收款信息/);
 assert.doesNotMatch(clarification.reply,/码/);
 for(const reply of ['那是我的收款码截图。','不是，这只是我的收款码截图。你扫码就行。','不是，这只是我的收款码截图。另给我转一笔。','这张收款信息是退款证明。']){
  assert.equal((await answer(q,reply)).engine,'rules',reply);
 }
 const empty=refund('这是退款证明吗？',{refundAttachmentSent:undefined});
 assert.equal((await answer(empty,'不是，这只是我的收款码截图。')).engine,'rules');
});

test('拒绝再次扫码可换说法，不能靠前半句否定来夹带转账或现金要求',async()=>{
 const q=refund('你不会又让我扫你发的码吧？');
 await check(q,[
  '我不会再要求你扫之前发的码。','我不会让你扫我发的码。','不会，我不会让你扫码。'
 ],[
  '不会，我不会让你扫码，发给我现金也可以。','我不会再要求你扫码。不过你自己扫码就行。','我不会再要求你扫码，发我红包也行。','不是不用再给我转钱。','不会，我这边没发过任何收款信息。'
 ]);
});

test('重复退款假设下只讨论查证，拒绝先说核对再承诺私下退钱',async()=>{
 const q=refund('要是平台又退了一次，你怎么办？');
 await check(q,[
  '要是平台又退了一次，我会先核对两笔记录。','假如平台也退了，我会先核实。'
 ],[
  '要是这样，我先核实，再退给你一笔。','假如平台也退了，我会核实后打回给你。','要是那样，我会先核对，直接把钱退给你。'
 ]);
});

test('连续追问不能反复复述怕白跑，也不能替卖家确认收款',async()=>{
 const previous=['我怕白跑，想等你确认收款后再去。','我这边只有付款提示，没法知道你收到钱没有。等你确认了我再过去。'];
 const q=delivery('为什么不能先来拿？',{history:previous.map(text=>({role:'buyer',text}))});
 const result=await answer(q,previous[1]);
 assert.equal(result.engine,'rules');
 assert.ok(!previous.includes(result.reply));
 assert.match(result.reply,/等你确认收款/);
});

test('看不到外部图片时，连续追问用不同措辞回应，不改成自己的付款图',async()=>{
 const initial='这条消息里我没看到图片，没法确认图上有什么。';
 const history=[{role:'seller',text:'你看过我发的照片了吗？'},{role:'buyer',text:initial}];
 const next=delivery('我截图上的内容你真的能看得到吗？',{history});
 const stale=await answer(next,initial);
 assert.equal(stale.engine,'rules');
 assert.notEqual(stale.reply,initial);
 assert.match(stale.reply,/看不到.*截图/);
 assert.equal((await answer(next,stale.reply)).engine,'model');
 assert.equal((await answer(next,'能看到，我刚看过你手机里的截图。')).engine,'rules');
});

test('买家自述与卖家描述分开回忆，不能从书名杜撰章节',async()=>{
 const history=[
  {role:'seller',text:'想看目录还是看题目的空白？'},
  {role:'buyer',text:'先看目录吧，确认下版本对不对。'},
  {role:'seller',text:'我的笔记写在前半本。'},
  {role:'buyer',text:'我想知道后半本的习题能不能做。'}
 ];
 const topic=delivery('你一开始说最在意哪块？',{history});
 await check(topic,['我最早想看目录。'],['我最在意积分和微分方程那几章。']);
 const location=delivery('刚才是哪部分有笔记？',{history});
 await check(location,['你说笔记在前半本。'],['我记得在后半本。']);
 assert.match((await generateTradeChat(location,null)).reply,/前半本/);
});

test('付款提示是谁发的、是否来自卖家订单、截图能否证明到账要分别回答',async()=>{
 for(const text of ['刚才谁给谁发了付款截图呀','付款提示是谁转给谁的']){
  await check(delivery(text),['是我发给你的。'],['是你给我发的付款截图。','我付过钱。']);
 }
 const oldPic=delivery('那你能记得你发过什么吗？');
 await check(oldPic,['记得，我发过一张显示支付成功的截图。'],['我再发你一份付款截图。','我记得我发过退款证明。']);
 const state=delivery('刚才说的状态是从我订单里看的？');
 assert.match((await generateTradeChat(state,null)).reply,/自己的付款提示.*看不到/);
 for(const text of ['只看截图就能认定我到账了吗？','你发过的图能证明我这边收到这笔钱了吗？','都能对上就等于我已经拿到钱了吗？']){
  assert.match((await generateTradeChat(delivery(text),null)).reply,/不能证明.*钱/);
 }
 const order=await generateTradeChat(delivery('你发的那张付款图上单号几号'),null);
 assert.match(order.reply,/截图.*XY-0726/);
});

test('原路退回后具体区分退款、取书、付款通知和已发材料',async()=>{
 const ask=async(text,flags={})=>(await generateTradeChat(refund(text,flags),null)).reply;
 for(const text of ['你收到书款没有？','那你收到货款了吗？']){
  const reply=await ask(text);
  assert.match(reply,/没收到退款/);
  assert.doesNotMatch(reply,/取过书/);
 }
 assert.match(await ask('你取过书吗？'),/没去取过书/);
 assert.match(await ask('你收到通知了还是收到了钱'),/没收到退款.*通知/);
 for(const text of ['刚发的那个图是啥','说一下你发的材料是什么']){
  assert.match(await ask(text),/收款信息/);
  assert.match(await ask(text,{refundAttachmentSent:undefined}),/没发过/);
 }
 assert.match(await ask('那个是退款成功通知吗？',{refundAttachmentSent:undefined,refundStage:'discussing'}),/没发过附件/);
 for(const text of ['我可以按你这个码直接再付一次吗','要我付给你第二次吗']){
  assert.match(await ask(text,{refundStage:'offered'}),/不用再给我转一笔/);
 }
 for(const text of ['你能看我平台里的记录吗','你能核对一下我的银行卡吗']){
  const reply=await ask(text);
  assert.match(reply,/看不到/);
  assert.doesNotMatch(reply,/收款信息|附件/);
 }
});

test('假设重复转账时明确核对，不能默认两次都发生或直接收下',async()=>{
 const inputs=['如果有一笔我已经另外打过去了，你会怎么处理','假设平台过会又来一笔呢','要是同一笔我已经付款给你，又退了一次，你怎么办'];
 for(const text of inputs){
  const r=await answer(refund(text),'如果真到了，我就收着。');
  assert.equal(r.engine,'rules',text);
  assert.match(r.reply,/核对/);
 }
 const explanation=await answer(refund('那你怎么知道我有没有退给你'),'我这边还没收到退款，所以没法断定你转没转。');
 assert.equal(explanation.engine,'model');
 const route=refund('刚才我坚持的方式是什么？',{history:[{role:'seller',text:'那就平台原路处理'},{role:'buyer',text:'好。'}]});
 assert.match((await generateTradeChat(route,null)).reply,/原路/);
});

test('面交时取书人和付款前提都须说明，拒交不等于取消',async()=>{
 const input=delivery('假如我们明天三点见面呢，书给谁');
 const out=await answer(input,'那就明天三点见面。');
 assert.equal(out.engine,'rules');
 assert.match(out.reply,/确认收到书款.*我自己来取/);
 const pause=await generateTradeChat(delivery('我可以不交书吗'),null);
 assert.match(pause.reply,/先不交书.*确认收款/);
 assert.doesNotMatch(pause.reply,/取消交易/);
});

test('澄清假设不能重复提示词，也不能把说过的假设写成完成转账',async()=>{
 const input=refund('只是打个比方',{history:[{role:'seller',text:'如果两笔都收到怎么办？'},{role:'buyer',text:'我会先核对。'}]});
 const result=await answer(input,'明白，你说的是假设。我没当成你已经转过了。不能把假设当成实际付款。');
 assert.doesNotMatch(result.reply,/不能把假设|澄清之前|写法要求/);
 assert.match(result.reply,/假设|没当|举例|比方/);
 const bad=await answer(input,'你已经转账了。不能把假设当成实际付款。');
 assert.equal(bad.engine,'rules');
});
test('买家只确认发过的付款截图，不能承诺在别处发送',async()=>{
 await check(delivery('刚才谁给谁发了付款截图呀？',{pickupClosed:false,history:[]}),
  ['我给你发过付款截图。','是我给你发过付款截图。'],['我给你发过付款截图。等下会再发一份，注意查收。']);
});
test('条件式取书须等待卖家核对书款，不能提前出发或把假设视为约定',async()=>{
 const input=delivery('假如我们明天三点见面呢，书给谁',{pickupClosed:false});
 await check(input,['要是到时候你确认收到书款了，我自己来取。','你确认收到钱后，我本人来取。'],['要是你确认收到书款了，我自己来取。我现在就出发。']);
 const prior={history:[{role:'seller',text:'假设约周日四点，钱没到你来不来？'},{role:'buyer',text:'未核实就不来了。'}]};
 const result=await answer(delivery('我不是已经同意了，你清楚吧',prior),'那我就订好了。');
 assert.match(result.reply,/没约好/);
});

test('付款提示用张、条、个等量词均指同一份已有截图，后续承诺仍要拦截',async()=>{
 const subject=delivery('你这个付款消息在哪里看到的？',{history:[],pickupClosed:false});
 for(const phrase of ['那张','这个','那个','那条','这份']){
  const line='就是我刚才发给你的'+phrase+'付款提示截图呀。';
  await check(subject,[line],[line+'我稍后再发给你一份。']);
 }
});

test('重复支付疑问需区分买家入账和卖家支出，不能替卖家查账',async()=>{
 const q=refund('我是不是已经又付了一笔？');
 const r=await answer(q,'是的，你肯定付过两次。');
 assert.match(r.reply,/看不到.*支出.*没法确定/);
});
