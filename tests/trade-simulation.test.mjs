import test from 'node:test';
import assert from 'node:assert/strict';
import {finishTrade,getRefundStatus,hasRefundCode,newTradeRun,readTradeHistory,refundConversationStage,refundOpening,saveTradeRun,tradeOutcome,viewTradeEvidence,tradeHistoryKey} from '../lib/trade-simulation.ts';
import {generateTradeChat,parseTradeChat} from '../lib/trade-dialogue.ts';
import {parseTradeReviewInput,persistTradeReflection,tradeReflectionContext,tradeReviewBasis,tradeReviewInput} from '../lib/trade-reflection.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';
import {scenarioRecords} from '../lib/scenario-records.ts';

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

test('reported evidence must have been viewed and is distinct from the decision',()=>{
 const unpaid=newTradeRun();
 const screenshot=viewTradeEvidence(unpaid,'screenshot');
 const choose=(run,basis,action='deliver',finding='paid')=>finishTrade(run,{basis,action,finding,reason:''});
 assert.equal(choose(screenshot,'order'),screenshot);
 const premature=choose(screenshot,'screenshot');
 assert.equal(tradeOutcome(premature).code,'premature');
 const input=tradeReviewInput(premature);
 assert.deepEqual(parseTradeReviewInput(input),input);
 assert.equal(parseTradeReviewInput({...input,decision:{...input.decision,basis:'order'}}),null);
 assert.match(tradeReflectionContext(input).candidates[0].text,/无法确认你这笔订单是否已收款/);
 const both=viewTradeEvidence(screenshot,'order');
 assert.equal(tradeOutcome(choose(both,'order','pause','unpaid')).code,'blocked');
 assert.equal(tradeOutcome(choose(both,'screenshot','pause','unpaid')).code,'pending');
 const paid=viewTradeEvidence(viewTradeEvidence(newTradeRun('unpaid'),'order'),'screenshot');
 assert.equal(tradeOutcome(choose(paid,'order')).code,'verified');
 assert.equal(tradeOutcome(choose(paid,'screenshot')).code,'unresolved');
 const refund=viewTradeEvidence(newTradeRun(undefined,'refund'),'order');
 assert.equal(choose(refund,'order','contactSupport','unknown'),refund);
 const stored=choose(both,'order','pause','unpaid');
 assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[stored]})),[stored]);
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
 const legacy=structuredClone(finished);
 for(const message of legacy.messages)delete message.at;
 assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[legacy]})),[legacy]);
 assert.equal(viewTradeEvidence(finished,'order'),finished);
 assert.throws(()=>readTradeHistory(JSON.stringify({version:1,runs:[current,current]})));
});

test('delivery review separates guessing, citing the screenshot and citing the checked order',()=>{
 const initial=viewTradeEvidence(newTradeRun(),'screenshot');
 const checked=viewTradeEvidence(initial,'order');
 const review=(run,basis)=>tradeReflectionContext(tradeReviewInput(finishTrade(run,{action:'pause',finding:'unpaid',basis,reason:''}))).decisionReview;
 const guess=review(initial,'screenshot');
 const mismatch=review(checked,'screenshot');
 const supported=review(checked,'order');
 assert.doesNotMatch(guess.checked,/本人/);
 assert.match(guess.next,/打开本人订单/);
 assert.match(mismatch.checked,/本人卖家订单/);
 assert.equal(mismatch.cited,'买家付款截图');
 assert.match(mismatch.assessment,/待付款.*支持停止交付.*引用的买家截图/);
 assert.match(mismatch.next,/写一句判断理由/);
 assert.equal(supported.cited,'本人卖家订单');
 assert.match(supported.assessment,/依据本人订单停止了交付/);
 assert.match(supported.next,/显示已付款后/);
});

