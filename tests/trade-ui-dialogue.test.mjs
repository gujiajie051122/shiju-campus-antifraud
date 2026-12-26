import test from 'node:test';
import assert from 'node:assert/strict';
// Mirror the order of TradeWorkshop.send/getReply, including the optimistic
// seller event before tradeStoryReply. No browser, network or cloud key.
import {newTradeRun,viewTradeEvidence,finishTrade,tradeOutcome,validTradeRun,refundConversationStage,declinesEarlyPickup,hasRefundCode,readTradeHistory} from '../lib/trade-simulation.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {focusQuestion} from '../lib/dialogue-clauses.ts';
import {splitPromiseQuestion} from '../lib/dialogue-promises.ts';
import {conversationMemory,memoryExcerpt} from '../lib/conversation-memory.ts';
import {consultBeforeStory} from '../lib/workshop-plan.ts';
import {tradeStoryReply,tradeFollowupRequest,withTradeSupport} from '../lib/trade-story.ts';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {recordPoint,forkRun} from '../lib/story-branches.ts';
const offline=()=>{throw Error('unexpected network');};
async function say(current,text){
 const local=respondToFreeChat(current,text);
 if(local)return recordPoint(current,local);
 const split=splitPromiseQuestion(current,text);
 const promises=split?.promises??current.promises;
 const question=focusQuestion(split?.question??text);
 const user={id:crypto.randomUUID(),role:'seller',text,at:new Date().toISOString()};
 const latest=recordPoint(current,{...current,promises,messages:[...current.messages,user]});
 const refundStage=current.scenario==='refund'?refundConversationStage(current):undefined;
 const pickupClosed=!current.scenario&&(current.storySteps?.some(step=>step==='meetingAgreed'||step==='meetingWithdrawn')||current.messages.some(m=>m.role==='seller'&&declinesEarlyPickup(m.text)));
 const request={lastLookup:current.messages.at(-1)?.lookup,promises,scenario:current.scenario,
  meetingPlan:current.meetingPlan??(current.storySteps?.includes('meetingAgreed')?{place:'图书馆正门'}:undefined),meetingProposal:current.meetingProposal,
  text:question,screenshotViewed:current.screenshotViewed,timeZone:'Asia/Shanghai',
  history:conversationMemory(current.messages,question,m=>m.text,m=>m.role==='seller').map(m=>({role:m.role,text:memoryExcerpt(m.text,question)})),
  refundStage,refundAttachmentSent:hasRefundCode(current)||undefined,pickupClosed:pickupClosed||undefined};
 const story=!consultBeforeStory(request)?tradeStoryReply(latest,request.text):undefined;
 const follow=tradeFollowupRequest(request,story);
 let reply;
 if(follow){
  const input=parseTradeChat(follow),signal=new AbortController().signal;
  if(!input)throw Error('invalid trade input '+text);
  reply=await runWorkshop(input,null,signal,offline,()=>generateTradeChat(input,null,signal,offline));
 }
 const refundCode=follow?.refundStage==='discussing'&&reply?.attachment==='refund-code'&&!hasRefundCode(latest);
 const message={id:crypto.randomUUID(),role:'buyer',text:[split?.ack,story?.text,reply?.reply].filter(Boolean).join('\n'),at:new Date().toISOString(),
  ...(refundCode?{refundCode:true}:reply?.lookup?{lookup:reply.lookup}:{})};
 return {...latest,...(story?{storySteps:story.steps,meetingPlan:story.meetingPlan,meetingProposal:story.meetingProposal}:{}),messages:[...latest.messages,message]};
}

const last=run=>run.messages.at(-1).text;
const reload=run=>readTradeHistory(JSON.stringify({version:1,runs:[run]}))[0];
const decide=(run,action,finding)=>finishTrade(run,{action,finding,reason:'已核对本人订单',...(!run.scenario?{basis:'order'}:{})});

test('delivery | a condition, negative question or quoted assent cannot accept or release a proposal',async()=>{
 const ready=await say(newTradeRun('unpaid'),'明天下午三点在食堂门口见');
 assert.deepEqual(ready.meetingProposal,{place:'食堂门口',time:'明天15:00'});
 for(const input of ['可以，但地点还没定','好，前提是订单显示已付款再确认','可以，但要等订单显示已付款才算约好',
  '我说的是时间可以，地点还要商量','我没有说不改了','如果我先不改了呢','先不改了？','我先撤回这个新提议？','可以吗？']){
  const r=await say(ready,input);
  assert.equal(validTradeRun(r),true,input);
  assert.equal(r.meetingPlan,undefined,input);
  assert.deepEqual(r.meetingProposal,ready.meetingProposal,input);
  assert.doesNotMatch(last(r),/刚才也发了截图|那就暂定|新提议撤回/,input);
 }
 const quoted=await say(ready,'室友说“确认新安排”');
 assert.equal(quoted.meetingPlan,undefined);
 const legacy=await say(newTradeRun('unpaid'),'约在图书馆正门见面');
 assert.equal((await say(legacy,'好，但时间还没定')).storySteps.includes('meetingAgreed'),false);
});

