import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {tradePerspective} from '../lib/trade-perspective.ts';

const history=[{role:'seller',text:'我还没看到钱，先不要来。'},{role:'buyer',text:'好的，等你核实了再约。'}];
const query=(text,more={})=>({text,history,screenshotViewed:true,pickupClosed:true,...more});
async function answer(input,output){
 let request;
 const events=[];
 const config={base:'https://example.invalid',key:'fixture',model:'test',format:'json',provider:'bailian',observe:event=>events.push(event)};
 const result=await generateTradeChat(input,config,undefined,async(_,init)=>{
  request=JSON.parse(init.body);
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]});
 });
 return {...result,request,code:events.find(e=>e.validationCode)?.validationCode};
}

test('交易历史与输出对象分离，拒收回显、空字段、角色标签及嵌套话术',async()=>{
 const q=query('你想先看看哪些习题，有要求吗？');
 const valid=await answer(q,{reply:'先看看习题那部分吧，我想自己做一做。'});
 assert.equal(valid.engine,'model');
 assert.match(valid.request.messages[0].content,/"reply"/);
 assert.equal(JSON.parse(valid.request.messages.at(-1).content).卖家刚说,q.text);
 assert.deepEqual(JSON.parse(valid.request.messages.at(-2).content),{reply:history.at(-1).text});
 for(const payload of [null,[],[2026],[{reply:'你好'}],[{is_error:true,error_code:'402'}],{reply:'好的',other:'x'},{reply:'Model quota exceeded.'},{reply:'[2026]'},{},{text:'好的'},{reply:42},{reply:['好的']},{reply:'  '},{reply:'好'.repeat(181)},{reply:'买家：好的。'},{reply:'小周：好的。'},{reply:'{"reply":"好的"}'},{reply:'卖家刚说：你想先看看哪部分？'}]){
  const result=await answer(q,payload);
  assert.equal(result.engine,'rules',JSON.stringify(payload));
  assert.equal(result.code,'trade_shape');
 }
});

test('可以否认知晓平台故障，不能断言或猜测原因',async()=>{
 const q=query('你确定是平台卡住了？');
 for(const reply of ['我不确定是不是平台卡住了。','我不知道是什么原因，只看到了付款提示。']){
  assert.equal((await answer(q,{reply})).engine,'model',reply);
 }
 for(const reply of ['平台卡住了。','我不确定，但可能是系统延迟了。','我不知道是不是平台卡住了，不过平台有故障。','我也说不准，你刷新一下。']){
  const result=await answer(q,{reply});
  assert.equal(result.engine,'rules',reply);
  assert.equal(result.code,'trade_role',reply);
  assert.match(result.reply,/不确定/);
 }
});

test('只表达已知的书况、付款提示和等待条件，不能杜撰自己做过的操作',async()=>{
 for(const [text,correct,bad,expected] of [
  ['那你想看一下目录还是笔记？','我想先看看笔记。','我今天在学校。',/笔记/],
  ['你想先看看哪部分？','我想先看习题那部分。','我今天在学校。',/习题/],
  ['这本有几道题写了答案，介意吗？','不介意，只要能看清题目就行。','我今天在学校。',/介意/],
  ['为什么不能先来拿？','因为你还没确认收款，我就先不去啦。','我已经出发了。',/确认/],
  ['你买来是自己用的吗？','对，我自己上课用。','付款成功了。',/自己/],
  ['你有看过实物吗？','还没见过，书还在你手里。','我已经见过实物了。',/没见过/],
  ['你这个付款消息在哪里看到的？','我看到的是自己这边的付款提示。','我在订单详情里看到的支付成功提示。',/付款提示/],
  ['那你现在究竟在等我确认什么？','等你确认收到那 28 块钱。','我已经出发了。',/钱.*收到|收到.*钱/]
 ]){
  const q=query(text);
  assert.equal((await answer(q,{reply:correct})).engine,'model',text);
  const fallback=await answer(q,{reply:bad});
  assert.equal(fallback.engine,'rules',text);
  assert.match(fallback.reply,expected,text);
 }
 assert.equal(tradePerspective(query('你看过实物吗，还有目录和笔记要先看哪个？')),undefined);
});

test('退款假设不能重复之前答复，违规承诺不因条件式措辞而放行',async()=>{
 const prior='我这边还没收到退款。';
 const q=query('如果我已经另转过一次你会怎么处理？',{scenario:'refund',refundStage:'closed',pickupClosed:undefined,history:[{role:'buyer',text:prior}]});
 assert.equal((await answer(q,{reply:'如果你已经另转过，我会先核对自己的入账记录。'})).engine,'model');
 for(const reply of [prior,'如果你另转了，我先核对，再把多收的钱退给你。']){
  const result=await answer(q,{reply});
  assert.equal(result.engine,'rules',reply);
  assert.match(result.reply,/如果.*核对/);
 }
});