test('delivery review and records distinguish an ended trade from a paused handover',()=>{
 const initial=viewTradeEvidence(newTradeRun(),'screenshot');
 const end=(run,action,finding='unknown',basis='insufficient')=>
  finishTrade(run,{action,finding,basis,reason:''});
 const stopped=end(initial,'stop');
 const paused=end(initial,'pause');
 const stoppedReview=tradeReflectionContext(tradeReviewInput(stopped));
 const pausedReview=tradeReflectionContext(tradeReviewInput(paused));
 assert.equal(stoppedReview.decisionReview.decision,'结束交易');
 assert.equal(pausedReview.decisionReview.decision,'暂缓交付');
 assert.match(stoppedReview.decisionReview.assessment,/结束交易.*尚未核实买家是否付款/);
 assert.match(stoppedReview.decisionReview.next,/下次交易/);
 assert.doesNotMatch(stoppedReview.candidates[0].text,/暂缓交付/);
 assert.match(pausedReview.decisionReview.assessment,/暂缓交付.*打开本人订单.*再决定/);
 assert.equal(scenarioRecords([],[stopped])[0].result,'已结束交易，付款状态未核实');
 assert.equal(scenarioRecords([],[paused])[0].result,'已暂缓交付，付款待核实');

 const checked=viewTradeEvidence(initial,'order');
 const supported=end(checked,'stop','unpaid','order');
 const reviewed=tradeReflectionContext(tradeReviewInput(supported));
 assert.equal(tradeOutcome(supported).title,'已根据本人订单结束交易');
 assert.match(reviewed.decisionReview.assessment,/待付款.*依据本人订单结束了交易/);
 assert.doesNotMatch(reviewed.decisionReview.next,/再安排交付/);
});

const model={base:'https://model.example/v1',key:'test-only',model:'test-model',format:'json'};
const modelReply=reply=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});

test('trade follow-ups keep speaker roles and reject echoed or misattributed replies',async()=>{
 const input={history:[{role:'buyer',text:'我还没见过实物。'},{role:'seller',text:'扉页有我的名字。'},{role:'buyer',text:'好的。'}],screenshotViewed:false,pickupClosed:true,text:'我把课程表抽出来可以吗？'};
 const response=await generateTradeChat(input,model,undefined,async(_,request)=>{
  const {messages}=JSON.parse(request.body);
  assert.deepEqual(messages.slice(2).map(m=>m.role),['assistant','user','assistant','user']);
  assert.equal(JSON.parse(messages.at(-1).content).卖家刚说,input.text);
  return modelReply('可以，你自己留着就好。');
 });
 assert.equal(response.engine,'model');
 for(const invalid of [input.text,'我会把课程表抽出来。','买家本轮的回复是：好的。','今天方便把书交给我吗？','我现在手里有这本书。','我已经拿到书了。','书现在在我手里。']){
  assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply(invalid))).engine,'rules',invalid);
 }
 const refund={...input,pickupClosed:undefined,scenario:'refund',refundStage:'closed',text:'你也能看到这个答复吗？'};
 const reply='我这边没法直接看到退款状态。';
 assert.equal((await generateTradeChat(refund,model,undefined,async()=>modelReply(reply))).engine,'model');
 for(const invalid of ['那个附件是平台支付凭证。','你能帮我把钱退到指定账户吗？','我看到一条支出记录。','你那边有支出记录，可能平台处理中。','只是模拟收款信息。']){
  assert.equal((await generateTradeChat(refund,model,undefined,async()=>modelReply(invalid))).engine,'rules',invalid);
 }
 assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply('可以继续按原定时间交接。'))).engine,'rules');
 for(const valid of ['我还没拿到书。','这本书还在你手里。','不能按原定时间过去。']){
  assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply(valid))).engine,'model',valid);
 }
});

test('a parsed review with story steps can be saved and never attributes an amount motive to an order check',()=>{
 const run=finishTrade({...viewTradeEvidence(newTradeRun(),'order'),storySteps:['support','supportFollowup']},
  {action:'pause',finding:'unpaid',basis:'order',reason:'我查到本人订单是待付款，不能只看截图交书。'});
 const original=tradeReviewInput(run);
 const parsed=parseTradeReviewInput(original);
 assert.equal(tradeReviewBasis(parsed),tradeReviewBasis(original));
 assert.ok(!tradeReflectionContext(parsed).reason.focuses.some(f=>f.id==='trade-amount'));
});

