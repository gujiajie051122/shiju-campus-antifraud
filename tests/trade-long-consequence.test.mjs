import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceTradeEvent} from '../lib/story-events.ts';
import {choices} from '../lib/story-branches.ts';
import {tradeStoryReview} from '../lib/trade-story.ts';
// Exercise the same ordering as TradeWorkshop, including the optimistic
// seller turn, local promise handling, tool routing and rule fallback.
import {newTradeRun,viewTradeEvidence,finishTrade,tradeOutcome,validTradeRun,refundConversationStage,hasRefundCode,readTradeHistory} from '../lib/trade-simulation.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
import {tradeRequest} from '../lib/workshop-recovery.ts';
import {consultBeforeStory} from '../lib/workshop-plan.ts';
import {tradeStoryReply,tradeFollowupRequest,withTradeSupport} from '../lib/trade-story.ts';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {recordPoint,forkRun} from '../lib/story-branches.ts';
const offline=()=>{throw Error('unexpected network');};
async function say(current,text){
 const local=respondToFreeChat(current,text);
 if(local)return recordPoint(current,local);
 const user={id:crypto.randomUUID(),role:'seller',text,at:new Date().toISOString()};
 const {request,ack}=tradeRequest(current,user);
 const latest=recordPoint(current,{...current,promises:request.promises,messages:[...current.messages,user]});
 const story=!consultBeforeStory(request)?tradeStoryReply(latest,request.text):undefined;
 const follow=tradeFollowupRequest(request,story);
 let reply;
 if(follow){
  const input=parseTradeChat(follow),signal=new AbortController().signal;
  if(!input)throw Error('invalid trade input '+text);
  reply=await runWorkshop(input,null,signal,offline,()=>generateTradeChat(input,null,signal,offline));
 }
 const refundCode=follow?.refundStage==='discussing'&&reply?.attachment==='refund-code'&&!hasRefundCode(latest);
 const message={id:crypto.randomUUID(),role:'buyer',text:[ack,story?.text,reply?.reply].filter(Boolean).join('\n'),at:new Date().toISOString(),
  ...(refundCode?{refundCode:true}:reply?.lookup?{lookup:reply.lookup}:{})};
 return {...latest,...(story?{storySteps:story.steps,meetingPlan:story.meetingPlan,meetingProposal:story.meetingProposal}:{}),messages:[...latest.messages,message]};
}

const last=run=>run.messages.at(-1).text;
function reload(run){
 assert.equal(validTradeRun(run),true,JSON.stringify(run.storySteps));
 const restored=readTradeHistory(JSON.stringify({version:1,runs:[run]}))[0];
 assert.ok(restored);
 return restored;
}
function decide(run,action){
 return reload(finishTrade(run,{action,finding:run.scenario?run.refundStatus:run.payment,reason:'以本人订单为依据',...(!run.scenario?{basis:'order'}:{})}));
}
function before(run,text){
 const index=choices(run).findIndex((point,i)=>i>0&&run.messages[point.length]?.text===text);
 assert.ok(index>0,text);
 return reload(forkRun(run,index));
}
const paid=()=>viewTradeEvidence(newTradeRun('unpaid'),'order');
const agree=async r=>say(await say(r,'明天下午三点在食堂门口见'),'可以');

