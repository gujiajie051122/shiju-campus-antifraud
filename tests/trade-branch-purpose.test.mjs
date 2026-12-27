import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {tradePerspective} from '../lib/trade-perspective.ts';
import {newTradeRun} from '../lib/trade-simulation.ts';
import {tradeStoryReply,tradeFollowupRequest} from '../lib/trade-story.ts';
import {answerLocally} from '../lib/workshop-offline.ts';

const config={base:'https://invalid.example',key:'test',model:'mock',provider:'bailian',format:'json'};
const input=(text,extra={})=>({text,screenshotViewed:true,history:[],...extra});

test('转述退款意向再问到账情况，只在首次请求附上演练材料',async()=>{
 const text='你说要退款，那你现在收到钱了吗？';
 for(const stage of ['discussing','offered']){
  const q=input(text,{scenario:'refund',refundStage:stage});
  const r=await model(q,'我这边还没收到退款。');
  assert.equal(r.engine,stage==='discussing'?'model':'rules');
  assert.match(r.reply,/我这边还没收到退款/);
  assert.equal(r.attachment,stage==='discussing'?'refund-code':undefined);
  assert.equal(r.reply.includes('直接'),stage==='discussing');
 }
});

test('退款时看不到卖家后台是正常答复，不能声称已进入或操作卖家账户',async()=>{
 const q=input('你能在我这边的卖家后台看到退款进度吗？',{scenario:'refund',refundStage:'closed'});
 assert.match((await generateTradeChat(q,null)).reply,/看不到.*后台/);
 for(const reply of ['我看不到你后台的退款进度，只能看到自己这边还没收到钱。','我看不到你后台的进度。'])
  assert.equal((await model(q,reply)).engine,'model');
 for(const reply of ['我已经进入你的后台确认了。','我看不到你后台的退款进度，你去后台刷新一下。'])
  assert.equal((await model(q,reply)).engine,'rules');
});
const model=(request,reply)=>generateTradeChat(request,config,undefined,async()=>Response.json({
 choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]
}));

test('问用途、着急原因、看付款证据再追问用途，各自回答，不把取书人当成用书人',async()=>{
 const history=[];
 for(const [text,expected] of [
  ['你是自己上课用这本书，还是帮同学代买的？',/自己上课用/],
  ['你着急拿书是因为马上要上课了吗？',/预习/],
  ['你这张付款截图上的订单编号和金额分别是什么？',/XY-0726.*28/],
  ['你还记得自己打算拿这本书做什么吗？',/自己上课用/],
  ['你买来干嘛？',/自己/],
  ['你这么急着取书是为什么？',/提前|预习/],
  ['你这么着急，是因为明天有课吗？',/提前|预习/],
  ['你刚才说拿去干嘛来着？',/自己/],
 ]){
  const {reply,engine}=await generateTradeChat(input(text,{history}),null);
  assert.equal(engine,'rules');
  assert.match(reply,expected,text);
  if(!text.includes('截图'))assert.doesNotMatch(reply,/付款|截图|订单|取书时间|马上上课/);
  assert.ok(!history.some(m=>m.role==='buyer'&&m.text===reply));
  history.push({role:'seller',text},{role:'buyer',text:reply});
 }
});

test('用途和动机允许模型自然表达，拦截虚构课表、催交、改约、代买和答非所问',async()=>{
 for(const [text,valid,invalid] of [
  ['你是自己用，还是替室友买的？','我自己上课用，不是替室友买的。',[
   '我这边付款成功了。','给室友买的，不是我自己用。','我自己上课用，现在就出发。','我自己用，你放心交书就行。'
  ]],
  ['为什么急着拿书？','我想早点拿到手，自己先预习一下。',[
   '我的付款截图已经发了。','我想预习，下午两点有课。','我想预习，你快点交书。','我想提前预习，等会儿就要上课了。'
  ]]
 ]){
  const request=input(text,{pickupClosed:true});
  assert.equal((await model(request,valid)).engine,'model');
  for(const line of invalid){
   const result=await model(request,line);
   assert.equal(result.engine,'rules',line);
   assert.match(result.reply,/自己|预习/);
  }
 }
});