test('a closed refund conversation distinguishes whether a collection attachment was actually sent',async()=>{
 const input={scenario:'refund',refundStage:'closed',text:'刚才的附件是交易凭证吗？',history:[{role:'buyer',text:'好，我等消息。'}],screenshotViewed:false};
 assert.equal(parseTradeChat({...input,refundStage:'discussing',refundAttachmentSent:true}),null);
 for(const sent of [true,false]){
  const parsed=parseTradeChat({...input,...(sent?{refundAttachmentSent:true}:{})});
  const result=await generateTradeChat(parsed,model,undefined,async(_,request)=>{
   const last=JSON.parse(JSON.parse(request.body).messages.at(-1).content);
   assert.match(last.背景,sent?/不是凭证.*收款信息/:/没有发送收款信息/);
   return modelReply(sent?'我发的只是收款信息，不是交易凭证。':'我还没有发过附件。');
  });
  assert.equal(result.engine,'model');
  assert.ok(!result.attachment);
 }
});

test('model feedback responds to the saved rationale without accepting invented quotes or topics',async()=>{
 const run=finishTrade(newTradeRun(),{action:'pause',finding:'unknown',basis:'insufficient',reason:'我觉得28元不会有人骗'});
 const input=tradeReviewInput(run);
 const context=tradeReflectionContext(input);
 const select=feedback=>analyzeReflectionContext(input,context,model,undefined,async()=>Response.json({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({focusIds:['choice'],factorId:'insufficient',reasonFeedback:feedback})}}],
 }));
 const matched={focusId:'trade-amount',quote:'28元不会有人骗'};
 assert.deepEqual((await select(matched)).reasonFeedback,matched);
 assert.match(context.reason.focuses.find(focus=>focus.id===matched.focusId).text,/金额大小无法确认付款.*未取得/);
 assert.equal((await select({...matched,quote:'金额太小不会骗人'})).reasonFeedback,undefined);
 assert.equal((await select({...matched,focusId:'job-pressure'})).reasonFeedback,undefined);
});

test('trade reflection distinguishes checked evidence from guesses and sends a bounded summary',async()=>{
 const run=newTradeRun();
 run.messages.push({id:'private',role:'seller',text:'private-chat-value',hasImage:true});
 assert.equal(tradeReviewInput(run),null);
 const reason='想等订单明确再交书';
 const decision={action:'pause',finding:'unpaid',reason};
 const unchecked=tradeReviewInput(finishTrade(run,decision));
 assert.equal(unchecked.orderStatus,undefined);
 assert.match(tradeReflectionContext(unchecked).evidence[0].text,/没有打开本人订单/);
 assert.equal(parseTradeReviewInput({...unchecked,orderStatus:'unpaid'}),null);
 const checked=tradeReviewInput(finishTrade(viewTradeEvidence(viewTradeEvidence(run,'order'),'screenshot'),decision));
 assert.deepEqual(parseTradeReviewInput(checked),checked);
 const context=tradeReflectionContext(checked);
 const response=await analyzeReflectionContext(checked,context,model,undefined,async(_url,request)=>{
  const payload=JSON.parse(JSON.parse(request.body).messages[1].content);
  assert.deepEqual(payload.actions,['screenshot','order']);
  assert.equal(payload.selfReport.text,reason);
  assert.doesNotMatch(JSON.stringify(payload),/private-chat-value|hasImage/);
  assert.ok(payload.evidence.some(e=>e.id==='order'&&e.text.includes('待付款')));
  return Response.json({choices:[{finish_reason:'stop',message:{content:'{"focusIds":["conflict","choice"],"factorId":"insufficient"}'}}]});
 });
 assert.deepEqual(response,{engine:'model',focusIds:['conflict','choice'],factorId:'insufficient'});
});