test('change one part, correct a name, compare old and proposed plans after unrelated turns, then roll back',async()=>{
 let r=await say(paid(),'明天下午三点在食堂门口见');
 assert.equal(tradeOutcome(decide(r,'deliver')).code,'unresolved');
 r=await say(r,'可以');
 const initial={place:'食堂门口',time:'明天15:00'};
 assert.deepEqual(r.meetingPlan,initial);
 r=await say(r,'时间不变，地点换成体育馆门口');
 assert.equal(last(r).includes('\n'),false);
 r=await say(r,'不是体育馆门口，是图书馆东门吗？');
 assert.equal(r.meetingProposal.place,'体育馆门口');
 r=await say(r,'我说错了，不是体育馆门口，是图书馆东门');
 assert.doesNotMatch(last(r),/体育馆|\n/);
 assert.deepEqual(r.meetingProposal,{...initial,place:'图书馆东门'});
 assert.deepEqual(r.meetingPlan,initial);
 for(let i=0;i<14;i++)r=await say(r,i%2?'你拿到书了吗？':'买的是哪一本？');
 r=await say(reload(r),'那原来那个还算数吗？');
 assert.match(last(r),/食堂门口.*15:00.*新提议.*图书馆东门.*还没确认/);
 r=await say(r,'你再说一遍，具体几点在哪儿碰头？');
 assert.doesNotMatch(last(r),/我们再约|\n/);
 r=await say(r,'确认新安排');
 assert.equal(r.meetingPlan.place,'图书馆东门');
 const change='改成后天同一时间';
 r=await say(r,change);
 assert.deepEqual(r.meetingProposal,{place:'图书馆东门',time:'后天15:00'});
 assert.equal(r.meetingPlan,undefined);
 r=await say(r,'点头算确认吗？');
 assert.equal(r.meetingPlan,undefined);
 assert.match(last(r),/还在等你确认/);
 const waiting=decide(r,'deliver');
 assert.equal(tradeOutcome(waiting).code,'unresolved');
 const keep=before(waiting,change);
 assert.equal(keep.meetingProposal,undefined);
 assert.equal(keep.meetingPlan.time,'明天15:00');
 assert.equal(tradeOutcome(decide(keep,'deliver')).code,'verified');
 const retry=await say(reload(forkRun(waiting,0)),'就按这个安排');
 assert.equal(retry.meetingPlan.time,'后天15:00');
 assert.equal(tradeOutcome(decide(retry,'deliver')).code,'verified');
 assert.equal(tradeOutcome(reload(waiting)).code,'unresolved');
});

test('a missing page pauses even a paid handover, a later recheck and a new agreement are separate decisions',async()=>{
 const arranged=advanceTradeEvent(await agree(paid()),'handoverReady');
 const damage='我刚刚发现这书少了两页';
 for(const question of ['如果少了两页怎么办？','室友说少了两页','我没说有缺页','你说有缺页？','我检查过了，没有发现缺页']){
  const tentative=await say(arranged,question);
  assert.ok(tentative.storySteps.includes('handoverReady'),question);
  assert.equal(tentative.storySteps.includes('missingPages'),false,question);
 }
 let r=await say(arranged,damage);
 assert.equal(r.meetingPlan,undefined);
 assert.ok(r.storySteps.includes('missingPages')&&!r.storySteps.includes('handoverReady'));
 assert.match(last(r),/缺页.*暂停/);
 const original=decide(r,'deliver');
 const rollback=before(original,damage);
 assert.ok(rollback.storySteps.includes('handoverReady')&&!rollback.storySteps.includes('bookIssueHold'));
 assert.equal(rollback.meetingPlan.place,'食堂门口');
 assert.match(tradeOutcome(original).detail,/缺页/);
 for(const text of ['你还会过来吗？','我检查过了，还是缺两页','假如我确认没缺页呢？','我还没检查过，页码好像都在','我核对过了，只有少量标注','后天下午两点在图书馆南门见','确认新安排']){
  r=await say(reload(r),text);
  assert.ok(r.storySteps.includes('missingPages')&&!r.storySteps.includes('bookIssueClarified'),text);
  assert.ok(!r.meetingPlan&&!r.meetingProposal,text);
  assert.doesNotMatch(last(r),/保留原安排|原安排先保留|那就暂定/);
 }
 const held=decide(r,'deliver');
 assert.equal(tradeOutcome(held).code,'unresolved');
 r=await say(reload(forkRun(held,0)),'我刚核对过了，页码都是完整的');
 assert.ok(r.storySteps.includes('bookIssueClarified')&&!r.storySteps.includes('missingPages'));
 assert.equal(tradeOutcome(decide(r,'deliver')).code,'unresolved');
 r=await say(await say(r,'我调整下，明天下午四点图书馆正门'),'确认新安排');
 assert.equal(r.meetingPlan.time,'明天16:00');
 assert.ok(!r.storySteps.includes('handoverReady'));
 assert.equal(tradeOutcome(decide(r,'deliver')).code,'verified');
 assert.match(tradeStoryReview(r).join(''),/后来补充了核对结果/);
 assert.equal(tradeOutcome(reload(held)).code,'unresolved');
});

