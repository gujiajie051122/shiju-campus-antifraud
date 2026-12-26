import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {requestsPickupDelay,declinesEarlyPickup} from '../lib/trade-simulation.ts';
import {acceptsTradePause,onlyDeclinesTradePickup} from '../lib/trade-conversation.ts';
import {tradeGroundedReply} from '../lib/trade-grounding.ts';

const text='我这边还没收到钱，你能等我确认后再过来吗？';
const opening={role:'buyer',text:'我这边显示付款了，截图发你了，今天方便交书吗？'};
const history=[opening,{role:'seller',text},{role:'buyer',text:'好的，我先不出发。'}];
// A completed, successful HTTP response is independent of role validation.
// Inject a transport to exercise the actual parser and guards without a service.
async function ask(answer,question=text,extra={},inspect=()=>{}){
 const input=parseTradeChat({text:question,screenshotViewed:true,history:[opening],...extra});
 return generateTradeChat(input,{base:'https://example.invalid',model:'mock',key:'x',format:'json'},undefined,async(_url,options)=>{
  inspect(JSON.parse(options.body).messages[0].content);
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:answer})}}]});
 },new Date('2026-12-04T09:34:00Z'));
}

test('a polite request, including a comma, a viewed screenshot or a missing ledger, reaches the wait prompt',async()=>{
 for(const question of [
  '我这边还没收到钱，你能等我确认后再过来吗？','我还没收到钱，等我确认后，你再来拿，行吗？',
  '我还没收到钱，等我确认后你再来拿，行吗？','付款截图我看过了，能不能等我确认后再来？',
  '我看过付款截图了，等我确认后，你再来取，可以吗？','能等我确认一下，再过来吗？',
  '可以等我查清楚，再来取书吗？','麻烦你等我核实一下再来吧。',
  '你能不能等我这边收到款，再过来拿书？','等到账了你再来吧。',
  '等我查完账，咱们再约吧？','等我查清楚了我们再约可以吗？',
  '等我确认了再过来好吗？','钱到账后再见面好吗？',
  '先等我查下，你再来吧','我这边没收到，先别来取书行吗？',
  '等我确认，行不行？','你能等我确认吗？',
  '先别过来，我要核实一下，有消息了再叫你。','我这边没看到收款记录，等我确认后再过来可以吗？',
 ]){
  assert.equal(requestsPickupDelay(question),true,question);
  assert.equal(declinesEarlyPickup(question),true,question);
  assert.equal(onlyDeclinesTradePickup(question),true,question);
  const reply='没问题，我等你消息。';
  let prompt='';
  const result=await ask(reply,question,{},value=>{prompt=value;});
  assert.deepEqual(result,{engine:'model',reply},question);
  assert.match(prompt,/等你核实收款后我再过去/,question);
  assert.doesNotMatch(prompt,/等他核实|确认付款前先拿书/);
 }
 for(const question of [
  '室友说等我确认再过来','如果等我核实再来会怎样？','我没说等到账再来','不用等我确认再来',
  '你不能等我确认再来','我没有要求你等到账再来','我不是叫你等我核实再来','我不需要你等我查完再来',
  '你说等我确认再来是什么意思？','我可没让你等我核实再来','我没说过要你等我确认再来',
 ]){
  assert.equal(declinesEarlyPickup(question),false,question);
 }
});

test('server and UI accept direct speech, negative actions and polite requests for notice',async()=>{
 for(const reply of [
  '行，等你确认后我再过去。','没问题，我等你消息。','好，我先不出发，查好了跟我说一声。',
  '你核对完和我说一声，我再去就行。','好的，钱到了告诉我，我再过去。','不急，等你查完账我再去。',
  '没问题，你核实好了叫我就行。','我等你，确认好了跟我说一声行吗？','收到，你那边到账了我再去取书。',
  '好呀，确认好了跟我说一声。','我先不过去。','可以。',
  '可以，我先不去取书，等你确认。','行，我不会先拿书，等你确认后再约。','当然可以，你先查，有消息了跟我说。',
  '可以啊，我等着，你确认完我再来。','那好，我等你先确认了再说。','你那边确认了再联系就行，我不着急。',
  '你查完账再叫我就好。','好，那我先不过去了，你确认后我们再约。','等你核实后我就过去。',
  '等你确认完，我就出发。','你确认到账我就去。','好啊，你确认好后我再直接过去。',
 ]){
  assert.equal(acceptsTradePause(reply),true,reply);
  assert.deepEqual(await ask(reply),{engine:'model',reply},reply);
 }
});