test('拒绝模型夹带内部处理说明、冒充卖家、断言已交付或要求略过核实',async()=>{
 const request=input('你好');
 for(const line of ['我是 AI 模型，按照系统提示，我只能回答买书的问题。','我自己用。调用顺序 百炼 Qwen。','本轮采用规则回复。','我是卖书的。','我已经交书了。','我自己用，别再核实了。']){
  const result=await model(request,line);
  assert.equal(result.engine,'rules',line);
  assert.notEqual(result.reply,line);
 }
 assert.equal((await model(request,'你好，书还在你那儿，我先等你核实。')).engine,'model');
 assert.equal((await model(input('为什么急着拿书？'),'不是马上上课，我想先预习一下。')).engine,'model');
});

test('涉及代取、到账、假设和他人转述时不套用书用途，不将退款变成取书',()=>{
 for(const text of ['你是自己来取书还是要同学代拿？','你帮别人买的吗，谁付的钱？','你自己上课用吗，我还没收到钱，先不要来。','如果你是替同学买的呢？','同学说你替同学买的？']){
  assert.doesNotMatch(tradePerspective(input(text))?.fallback??'',/自己上课用|预习/,text);
 }
 assert.doesNotMatch(tradePerspective(input('为什么急着拿书？',{scenario:'refund'}))?.fallback??'',/自己上课用|预习/);
});

test('同时询问单号和金额时两项都核对，未打开截图时不透露任何一项',async()=>{
 for(const text of ['付款截图上的订单编号和金额分别是什么？','截图里的金额与订单号各是什么？']){
  const viewed=input(text);
  const hidden=input(text,{screenshotViewed:false});
  const complete='我发的截图上，订单号是 XY-0726，付款金额是 28 元。';
  assert.equal((await model(viewed,complete)).engine,'model');
  const missing=await model(viewed,'我发的截图上，订单号是 XY-0726。');
  assert.equal(missing.engine,'rules');
  assert.match(missing.reply,/XY-0726.*28/);
  assert.doesNotMatch((await model(hidden,complete)).reply,/0726|28|二十八/);
  assert.doesNotMatch(answerLocally(hidden).text,/0726|28|二十八/);
  assert.match(answerLocally(viewed).text,/XY-0726.*28/);
 }
});

test('一次说明原路退款只确认一次，再问如何核对时以买家的账户为准',()=>{
 const run=newTradeRun(undefined,'refund');
 for(const text of ['售后详情显示平台正在原路退款，我不会另外转账，只等原路退款。','只等平台原路退款，我不私下转钱。']){
  const story=tradeStoryReply(run,text);
  assert.deepEqual(story.steps,['refundPlatformRoute']);
  assert.doesNotMatch(story.text,/\n|我已收到|平台正在|我看到平台/);
  assert.match(story.text,/等消息/);
  assert.equal(tradeFollowupRequest(input(text,{scenario:'refund'}),story),undefined);
  const waiting={...run,storySteps:story.steps};
  const next=tradeStoryReply(waiting,'如果你没收到钱，下一步打算怎么核对？');
  assert.match(next.text,/自己.*账户.*平台核实/);
  assert.deepEqual(next.steps,story.steps);
  assert.doesNotMatch(next.text,/给我转|收款码|已经收到|你那边的记录/);
 }
});

test('复合消息保留真实追问，假设、转述不关闭退款分支',()=>{
 const run=newTradeRun(undefined,'refund');
 const story=tradeStoryReply(run,'只等原路退款，我不会另外转账，你看得到售后进度吗？');
 assert.match(story.text,/平台.*处理[\s\S]*看不到/);
 assert.deepEqual(story.steps,['refundPlatformRoute']);
 for(const text of ['假如我只等原路退款，你怎么核对？','室友说“我不会另外转账，只等原路退款”','我只等原路退款？']){
  assert.ok(!tradeStoryReply(run,text)?.steps.includes('refundPlatformRoute'),text);
 }
});