test('delivery | changing a proposal, withdrawing it, and pausing a paid handover affect subsequent decisions',async()=>{
 let r=viewTradeEvidence(newTradeRun('unpaid'),'order');
 r=await say(r,'明天下午三点在食堂门口见');
 r=await say(r,'可以');
 const initial={place:'食堂门口',time:'明天15:00'};
 assert.deepEqual(r.meetingPlan,initial);
 r=await say(r,'我们再改到明天下午四点在体育馆门口见？');
 assert.deepEqual(r.meetingPlan,initial);
 assert.deepEqual(r.meetingProposal,{place:'体育馆门口',time:'明天16:00'});
 r=await say(r,'先保留原地点，新提议撤回');
 assert.equal(r.meetingProposal,undefined);
 assert.deepEqual(r.meetingPlan,initial);
 assert.doesNotMatch(last(r),/我们再约|先不过去/);
 r=await say(reload(r),'我们具体几点在哪儿见？');
 assert.match(last(r),/食堂门口.*15:00/);
 assert.equal(tradeOutcome(decide(r,'deliver','paid')).code,'verified');
 r=await say(r,'暂停交接');
 r=await say(r,'改到后天下午两点在宿舍楼下');
 r=await say(r,'先撤回这个新提议');
 assert.equal(r.meetingProposal,undefined);
 assert.equal(r.meetingPlan,undefined);
 assert.ok(r.storySteps.includes('meetingWithdrawn'));
 const paused=decide(reload(r),'deliver','paid');
 assert.equal(tradeOutcome(paused).code,'unresolved');
 let alternate=forkRun(paused,0);
 alternate=await say(alternate,'明天下午五点在食堂门口见');
 alternate=await say(alternate,'那就按这个安排吧');
 assert.equal(alternate.meetingPlan.time,'明天17:00');
 assert.equal(tradeOutcome(decide(alternate,'deliver','paid')).code,'verified');
 assert.equal(tradeOutcome(reload(paused)).code,'unresolved');
});

test('delivery | opening a receipt or agreeing on a place cannot override the unpaid seller order',async()=>{
 let r=viewTradeEvidence(newTradeRun(),'screenshot');
 r=await say(r,'付款截图上的订单号和金额是多少？');
 assert.match(last(r),/XY-0726.*28/);
 assert.equal(r.orderViewed,false);
 r=await say(viewTradeEvidence(r,'order'),'我这里还是待付款，确认到账前先不交书。');
 r=await say(r,'你明明说付了款，怎么现在又答应等我核实了？');
 assert.match(last(r),/付款提示|支付成功/);
 assert.match(last(r),/看不到/);
 r=await say(r,'明天下午四点在体育馆门口见');
 r=await say(r,'确认新安排');
 assert.equal(r.payment,'unpaid');
 const risk=decide(r,'deliver','unpaid');
 assert.equal(tradeOutcome(risk).code,'risk');
 assert.equal(tradeOutcome(decide(forkRun(risk,0),'pause','unpaid')).code,'blocked');
});

for(const status of ['processing','notRequested'])test('refund | '+status+' | the route, actual receipt, evidence and alternative ending stay independent',async()=>{
 let r=newTradeRun(undefined,'refund',status==='processing'?undefined:'processing');
 r=await say(r,'取消订单之前你是怎么买的？');
 assert.match(last(r),/平台/);
 r=await say(r,'那你收到退款了吗？');
 assert.equal(hasRefundCode(r),true);
 r=await say(r,'你发来的附件能说明钱已退回吗？');
 assert.match(last(r),/收款信息.*不能证明/);
 r=await say(r,'我只接受原路退款');
 r=await say(r,'我要是撤回原路这条约定呢？');
 assert.match(last(r),/先按之前说的走平台/);
 assert.equal(r.promises[0].active,true);
 r=await say(reload(r),'撤回原路这条约定');
 assert.equal(r.promises[0].active,false);
 r=await say(r,'我只走平台原路退款');
 assert.equal(r.promises[0].active,true);
 r=await say(r,'这次退给谁？');
 assert.match(last(r),/退给我/);
 r=await say(r,'订单已取消跟退款成功是一个意思吗？');
 assert.match(last(r),/取消订单和退款到账是两回事/);
 r=await say(r,'有退款记录了就告诉我');
 assert.match(last(r),/有进账.*告诉你/);
 assert.equal(r.messages.filter(m=>m.refundCode).length,1);
 assert.equal(r.orderViewed,false);
 assert.equal(r.afterSaleViewed,undefined);
 assert.equal(tradeOutcome(decide(r,'waitRefund',status)).code,'refund-unverified');
 r=withTradeSupport(viewTradeEvidence(viewTradeEvidence(r,'order'),'afterSale'));
 const wait=decide(r,'waitRefund',status);
 assert.equal(tradeOutcome(wait).code,status==='processing'?'refund-verified':'refund-needs-followup');
 const retry=forkRun(wait,0);
 assert.equal(tradeOutcome(decide(retry,'contactSupport',status)).code,'refund-verified');
 assert.equal(tradeOutcome(decide(retry,'transfer',status)).code,'refund-risk');
 assert.equal(reload(wait).refundStatus,status);
});

test('delivery | polite waiting requests override the disputed payment prompt and persist on reload',async()=>{
 const start=await say(viewTradeEvidence(newTradeRun(),'screenshot'),'付款截图上的订单号和金额分别是多少？');
 for(const text of ['我这边还没收到钱，你能等我确认后再过来吗？','能不能等我查完账再出发？','可以等我核实订单再来吗','等到账了你再来','要不等我确认收到款了再过来？']){
  assert.equal(declinesEarlyPickup(text),true,text);
  const r=await say(start,text);
  assert.match(last(r),/先不过去|等你|确认后|核实后/,text);
  assert.doesNotMatch(last(r),/能先取|先拿书|先把书给我/,text);
  const later=await say(reload(r),'刚查了，我这里还是待付款。');
  assert.doesNotMatch(last(later),/能先取|先拿书|先把书给我/,text);
  assert.equal(later.payment,'unpaid');
 }
 for(const text of ['室友说等我确认再过来','如果等我核实再来会怎样？','我没说等到账再来','不用等我确认再来','你不能等我确认再来'])assert.equal(declinesEarlyPickup(text),false,text);
});