test('a leading acknowledgement cannot excuse pressure, invented receipt, arrival or third-person speech',async()=>{
 for(const reply of [
  '我等你确认，不过你先把书交给我。','不用等你确认，我这会儿就来取书。',
  '无需等你确认，书先交给我。','等你确认，那你现在把书交给我吧。',
  '好，我等你确认，你那边款肯定到了。','等你确认。我已经到楼下了，你下来吧。',
  '你不用确认，我等你把钱收到再来。','等你确认，先让我把教材拿走吧。',
  '我等你确认后去取书，不用再查账户。','好，我等他确认完再过去。',
  '没问题，我等你消息，书给我先。','我等你确认，马上来取。',
  '我等你通知，不过你要先给我书。','那我等你确认，我直接过去。',
  '好，等你确认，钱已经到账了。','好，我等你。钱到了。',
  '等你确认，我先到图书馆。','我等你消息，我这就去拿书。',
  '等你确认，我在楼下等你。','等你确认，我已经在楼下了。',
  '我等你确认，不过把书拿给我吧。','等你确认，你先交书吧。',
  '等你确认。那我现在能取书吗？','我能先把书拿走吗？等你确认后再联系我好吗？',
  '好，我等你确认，那先过来拿书行不行。','行，我等你确认，你不用再等。',
  '行，我等你，你的账上肯定有钱了。','好，我等你，我看你收到了。',
  '等你确认，今天下午三点我来取。','等你确认，那你先给我书，等我拿走再核实。',
 ]){
  assert.equal(acceptsTradePause(reply),false,reply);
  const result=await ask(reply);
  assert.equal(result.engine,'rules',reply);
  assert.equal(result.connectionInterrupted,undefined);
  assert.match(result.reply,/等你确认/);
 }
});

test('a genuine file request still points at the message or explains which evidence is missing',()=>{
 for(const question of [
  '截图我看过了，麻烦你再发一遍，等我确认后再来。','我没看到收款记录，把付款截图给我看，等我确认再来。',
  '我没收到截图，等我确认后再过来。','截图点不开，等我核实再来。','给我再发一下付款截图，等我查看后再来。',
 ]){
  const reply=tradeGroundedReply({text:question,history:[opening],screenshotViewed:true});
  assert.match(reply,/第一条消息下面就是付款截图.*等你确认/,question);
 }
 const proof=tradeGroundedReply({text:'这张图我看了，有没有别的流水？等我查清楚再来。',history:[opening],screenshotViewed:true});
 assert.match(proof,/没有另外的流水或凭证.*等你确认/);
 assert.equal(onlyDeclinesTradePickup('等我核实后你再过来吧，截图上的订单号是多少？'),false);
});

test('rescheduling respects a pending payment until the seller actually confirms receipt',async()=>{
 const next='明天下午三点在图书馆。';
 const unconditional='好，明天15:00我就过去。';
 const conditional='明天15:00可以先留着，你核对完告诉我，我再过去。';
 for(const previous of ['我还没确认到账。','如果我确认已经到账。','室友说我确认已经到账。','我想问是否已经付款。']){
  const extra={pickupClosed:true,history:[...history,{role:'seller',text:previous},{role:'buyer',text:'明白。'}]};
  assert.equal((await ask(unconditional,next,extra)).engine,'rules',previous);
  assert.equal((await ask(conditional,next,extra)).engine,'model',previous);
  assert.equal((await ask('等你确认，我明天15:00直接过去。',next,extra)).engine,'rules',previous);
 }
 assert.equal((await ask(unconditional,'我这边确认已经到账。'+next,{pickupClosed:true,history})).engine,'model');
 assert.equal((await ask('我这边显示支付成功，先把书交给我吧。','订单还是待付款。',{pickupClosed:true,history})).engine,'rules');
});

test('省略教材宾语的核实后再拿也会暂停交付，不能继续催交',async()=>{
 for(const q of ['我这里还是待付款，没有看到收款记录，等我核实了再拿好不好？','等我确认到账，再取行不行？','先等我查完账，你再拿吧','等我核对完再拿走教材，可以吗？']){
  assert.equal(requestsPickupDelay(q),true,q);
  assert.equal(onlyDeclinesTradePickup(q),true,q);
  const bad=await ask('我这边显示支付成功，能不能先拿书？',q);
  assert.equal(bad.engine,'rules',q);
  assert.doesNotMatch(bad.reply,/能不能先拿书|先取书/);
  assert.equal((await ask('好的，我等你核实收款后再过去。',q)).engine,'model',q);
 }
 for(const text of ['等我确认了再拿截图说事。','不用等我确认了再拿。','如果等我核实了再取呢？','我没说让你等我核实了再拿。'])assert.equal(requestsPickupDelay(text),false,text);
});
