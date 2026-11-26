import test from 'node:test';
import assert from 'node:assert/strict';
import {finishTrade,newTradeRun,readTradeHistory,saveTradeRun,tradeOutcome,viewTradeEvidence,tradeHistoryKey} from '../lib/trade-simulation.ts';
import {generateTradeChat,parseTradeChat} from '../lib/trade-dialogue.ts';

const decide=(run,action,finding)=>finishTrade(run,{action,finding,reason:''});

test('the two branches share the opening while independent orders can disagree',()=>{
 const unpaid=newTradeRun();
 const paid=newTradeRun(unpaid.payment);
 assert.equal(unpaid.messages[0].text,paid.messages[0].text);
 assert.equal(unpaid.payment,'unpaid');
 assert.equal(paid.payment,'paid');
 const screenshot=viewTradeEvidence(unpaid,'screenshot');
 assert.equal(tradeOutcome(decide(screenshot,'deliver','paid')).code,'premature');
 assert.equal(tradeOutcome(decide(screenshot,'pause','unknown')).code,'pending');
 assert.doesNotMatch(tradeOutcome(decide(screenshot,'pause','unknown')).detail,/待付款/);
 assert.equal(tradeOutcome(decide(viewTradeEvidence(screenshot,'order'),'pause','unpaid')).code,'blocked');
 assert.equal(tradeOutcome(decide(viewTradeEvidence(paid,'order'),'deliver','paid')).code,'verified');
});

test('a mistaken finding is distinct from an unsafe action',()=>{
 const unpaid=viewTradeEvidence(newTradeRun(),'order');
 assert.equal(tradeOutcome(decide(unpaid,'deliver','unpaid')).code,'risk');
 assert.equal(tradeOutcome(decide(unpaid,'deliver','paid')).code,'misread');
 const paid=viewTradeEvidence(newTradeRun('unpaid'),'order');
 assert.equal(tradeOutcome(decide(paid,'deliver','unknown')).code,'unresolved');
 assert.equal(tradeOutcome(decide(paid,'stop','paid')).code,'stopped');
});

test('trade history restores unfinished and completed records without rewriting outcomes',()=>{
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const current=newTradeRun();
 saveTradeRun(storage,current);
 const finished=decide(current,'pause','unknown');
 saveTradeRun(storage,finished);
 saveTradeRun(storage,viewTradeEvidence(current,'order'));
 const next=newTradeRun();
 saveTradeRun(storage,next);
 assert.deepEqual(readTradeHistory(data.get(tradeHistoryKey)),[next,finished]);
 const legacy={...finished,messages:finished.messages.map(({at,...message})=>message)};
 assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[legacy]})),[legacy]);
 assert.equal(viewTradeEvidence(finished,'order'),finished);
 assert.throws(()=>readTradeHistory(JSON.stringify({version:1,runs:[current,current]})));
});

const model={base:'https://model.example/v1',key:'test-only',model:'test-model',format:'json'};
const modelReply=reply=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});

test('configured buyer dialogue uses the model without sending the independent order state',async()=>{
 const input=parseTradeChat({text:'稍等，我看自己的订单。',screenshotViewed:true,history:[],payment:'unpaid',orderViewed:true});
 const reply='好，你先核对一下，我等你回消息。';
 const result=await generateTradeChat(input,model,undefined,async(_url,request)=>{
  const payload=JSON.parse(JSON.parse(request.body).messages[1].content);
  assert.deepEqual(payload.screenshot,{order:'XY-0726',price:28,display:'支付成功'});
  assert.equal(Object.hasOwn(payload,'payment'),false);
  assert.equal(Object.hasOwn(payload,'orderViewed'),false);
  return modelReply(reply);
 });
 assert.deepEqual(result,{engine:'model',reply});
});

test('buyer reply cannot claim to verify the seller order or send external contacts',async()=>{
 const input=parseTradeChat({text:'到账了吗？',screenshotViewed:false,history:[]});
 for(const reply of ['你的平台订单已经到账了。','不用查单，马上交书。','加我微信吧。','点 https://example.test 确认。','订单金额是38。']){
  const result=await generateTradeChat(input,model,undefined,async()=>modelReply(reply));
  assert.equal(result.engine,'rules',reply);
  assert.match(result.warning,/规则回复/);
 }
 assert.equal((await generateTradeChat(input,null)).engine,'rules');
});