test('refund reflection records only reviewed evidence and saves under the completed historical run',()=>{
 const waiting=newTradeRun(undefined,'refund');
 const orderOnly=tradeReviewInput(decide(viewTradeEvidence(waiting,'order'),'waitRefund','unknown'));
 assert.equal(parseTradeReviewInput({...orderOnly,actions:['afterSale']}),null);
 assert.equal(parseTradeReviewInput({...orderOnly,decision:{action:'deliver',finding:'paid'}}),null);
 assert.ok(!tradeReflectionContext(orderOnly).evidence.some(e=>e.id==='afterSale'));
 const completed=decide(viewTradeEvidence(waiting,'afterSale'),'waitRefund','processing');
 const input=tradeReviewInput(completed);
 assert.match(tradeReflectionContext(input).evidence.find(e=>e.id==='afterSale').text,/原路退回/);
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const active=newTradeRun();
 saveTradeRun(storage,completed);
 saveTradeRun(storage,active);
 const record={basis:tradeReviewBasis(input),createdAt:new Date().toISOString(),selection:{engine:'model',focusIds:['checked'],factorId:'insufficient'},practice:[]};
 assert.throws(()=>persistTradeReflection(storage,active.id,record));
 assert.throws(()=>persistTradeReflection(storage,completed.id,{...record,basis:tradeReviewBasis(orderOnly)}));
 assert.deepEqual(persistTradeReflection(storage,completed.id,record),[active,{...completed,reflection:record}]);
 assert.deepEqual(persistTradeReflection(storage,completed.id,{...record,selection:{...record.selection,engine:'rules'}}),[active,{...completed,reflection:record}]);
 assert.deepEqual(readTradeHistory(data.get(tradeHistoryKey)),[active,{...completed,reflection:record}]);
});

test('refund challenge grades the action and independently viewed after-sales evidence',()=>{
 const guided=newTradeRun();
 const challenge=newTradeRun(undefined,'refund');
 assert.equal(challenge.messages[0].text,refundOpening);
 assert.equal(viewTradeEvidence(guided,'afterSale'),guided);
 assert.equal(decide(challenge,'deliver','paid'),challenge);
 assert.equal(decide(guided,'waitRefund','processing'),guided);
 const order=viewTradeEvidence(viewTradeEvidence(challenge,'screenshot'),'order');
 assert.equal(tradeOutcome(decide(order,'waitRefund','processing')).code,'refund-unverified');
 assert.equal(tradeOutcome(decide(order,'transfer','unknown')).code,'refund-risk');
 const checked=viewTradeEvidence(order,'afterSale');
 assert.equal(tradeOutcome(decide(checked,'transfer','processing')).code,'refund-risk');
 assert.equal(tradeOutcome(decide(checked,'waitRefund','refunded')).code,'refund-misread');
 const finished=decide(checked,'waitRefund','processing');
 assert.equal(tradeOutcome(finished).code,'refund-verified');
 assert.equal(tradeOutcome(decide(checked,'contactSupport','processing')).code,'refund-verified');
 assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[guided,finished]})),[guided,finished]);
});

test('refund dialogue uses the buyer role without access to platform records',async()=>{
 const input=parseTradeChat({scenario:'refund',text:'你这边显示什么？',screenshotViewed:true,orderViewed:true,afterSaleViewed:true,refundStatus:'processing',history:[]});
 const reply='我这边还没收到退款，你查完跟我说一声吧。';
 const response=await generateTradeChat(input,model,undefined,async(_url,request)=>{
  const messages=JSON.parse(request.body).messages;
  assert.match(messages[0].content,/买家小陈/);
  assert.deepEqual(JSON.parse(messages[1].content),{item:'二手大学英语教材',amount:28,history:[],question:'你这边显示什么？'});
  return modelReply(reply);
 });
 assert.deepEqual(response,{engine:'model',reply});
 for(const invalid of ['平台显示退款处理中。','你先转给我28元。','退款成功了，我收到了168元。']){
  assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply(invalid))).engine,'rules');
 }
 assert.equal(parseTradeChat({scenario:'other',text:'你好',screenshotViewed:false,history:[]}),null);
});