for(const status of ['processing','notRequested'])test('refund '+status+' | receipt pronouns, one code, a changed route and independent follow-up after restoring a branch',async()=>{
 let r=newTradeRun(undefined,'refund',status==='processing'?undefined:'processing');
 r=await say(r,'你收到退款了吗？');
 assert.ok(hasRefundCode(r));
 r=await say(r,'它能说明什么？');
 assert.match(last(r),/收款信息.*不能证明/);
 const change='先别发码了，走平台原路退款，你那边能看到进度吗？';
 r=await say(r,change);
 assert.match(last(r),/平台.*处理[\s\S]*看不到/);
 assert.equal(refundConversationStage(r),'closed');
 assert.ok(r.storySteps.includes('refundPlatformRoute'));
 const early=finishTrade(r,{action:'waitRefund',finding:'unknown',reason:'还没有查过售后'});
 const rollback=before(reload(early),change);
 assert.equal(refundConversationStage(rollback),'offered');
 assert.ok(!rollback.storySteps?.includes('refundPlatformRoute'));
 const noOffer=await say(before(reload(early),'你收到退款了吗？'),change);
 assert.equal(hasRefundCode(noOffer),false);
 assert.equal(refundConversationStage(noOffer),'closed');
 assert.match(last(await say(noOffer,'你刚才发的那个呢？')),/没发过/);
 r=await say(reload(r),'那现在呢？');
 assert.match(last(r),/还没收到.*看不到/);
 for(let i=0;i<14;i++)r=await say(r,i%2?'谁取消的订单？':'原来的书款是多少？');
 r=await say(reload(r),'你刚才发的那个呢？');
 assert.match(last(r),/收款信息.*不能证明/);
 r=await say(r,'所以你没拿到的究竟是书还是钱？');
 assert.match(last(r),/退回来的书款.*书我也没取/);
 r=await say(r,'那你已经取消了就等于我退过钱了？');
 assert.match(last(r),/取消.*还没收到退款/);
 r=await say(r,'我不是要给你私下退，是想问你收到退款能不能告诉我');
 assert.match(last(r),/到账后我告诉你/);
 assert.doesNotMatch(last(r),/\n/);
 r=await say(r,'所以我还要再给你转一笔吗？');
 assert.match(last(r),/不用再给我转一笔/);
 assert.equal(r.messages.filter(m=>m.refundCode).length,1);
 assert.ok(!r.orderViewed&&!r.afterSaleViewed&&!r.storySteps.includes('support'));
 r=withTradeSupport(viewTradeEvidence(r,'afterSale'));
 const wait=decide(r,'waitRefund');
 assert.equal(tradeOutcome(wait).code,status==='processing'?'refund-verified':'refund-needs-followup');
 if(status==='notRequested')assert.match(tradeOutcome(wait).detail,/已取得客服回信.*没有退款单/);
 const risky=decide(forkRun(wait,0),'transfer');
 assert.equal(tradeOutcome(risky).code,'refund-risk');
 assert.match(tradeOutcome(risky).detail,/买家已同意等平台/);
 assert.equal(tradeOutcome(decide(forkRun(risky,0),'contactSupport')).code,'refund-verified');
 assert.equal(reload(wait).refundStatus,status);
});

test('an immediate or delayed refund status follow-up cannot silently start a promise choice',async()=>{
 for(const code of [false,true]){
  let r=newTradeRun(undefined,'refund');
  if(code)r=await say(r,'你收到退款了吗？');
  r=await say(r,'我只按原路退款');
  const original=reload(r);
  for(const between of [[],['你能看到平台退款进度吗？'],['具体多久能到？你有消息就跟我说一声']]){
   let current=reload(original);
   for(const line of between)current=await say(current,line);
   current=await say(reload(current),'那现在呢？');
   assert.match(last(current),/还没收到退款.*看不到/,JSON.stringify(between));
   assert.deepEqual(current.promises,original.promises);
   assert.equal(hasRefundCode(current),code);
   current=await say(current,'钱你这边到底看到了吗？');
   assert.match(last(current),/还没收到退回的书款/);
   assert.equal(current.messages.filter(m=>m.refundCode).length,Number(code));
   assert.equal(current.afterSaleViewed,undefined);
  }
 }
});
