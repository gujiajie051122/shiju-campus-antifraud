import test from 'node:test';
import assert from 'node:assert/strict';
import {finishTrade,getRefundStatus,hasRefundCode,newTradeRun,readTradeHistory,refundConversationStage,refundOpening,saveTradeRun,tradeOutcome,viewTradeEvidence,tradeHistoryKey} from '../lib/trade-simulation.ts';
import {generateTradeChat,parseTradeChat} from '../lib/trade-dialogue.ts';
import {parseTradeReviewInput,persistTradeReflection,tradeReflectionContext,tradeReviewBasis,tradeReviewInput} from '../lib/trade-reflection.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';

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

 const {refundStatus,...legacy}=viewTradeEvidence(first,'afterSale');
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
 const result=await generateTradeChat(input,model,undefined,async(_url,options)=>{
  assert.match(JSON.parse(options.body).messages[0].content,/确认付款前先拿书/);
  return modelReply(request);
 });
 assert.deepEqual(result,{engine:'model',reply:request});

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
  const repeated=await generateTradeChat(next,model,undefined,async()=>modelReply(request));
  assert.equal(repeated.engine,'rules');
  assert.match(repeated.reply,/你确认后/);
 }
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
  assert.deepEqual(JSON.parse(text.text),{item:'二手高等数学教材',history:[],question:'',screenshot:null});
  assert.deepEqual(attachment,{type:'image_url',image_url:{url:image}});
  return modelReply(reply);
 });
 assert.deepEqual(result,{engine:'model',reply});
 assert.match((await generateTradeChat(input,null)).reply,/暂时看不了/);
 assert.equal((await generateTradeChat(input,model,undefined,async()=>modelReply('你的平台订单已付款。'))).engine,'rules');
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