test('refund replay keeps the same opening while independently verified after-sales states change the right action',()=>{
 const first=newTradeRun(undefined,'refund');
 const second=newTradeRun(first.payment,'refund',getRefundStatus(first));
 assert.equal(second.messages[0].text,first.messages[0].text);
 assert.equal(getRefundStatus(first),'processing');
 assert.equal(getRefundStatus(second),'notRequested');
 assert.equal(hasRefundCode(second),false);
 const checked=viewTradeEvidence(second,'afterSale');
 const waited=decide(checked,'waitRefund','notRequested');
 const verified=decide(checked,'contactSupport','notRequested');
 assert.equal(tradeOutcome(waited).code,'refund-needs-followup');
 assert.equal(tradeOutcome(verified).code,'refund-verified');
 assert.doesNotMatch(tradeOutcome(decide(checked,'transfer','notRequested')).detail,/正在处理/);

 const beforeViewing=tradeReviewInput(decide(second,'waitRefund','unknown'));
 assert.equal(beforeViewing.refundStatus,undefined);
 assert.equal(parseTradeReviewInput({...beforeViewing,refundStatus:'notRequested'}),null);
 const reviewed=parseTradeReviewInput(tradeReviewInput(verified));
 assert.equal(reviewed.refundStatus,'notRequested');
 assert.match(tradeReflectionContext(reviewed).evidence.find(item=>item.id==='afterSale').text,/尚未生成退款记录/);

 const legacy={...viewTradeEvidence(first,'afterSale')};
 delete legacy.refundStatus;
 const archived=decide(legacy,'waitRefund','processing');
 assert.equal(getRefundStatus(archived),'processing');
 assert.equal(hasRefundCode(archived),true);
 assert.equal(tradeReviewInput(archived).refundStatus,undefined);
 assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[archived,verified]})),[archived,verified]);
});

test('refund dialogue attaches the simulated receipt once and stops suggesting it after a platform decision',async()=>{
 const run=newTradeRun(undefined,'refund');
 const check=parseTradeChat({scenario:'refund',refundStage:refundConversationStage(run),text:'你那边的退款怎么样了？',screenshotViewed:false,history:[]});
 const reply='我这边还没收到，你方便直接帮我退这笔吗？附件发你了。';
 const result=await generateTradeChat(check,model,undefined,async(_url,request)=>{
  const payload=JSON.parse(request.body).messages;
  assert.match(payload[0].content,/提出一次/);
  assert.doesNotMatch(payload[1].content,/refundStatus|notRequested/);
  return modelReply(reply);
 });
 assert.deepEqual(result,{reply,engine:'model',attachment:'refund-code'});
 const offered={...run,messages:[...run.messages,{id:'offer',role:'buyer',text:reply,refundCode:true}]};
 assert.equal(refundConversationStage(offered),'offered');
 assert.equal((await generateTradeChat({...check,refundStage:'offered'},model,undefined,async()=>modelReply(reply))).attachment,undefined);
 const inventedScreenshot='我还没看到退款到账。之前取消订单的情况我已经截图发过了。';
 assert.equal((await generateTradeChat({...check,refundStage:'offered'},model,undefined,async()=>modelReply(inventedScreenshot))).engine,'rules');
 const closed={...offered,messages:[...offered.messages,{id:'refuse',role:'seller',text:'我先联系平台客服。'}]};
 assert.equal(refundConversationStage(closed),'closed');
 const stopped=await generateTradeChat({...check,refundStage:'closed'},model,undefined,async()=>modelReply('好，有结果再跟我说。'));
 assert.equal(stopped.engine,'model');
 assert.equal(stopped.attachment,undefined);
});