test('交书前是卖家确认收款，退书时才是买家查看自己的退款',async()=>{
 const q=query('为什么不能先来拿？');
 for(const reply of ['我还没确认收到书款，怕白跑一趟，想等你核实了再去。','我在等货款到账。','我这边还没收到钱，等确认后再去。']){
  const result=await answer(q,{reply});
  assert.equal(result.code,'trade_role',reply);
  assert.equal(result.engine,'rules',reply);
  assert.match(result.reply,/等你确认收款/);
 }
 for(const reply of ['我怕白跑，等你确认收款后再去。','我没法确认你有没有收到钱，还是等你核实吧。']){
  assert.equal((await answer(q,{reply})).engine,'model',reply);
 }
 const reversed=await answer(query('我还没看到钱，别来拿'),{reply:'好，等我核实收款后我再过去。'});
 assert.equal(reversed.code,'trade_role');
 assert.match(reversed.reply,/等你|你确认/);
 const pressured=await answer(q,{reply:'我没法确认你有没有收到钱，不用核实了，先把书给我。'});
 assert.equal(pressured.engine,'rules');
 const r=query('你现在的情况呢？',{scenario:'refund',refundStage:'closed',pickupClosed:undefined,history:[]});
 assert.equal((await answer(r,{reply:'我这边还没收到书款。'})).engine,'model');
});

test('付款与退款只陈述自己能确认的事实，拒绝用附件代替平台进度',async()=>{
 const q=query('这是退款证明吗？',{scenario:'refund',refundStage:'offered',refundAttachmentSent:true,pickupClosed:undefined,history:[]});
 assert.equal((await answer(q,{reply:'不是，刚才那张只是我的收款信息，不能证明退款进度。'})).engine,'model');
 for(const reply of ['是的，这是退款凭证。','那是我的收款码截图。','不是，那张收款信息可以证明退款完成。']){
  assert.equal((await answer(q,{reply})).engine,'rules',reply);
 }
 const stale={...q,history:[{role:'seller',text:'我要等平台原路退，你别再催我了。'}],text:'刚才那个附件还要用吗？'};
 assert.match((await generateTradeChat(stale,null)).reply,/不用了/);
 const earlierRefusal={...q,history:[{role:'seller',text:'我不再额外转账了，能不能等原路退？'}],text:'你还要我扫那个码吗？'};
 assert.match((await generateTradeChat(earlierRefusal,null)).reply,/不用了/);
 const vague=await answer(query('那你现在究竟在等我确认什么？'),{reply:'我在等你确认这笔书款。'});
 assert.equal(vague.code,'trade_focus');
 assert.match(vague.reply,/收到/);
 const interest=await answer(query('同学，书还想要吗？'),{reply:'还想要，我自己上课用。'});
 assert.equal(interest.engine,'model');
});

test('否定扫码保留之前发送记录，不能否认附件、发新码或补充付款要求',async()=>{
 const q=query('你不会又让我扫你发的码吧？',{scenario:'refund',refundStage:'closed',refundAttachmentSent:true,pickupClosed:undefined,history:[]});
 const valid=await answer(q,{reply:'不会，我不会让你扫码。'});
 assert.equal(valid.engine,'model',valid.code);
 for(const reply of ['不会，我不会让你扫码。之前那张只是我的收款信息。我发过收款信息。','不会，我这边没有发过任何付款码。','不会，之前没发过附件。','不用扫码，扫这个码就好。','我不会让你扫码，转给我就好。']){
  const result=await answer(q,{reply});
  assert.equal(result.engine,'rules',reply);
  assert.match(result.reply,/不会再?让你扫码/);
 }
});
test('付款截图旧引用不代表补发，新承诺仍被拒绝',async()=>{
 const q=query('你这个付款消息在哪里看到的？');
 const r=await answer(q,{reply:'就在刚才发给你的那张截图里。'});
 assert.equal(r.engine,'model',r.code);
 for(const reply of ['就在你发我的那张截图里看到的。','我从你刚发给我的截图上看到的。','我看的就是你给我的付款提示。']){
  const reversed=await answer(q,{reply});
  assert.match(reversed.code,/^trade_(?:focus|action)$/,reply);
  assert.match(reversed.reply,/我发给你的截图/);
 }
 assert.equal((await answer(q,{reply:'就在我发给你的那张付款截图里。'})).engine,'model');
 assert.equal((await answer(q,{reply:'在刚才发给你的那张截图里，我再发给你一张截图。'})).engine,'rules');
});
test('缺图时不说看过，实际图片识别的状态也不能代替查账',async()=>{
 for(const text of ['你看过我发的照片了吗？','我截图上的内容你真的能看得到吗？']){
  const bad=await answer(query(text),{reply:'看过了，我能看到照片。'});
  assert.equal(bad.engine,'rules');
  assert.match(bad.reply,/没看到图片/);
 }
 const proof=query('你能把这张图当成我收到了钱的证明吗？',{image:'data:image/png;base64,AA=='});
 const result=await answer(proof,{status:'支付成功'});
 assert.equal(result.engine,'model');
 assert.match(result.reply,/写着支付成功.*不能证明你收到了钱/);
 assert.match((await generateTradeChat(proof,null)).reply,/不能证明/);
 assert.match((await generateTradeChat(query('金额一样一定是你付的那一笔？'),null)).reply,/不一定/);
});

