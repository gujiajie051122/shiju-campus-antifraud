import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {cancellationMeansRefund,questionsPaymentWait} from '../lib/trade-grounding.ts';
import {tradeStoryReply,tradeFollowupRequest} from '../lib/trade-story.ts';
import {newTradeRun,tradeOpening,refundOpening} from '../lib/trade-simulation.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';

function chat(text,refund=false,extra={}){
 return parseTradeChat({text,screenshotViewed:!refund,...(refund?{scenario:'refund',refundStage:'discussing'}:{pickupClosed:true}),
  history:refund?[{role:'buyer',text:refundOpening}]:[{role:'buyer',text:tradeOpening},
   {role:'seller',text:'我这里还是待付款，等我确认后再约。'},{role:'buyer',text:'好，等你确认后再约。'}],...extra});
}
async function simulate(input,modelReply,localTextOnly=false){
 const signal=new AbortController().signal;
 const config=modelReply?{base:'https://example.invalid',model:'mock',format:'json',key:'test',localTextOnly}:null;
 const send=async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:modelReply})}}]});
 return runWorkshop(input,config,signal,send,()=>generateTradeChat(input,config,signal,send));
}

test('cancellation is distinguished from money received, including after agreeing to a platform refund',async()=>{
 for(const text of ['订单取消就能证明钱已经退给你了吗？','订单取消了，是不是就代表退款到账了？','撤单就等于你收到钱了吗？']){
  const run={...newTradeRun(undefined,'refund'),storySteps:['refundPlatformRoute']};
  assert.equal(respondToFreeChat(run,text),undefined,text);
  const input=chat(text,true,{refundStage:'closed'});
  const request=tradeFollowupRequest(input,tradeStoryReply(run,text));
  assert.equal(request?.text,text);
  for(const turn of [request,chat(text,true),chat(text,true,{refundStage:'offered'})]){
   const result=await simulate(turn);
   assert.match(result.reply,/取消.*还没收到退款/,text);
   assert.doesNotMatch(result.reply,/附件|凭证|收款码|私下/);
   assert.equal(result.attachment,undefined);
  }
 }
});

test('a request for cancellation proof is still a material request',async()=>{
 for(const text of ['你有取消证明吗？','你能发我取消截图或退款凭证吗？','这张附件能证明你取消并收到退款吗？']){
  assert.equal(cancellationMeansRefund(text),false);
  assert.match((await simulate(chat(text,true))).reply,/没发过附件|没有.*凭证/);
 }
});

test('buyer explains why payment was claimed and collection still waits when the model is unavailable',async()=>{
 for(const text of ['你明明说付了款，怎么现在又答应等我核实了？','既然你说支付成功了，为什么还愿意等我？','怎么又答应等我了？']){
  const result=await simulate(chat(text));
  assert.match(result.reply,/付款提示|支付成功/);
  assert.match(result.reply,/看不到/);
  assert.match(result.reply,/等你/);
  assert.doesNotMatch(result.reply,/先拿书|看到你的订单/);
 }
});

test('the model may express the distinction naturally, but cannot claim seller receipt or merely repeat the wait',async()=>{
 const question=chat('你明明说付了钱，怎么又愿意等我核实？');
 const reply='我这边看到支付成功，但看不到你是否收到钱，所以先等你确认。';
 assert.equal((await simulate(question,reply)).engine,'model');
 for(const unsafe of ['等你确认后再说。','付款成功，你肯定收到钱了，我等你确认。','截图里说支付成功，你收款成功了，等你核实。']){
  const result=await simulate(question,unsafe);
  assert.equal(result.engine,'rules');
  assert.match(result.reply,/看不到/);
 }
 assert.equal(questionsPaymentWait(chat('你今天能等我确认了再约吗？')),false);
 assert.equal(questionsPaymentWait(chat('不是问付款，我问你能等我到几点？')),false);
});

test('local text replies address the other participant directly without claiming a successful refund',async()=>{
 const waiting=await simulate(chat('你刚才还说付了款，现在为什么愿意等我确认？'),'我看到的只是付款提示，没看到对方实际收款，所以等对方确认后再约。',true);
 assert.equal(waiting.engine,'model');
 assert.doesNotMatch(waiting.reply,/卖家|对方/);
 assert.match(waiting.reply,/等你确认/);
 const refund=await simulate(chat('我只会等平台处理，不会私下退款。',true,{refundStage:'closed'}),'我这里还没收到退款，但卖家说会等平台处理。',true);
 assert.equal(refund.engine,'model');
 assert.match(refund.reply,/但你说/);
});