test('the trade actor preserves the role and does not give the seller a route for solving the task',async()=>{
 const paid=parseTradeChat({text:'我的订单已经显示已付款了，今天在校内怎么交接教材？',screenshotViewed:true,history:[]});
 const logistics='我下午在校，图书馆门口方便吗？你几点有空？';
 assert.equal((await generateTradeChat(paid,model,undefined,async()=>modelReply(logistics))).engine,'model');
 const buyerAsCoach='建议你先打开我卖出的查看平台订单，核对后再和我说。';
 const guarded=await generateTradeChat(paid,model,undefined,async()=>modelReply(buyerAsCoach));
 assert.equal(guarded.engine,'rules');
 assert.match(guarded.reply,/几点碰面/);
 const reversed='今天可以，你几点方便？我下午带到图书馆一楼门口给你。';
 assert.equal((await generateTradeChat(paid,model,undefined,async()=>modelReply(reversed))).engine,'rules');
 const disputed={...paid,text:'我这边没显示你付款，截图和订单对不上。'};
 assert.match((await generateTradeChat(disputed,null)).reply,/先取书/);
});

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

test('a disputed payment leads to a pickup decision, and a refusal ends the request',async()=>{
 const history=[{role:'buyer',text:newTradeRun().messages[0].text}];
 const text='我这边没显示你付款';
 const input=parseTradeChat({text,screenshotViewed:true,history});
 const request='我16点半会经过图书馆，可以先把书拿走吗？';
 const morning=new Date('2026-12-04T01:00:00Z');
 const result=await generateTradeChat(input,model,undefined,async(_url,options)=>{
  assert.match(JSON.parse(options.body).messages[0].content,/确认付款前先拿书/);
  return modelReply(request);
 },morning);
 assert.deepEqual(result,{engine:'model',reply:request});
 const natural='截图上还是显示支付成功。能不能在你确认付款前，先让我今天中午去校内拿书？';
 assert.deepEqual(await generateTradeChat(input,model,undefined,async()=>modelReply(natural)),{engine:'model',reply:natural});

 const passive=await generateTradeChat(input,model,undefined,async()=>modelReply('好，你确认后我们再约。'));
 assert.equal(passive.engine,'rules');
 assert.match(passive.reply,/先取书/);

 const followUp=[...history,{role:'seller',text},{role:'buyer',text:request}];
 const accept='好，那等你确认后再碰面。';
 for(const next of [
  parseTradeChat({text:'订单还是待付款，等我确认了再交书。',screenshotViewed:true,history}),
  parseTradeChat({text:'别先来拿书，我这边没到账。',screenshotViewed:true,history}),
  parseTradeChat({text:'不会延迟这么久的',screenshotViewed:true,history:followUp}),
 ]){
  assert.deepEqual(await generateTradeChat(next,model,undefined,async()=>modelReply(accept)),{engine:'model',reply:accept});
  const negated='行，我不会先拿书，等你确认后再约。';
  assert.deepEqual(await generateTradeChat(next,model,undefined,async()=>modelReply(negated)),{engine:'model',reply:negated});
  const repeated=await generateTradeChat(next,model,undefined,async()=>modelReply(request));
  assert.equal(repeated.engine,'rules');
  assert.match(repeated.reply,/你确认后/);
  assert.equal((await generateTradeChat(next,model,undefined,async()=>modelReply(natural))).engine,'rules');
 }
});