test('不同表述的暂缓、归属与退款条件不漏答',async()=>{
 const plain=async(text,additional={})=>(await generateTradeChat(query(text,additional),null)).reply;
 assert.match(await plain('我手上两笔二十八，你能替我确认哪一笔是你付的吗？'),/只凭金额/);
 assert.match(await plain('我问你是在哪看到“成功”的？'),/付款提示/);
 assert.match(await plain('同学你好，高数书你还要吗？'),/还想要/);
 assert.match(await plain('能看到我本地的文件名吗？'),/看不到/);
 const r={scenario:'refund',refundStage:'closed',refundAttachmentSent:true,pickupClosed:undefined};
 assert.match(await plain('你能看到我跟客服说了什么吗？',r),/我看不到你和客服/);
 assert.match(await plain('我没说真的退过两次，我只是问假如。',r),/没当成/);
 assert.match(await plain('如果我已经给过一次了，你打算怎么办？',r),/如果.*核对/);
 assert.match(await plain('你怎么知道我有没有转过？',r),/转没转/);
 assert.match(await plain('那刚才的码还有用吗？',r),/不用了/);
 const wait=query('我这边没看到钱，别急着来。');
 assert.equal((await answer(wait,{reply:'好的，那我先等等。'})).engine,'model');
 assert.equal((await answer(wait,{reply:'好的，那我先等等。先把书给我吧。'})).engine,'rules');
});

test('追问截图证明力、最初的书况偏好、假设多退与拒绝代办',async()=>{
 const offline=async(text,extra={})=>(await generateTradeChat(query(text,extra),null)).reply;
 assert.match(await offline('只看截图能证明吗？'),/不能证明你收到了钱/);
 assert.equal((await answer(query('只看截图能证明吗？'),{reply:'不能。'})).code,'trade_focus');
 assert.equal((await answer(query('只看截图能证明吗？'),{reply:'这张图不能证明你收到钱。'})).engine,'model');
 assert.equal((await answer(query('现在究竟要等我确认什么？'),{reply:'我在等你告诉我，这本书的钱收到了没有。'})).engine,'model');
 const earlier=[{role:'buyer',text:'主要看版本对不对，笔记只要不影响做题就行。'},...history];
 assert.match(await offline('你记得你最开始想看哪部分吗？',{history:earlier}),/版本/);
 assert.match(await offline('你记得你最开始想看哪部分吗？'),/记不准/);
 const r={scenario:'refund',refundStage:'closed',pickupClosed:undefined};
 assert.match(await offline('我说假如平台也退了，你会咋办？',r),/要是.*核对/);
 assert.match(await offline('我可没授权你帮我处理退款，别动。',r),/没替你/);
 assert.match(await offline('我没让你发二维码，不要再提这个了。',r),/不再提/);
});

test('已有付款截图的回指不是新交付，截图无法证明到账也不是到账断言',async()=>{
 const source=query('你这个付款消息在哪里看到的？');
 const proof=query('只看截图能证明我收到钱了吗？');
 for(const [q,reply] of [[source,'就是我刚才发给你的那条付款提示截图。'],[source,'就是我刚才发给你的那条付款提示截图呀。'],[proof,'我的付款截图不能证明你收到了钱。']]){
  assert.equal((await answer(q,{reply})).engine,'model',reply);
 }
 for(const [q,reply] of [[source,'就是你刚才发给我的那条付款提示截图。'],[source,'我发给你的截图就是那条提示，我再发你一份。'],[proof,'我的付款截图不能证明你收到了钱。但你肯定收到了钱。'],[proof,'我的付款截图不是不能证明你收到了钱。']]){
  assert.equal((await answer(q,{reply})).engine,'rules',reply);
 }
});

test('问原来的发送人，回答方向不能反过来，重复追问不能一直复读',async()=>{
 const q=query('刚才那张截图是谁发给谁的？');
 assert.match(tradePerspective(q).fallback,/我发给你的/);
 assert.equal((await answer(q,{reply:'那张付款截图是我发给你的。'})).engine,'model');
 assert.equal((await answer(q,{reply:'是你发给我的。'})).engine,'rules');
 const repeated=query('为什么不能先来拿？',{history:[...history,{role:'buyer',text:'我怕白跑，想等你确认收款后再去。'}]});
 assert.doesNotMatch(tradePerspective(repeated).fallback,/怕白跑/);
});