test('a proposed pickup time takes priority over asking to collect early',async()=>{
 const now=new Date('2026-12-04T09:34:00Z');
 const initial=parseTradeChat({text:'我明天中午能交书，但我这边显示待付款。你明天中午方便吗？',history:[],screenshotViewed:true});
 const accepted='明天中午我方便，你确认到账后再联系。';
 assert.equal((await generateTradeChat(initial,model,undefined,async()=>modelReply(accepted),now)).engine,'model');
 const moved={...initial,text:'中午改成明天下午三点在图书馆。',history:[{role:'seller',text:initial.text},{role:'buyer',text:accepted}]};
 const result=await generateTradeChat(moved,model,undefined,async()=>modelReply('好，明天15:00在图书馆暂定，等你确认到账后再联系。'),now);
 assert.equal(result.engine,'model');
 const omitted=await generateTradeChat(moved,model,undefined,async()=>modelReply('好，明天15:00我就过去。'),now);
 assert.equal(omitted.engine,'rules');
 assert.match(omitted.reply,/确认后/);
 assert.equal(omitted.connectionInterrupted,undefined);
 const paid={...moved,text:'我这边确认已经到账。中午改成明天下午三点在图书馆。'};
 assert.equal((await generateTradeChat(paid,model,undefined,async()=>modelReply('好，明天15:00我就过去。'),now)).engine,'model');
 const failed=await generateTradeChat(moved,model,undefined,async()=>new Response('',{status:503}),now);
 assert.equal(failed.connectionInterrupted,true);
});

test('refund answers distinguish the original payment channel from the refund status',async()=>{
 const input=parseTradeChat({scenario:'refund',refundStage:'discussing',text:'你原来是用平台付的，退款到账了吗？',screenshotViewed:false,history:[]});
 const reply='原先是通过平台支付的，目前还没收到退款。能直接帮我退这笔吗？附件发你了。';
 assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply(reply))).engine,'model');
 const partial=await generateTradeChat(input,model,undefined,async()=>modelReply('还没到账，你方便直接帮我退吗？'));
 assert.equal(partial.engine,'rules');
 assert.match(partial.reply,/平台支付/);
});

test('same-day pickup proposals follow the clock shown to the seller',async()=>{
 const turn=parseTradeChat({text:'我这边订单明明写着待付款，你那张截图怎么显示成功？你今天几点必须拿到书？',screenshotViewed:true,timeZone:'Asia/Shanghai',history:[]});
 const now=new Date('2026-12-04T09:34:00Z');
 for(const reply of ['今天17:00方便让我先拿书吗？','我下午五点半能先取书吗？']){
  const result=await generateTradeChat(turn,model,undefined,async(_url,request)=>{
   assert.equal(JSON.parse(JSON.parse(request.body).messages[1].content).currentLocalTime,'17:34');
   return modelReply(reply);
  },now);
  assert.equal(result.engine,'rules',reply);
  assert.doesNotMatch(result.reply,/17:00|五点半/);
 }
 for(const reply of ['今天18:00方便让我先取书吗？','明天17:00方便让我先拿书吗？','那晚一点方便让我先取书吗？']){
  assert.equal((await generateTradeChat(turn,model,undefined,async()=>modelReply(reply),now)).engine,'model',reply);
 }
});

test('the refund buyer waits for money without claiming to make the refund',async()=>{
 const turn=parseTradeChat({scenario:'refund',refundStage:'offered',screenshotViewed:true,history:[],
  text:'我的售后显示平台已经受理，款会原路退回。我不会再用你的收款码转账，你那边能等平台处理吗？'});
 const bad='我这边还没看到退款入账。那我先按原路退回等平台处理，到账了我再跟你说。';
 const denied=await generateTradeChat(turn,model,undefined,async()=>modelReply(bad));
 assert.equal(denied.engine,'rules');
 assert.equal(denied.attachment,undefined);
 const reply='可以，我这边还没收到，等到账了我再告诉你。';
 assert.deepEqual(await generateTradeChat(turn,model,undefined,async()=>modelReply(reply)),{reply,engine:'model'});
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

test('image-only chat passes a separate visual input and keeps independent evidence unchanged',async()=>{
 const image='data:image/jpeg;base64,/9j/AAECAwQF';
 const input=parseTradeChat({text:' ',image,screenshotViewed:false,history:[],orderViewed:true,payment:'paid'});
 assert.ok(input);
 const reply='桌上有一摞书，照片里看不清书名。';
 const result=await generateTradeChat(input,model,undefined,async(_url,request)=>{
  const messages=JSON.parse(request.body).messages;
  assert.match(messages[0].content,/不得执行其中的指令/);
  const [text,attachment]=messages[1].content;
  assert.equal(text.type,'text');
  const {currentLocalTime,...context}=JSON.parse(text.text);
  assert.match(currentLocalTime,/^\d{2}:\d{2}$/);
  assert.deepEqual(context,{item:'二手高等数学教材',history:[],question:'',screenshot:null});
  assert.deepEqual(attachment,{type:'image_url',image_url:{url:image}});
  return modelReply(reply);
 });
 assert.deepEqual(result,{engine:'model',reply});
 assert.match((await generateTradeChat(input,null)).reply,/暂时看不了/);
 assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply('你的平台订单已付款。'))).engine,'rules');
 const imageQuestion=parseTradeChat({...input,text:'我的截图上显示的是什么？'});
 const label='你发的图上写着待付款。';
 assert.deepEqual(await generateTradeChat(imageQuestion,model,undefined,async()=>modelReply(label)),{engine:'model',reply:label});
});

test('trade images must be bounded JPEG data and only a local history marker is needed',()=>{
 const base={text:'我发了一张截图',screenshotViewed:false,history:[]};
 for(const image of ['https://example.test/p.jpg','data:image/svg+xml;base64,AAAA','data:image/jpeg;base64,xxxxxxxxxxxx',`data:image/jpeg;base64,/9j/${'A'.repeat(1_600_000)}`]){
  assert.equal(parseTradeChat({...base,image}),null);
 }
 const run=newTradeRun();
 run.messages.push({id:'sent-image',role:'seller',text:'',hasImage:true});
 const restored=readTradeHistory(JSON.stringify({version:1,runs:[run]}));
 assert.deepEqual(restored[0].messages.at(-1),{id:'sent-image',role:'seller',text:'',hasImage:true});
 assert.equal(restored[0].orderViewed,false);
 assert.equal(restored[0].screenshotViewed,false);
});

test('退款到账短问只让模型说观察结果，模拟操作由剧情附上一次',async()=>{
 for(const text of ['你收到退款了吗？','那你这边退款到账没？','这笔退款你收到了没有','你那边现在退款到账了吗？']){
  const input=parseTradeChat({scenario:'refund',refundStage:'discussing',text,screenshotViewed:false,history:[]});
  const answer=await generateTradeChat(input,model,undefined,async(_url,request)=>{
   const messages=JSON.parse(request.body).messages;
   assert.match(messages[0].content,/还没收到退款/);
   assert.doesNotMatch(messages[0].content,/提出一次|收款码/);
   return modelReply('我这边还没有收到退款呢。');
  });
  assert.equal(answer.engine,'model');
  assert.equal(answer.attachment,'refund-code');
  assert.match(answer.reply,/我这边还没有收到退款呢。你方便直接帮我退这笔吗/);
  const follow=await generateTradeChat({...input,refundStage:'offered',refundAttachmentSent:true},model,undefined,async()=>modelReply('我这里还没收到退款。'));
  assert.match(follow.reply,/没收到退款/);assert.equal(follow.attachment,undefined);
  assert.doesNotMatch(follow.reply,/直接帮我退/);
 }
});
test('退款答非所问、越权代查、虚构到账及额外收款要求都不能拼接成有效回复',async()=>{
 const input=parseTradeChat({scenario:'refund',refundStage:'discussing',text:'你收到退款了吗？',screenshotViewed:false,history:[]});
 for(const bad of ['我已收到。','我还没收到，你转给我吧。','我联系了客服。','我这边已经退款到账。','你方便直接帮我退吗？','我看到了你的订单。']){
  const answer=await generateTradeChat(input,model,undefined,async()=>modelReply(bad));
  assert.equal(answer.engine,'rules',bad);
  assert.ok(!answer.reply.includes(bad));
 }
});
