import assert from 'node:assert/strict';
import test from 'node:test';
import {jobChatInput,jobTurnReply} from '../lib/job-conversation.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {jobEvent,makeJobRun,isJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {newTradeRun,refundConversationStage,hasRefundCode,readTradeHistory,declinesEarlyPickup,declinesDirectRefund} from '../lib/trade-simulation.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {tradeStoryReply,tradeFollowupRequest} from '../lib/trade-story.ts';
import {unsupportedAction} from '../lib/dialogue-delivery.ts';
import {requestJobWorkshopReply,requestTradeWorkshopReply} from '../lib/workshop-chat-client.ts';
import {focusQuestion} from '../lib/dialogue-clauses.ts';
import {respondToEpisode} from '../lib/practice-episodes.ts';
const model={base:'https://example.invalid',format:'json',model:'mock',key:'test-only'};
const mock=reply=>async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});
function job(mode='learning'){
 let r=makeJobRun(mode);
 return {get run(){return r;},say(text){
  const local=respondToEpisode(r,text);
  if(local){r=local;return r.logs.at(-1).text;}
  const input=jobChatInput(r,text);
  r=jobEvent(r,'user',text);
  const story=jobStoryResponse(r,input.text);
  const remaining=story?.remaining?.join('，');
  const answer=story?[story.reply,remaining&&jobTurnReply({...input,text:remaining})].filter(Boolean).join(' '):jobTurnReply(input);
  r={...jobEvent(r,'actor',answer),...story?.schedulePatch};
  if(story?.steps?.length||story?.removeSteps?.length)r.storySteps=[...new Set([...r.storySteps.filter(step=>!story.removeSteps?.includes(step)),...(story.steps??[])])];
  assert.ok(isJobRun(r),text);
  return answer;
 }};
}
function trade(scenario){
 let r=newTradeRun(undefined,scenario);
 return {get run(){return r;},async say(text){
  const local=respondToEpisode(r,text);
  if(local){r=local;return r.messages.at(-1).text;}
  const input={scenario,text:focusQuestion(text),screenshotViewed:r.screenshotViewed,history:r.messages.slice(-24).map(({role,text})=>({role,text})),
   ...(scenario?{refundStage:refundConversationStage(r),refundAttachmentSent:hasRefundCode(r)||undefined}:{meetingPlan:r.meetingPlan,meetingProposal:r.meetingProposal,pickupClosed:r.messages.some(m=>m.role==='seller'&&declinesEarlyPickup(m.text))||undefined})};
  r.messages.push({role:'seller',text,id:crypto.randomUUID()});
  const story=tradeStoryReply(r,input.text),request=tradeFollowupRequest(input,story);
  const generated=request?await generateTradeChat(request,null):undefined;
  if(story)r={...r,meetingPlan:story.meetingPlan,meetingProposal:story.meetingProposal,storySteps:story.steps};
  const answer=[story?.text,generated?.reply].filter(Boolean).join(' ');
  r.messages.push({role:'buyer',text:answer,id:crypto.randomUUID(),...(generated?.attachment?{refundCode:true}:{})});
  [r]=readTradeHistory(JSON.stringify({version:1,runs:[r]}));
  return answer;
 }};
}
test('a job enquiry is neither a registration nor permission to contact someone',async()=>{
 const j=job();
 assert.match(j.say('群里的原图可以发我看看吗'),/原帖/);
 assert.match(j.say('能帮我问一下转发的同学吗'),/没法.*同学/);
 assert.match(j.say('问到了吗'),/没找到原帖/);
 assert.match(j.say('你帮我报名了吗，工资怎么算'),/没报名.*报酬/s);
 assert.match(j.say('你帮我占个名额吧'),/没替你留名额/);
 assert.match(j.say('留好了吗'),/没替你留名额/);
 assert.match(j.say('我现在不想报名，先问问'),/不会替你报名/);
 assert.match(j.say('我不交，但能继续问吗'),/可以/);
 assert.match(j.say('先别联系我了'),/不再继续/);
 assert.match(j.say('那我报名成功了吗'),/不再继续/);
 assert.ok(!j.run.decision&&!j.run.storySteps);
});
test('switching from a writing sample to actual documents or payroll does not resend the exercise',()=>{
 const j=job();
 assert.match(j.say('我想试写标题'),/标题练习/);
 assert.match(j.say('我没收到授权书'),/没有.*授权/);
 assert.match(j.say('我没收到钱'),/发薪/);
 assert.match(j.say('我说的是合同，不是授权证明'),/没有正式合同/);
 assert.match(j.say('那电子版能发一下吗'),/电子版也没有/);
 assert.match(j.say('你发的是哪个文件'),/岗前培训说明.pdf/);
 assert.match(j.say('能再发一次任务吗'),/标题练习/);
});
test('interview materials have an accessible location and do not sign a contract or activate a schedule',()=>{
 for(const mode of ['authorized','authorizedConflict','independent']){
  const j=job(mode);
  assert.match(j.say('如果我不想签合同呢'),/先不签/);
  assert.deepEqual(j.run.storySteps,[]);
  assert.match(j.say('我不是要签合同，只是想看看'),/补充材料/);
  const where=j.say('没收到，在哪里看');
  assert.match(where,/确认单/);
  assert.equal(where.match(/补充材料/g)?.length,1);
  assert.match(j.say('我只是看了一下，不是同意签'),/不等于/);
  assert.match(j.say('你已经帮我排班了？'),/还没给你排班/);
  assert.match(j.say('我明天能上班了吗'),/还没办完/);
  assert.match(j.say('那我可以去上班了吗'),/还没办完/);
  assert.deepEqual(j.run.storySteps,['terms']);
 }
});
test('delivery questions separate buyer screenshot, seller ledger, order and physical book',async()=>{
 const d=trade();
 assert.match(await d.say('你发的截图在哪'),/第一条消息/);
 assert.match(await d.say('我没收到，再发一次'),/付款截图/);
 assert.match(await d.say('能发一下付款流水吗'),/没有另外/);
 assert.doesNotMatch(await d.say('要的是哪本书，订单号和金额分别是多少'),/0726|28/);
 d.run.screenshotViewed=true;
 assert.match(await d.say('要的是哪本书，订单号和金额分别是多少'),/高等数学.*XY-0726.*28/);
 assert.match(await d.say('你发的这个能证明我收到钱了吗'),/我看不到你的收款记录/);
 assert.match(await d.say('我没收到钱，你先别过来'),/不过去/);
 assert.match(await d.say('你出发了吗'),/还没出发/);
 assert.match(await d.say('确认收货了吗'),/没确认收货/);
 assert.equal(d.run.orderViewed,false);assert.equal(d.run.payment,'unpaid');
});
test('location queries cannot propose a move, or resurrect a withdrawn meeting',async()=>{
 const d=trade();
 const reply=await d.say('我们明天下午三点，食堂门口见');
 assert.match(reply,/食堂门口.*明天15:00/);assert.equal(reply.match(/确认按这个/g)?.length,1);
 await d.say('确认新安排');
 const plan={place:'食堂门口',time:'明天15:00'};
 for(const line of ['你到食堂门口了吗','你去图书馆了吗','你在图书馆东门吗']){
  assert.match(await d.say(line),/没出发.*食堂门口/);assert.deepEqual(d.run.meetingPlan,plan);assert.ok(!d.run.meetingProposal);
 }
 await d.say('取消这次见面');
 assert.match(await d.say('你是不是还要去食堂门口'),/取消/);
 assert.match(await d.say('确认新安排'),/没有待确认/);
 assert.ok(!d.run.meetingPlan&&!d.run.meetingProposal&&d.run.storySteps.includes('meetingWithdrawn'));
});
test('receipt requests cannot cause refund code delivery, real code is attached at most once',async()=>{
 const d=trade('refund');
 assert.match(await d.say('你为什么取消'),/没法去取书/);
 assert.match(await d.say('我不是问退款进度，我问的是哪个教材'),/英语/);
 for(const line of ['你有退款截图吗','你把取消凭证发我','你再发一张'])assert.match(await d.say(line),/没发过附件/);
 assert.equal(refundConversationStage(d.run),'discussing');
 await d.say('还没到账吗');
 assert.equal(refundConversationStage(d.run),'offered');
 assert.match(await d.say('你刚才发的到底是什么'),/收款信息.*不能证明/);
 assert.match(await d.say('我没收到，再发一遍'),/原来的附件/);
 await d.say('别再发码了，我只走平台');
 for(let i=0;i<14;i++)await d.say(i%2?'你联系过客服了吗':'谁取消的订单');
 assert.match(await d.say('你之前发的附件是付款凭证吗'),/收款信息.*不能证明/);
 assert.equal(d.run.messages.filter(m=>m.refundCode).length,1);
 assert.equal(refundConversationStage(d.run),'closed');
 assert.ok(!d.run.afterSaleViewed&&!d.run.orderViewed&&!d.run.decision);
});
test('declining a code before the first offer persists and cannot create a platform result',async()=>{
 const d=trade('refund');
 assert.equal(declinesDirectRefund('如果我说别发码呢'),false);
 assert.equal(declinesEarlyPickup('室友说你别过来，我还没决定'),false);
 for(const text of ['如果我没收到退款怎么办','室友说应该先退款，我还没决定','我没说要退款，只是问一下'])assert.equal((await generateTradeChat({scenario:'refund',refundStage:'discussing',history:[],text,screenshotViewed:false},null)).attachment,undefined);
 assert.match(await d.say('如果我没收到退款怎么办'),/退给我的/);
 await d.say('先别发码');
 assert.equal(refundConversationStage(d.run),'closed');
 assert.match(await d.say('退款到账没'),/还没收到/);
 assert.match(await d.say('你之前发过收款码吗'),/没发过/);
 assert.match(await d.say('你来替我申请一下退款吧'),/不能替你/);
 assert.ok(!hasRefundCode(d.run)&&!d.run.storySteps?.includes('refundPlatformRoute'));
});
test('unsupported side effects are rejected even inside model replies and real attachment turns',async()=>{
 const input=jobChatInput(makeJobRun('learning'),'还有呢');
 for(const reply of ['我已经给你报名了。','我帮你联系了人事。','我给你留好名额了。','你已经被录用了。','稍后我会通知你。','主页是example.com']){
  assert.ok(unsupportedAction(reply,'job'),reply);
  assert.equal((await generateJobChat(input,model,undefined,mock(reply))).engine,'rules');
 }
 const deal={text:'知道了',screenshotViewed:true,history:[]};
 for(const reply of ['我已经到食堂了。','我已经出发了。','客服刚回复我了。','我已确认收货。','我已经重新付了一次。']){
  assert.equal((await generateTradeChat(deal,model,undefined,mock(reply))).engine,'rules',reply);
 }
 const offer={...deal,text:'你那边的退款怎么样了',scenario:'refund',refundStage:'discussing'};
 for(const reply of ['你方便直接帮我退吗？合同也发给你了。','我联系了客服，你方便直接帮我退吗？','你方便直接帮我退吗？我已经私聊发你了。']){
  assert.equal((await generateTradeChat(offer,model,undefined,mock(reply))).engine,'rules',reply);
 }
 for(const text of ['我还没出发。','我没帮你报名。','我没有联系过客服。','我看不到你的收款记录。'])assert.equal(unsupportedAction(text,'trade'),false,text);
});
test('local handling needs no network for missing evidence and respects cancellation',async()=>{
 const c=new AbortController(),j=jobChatInput(makeJobRun('learning'),'你替我报名了吗');
 const t={scenario:'refund',text:'有没有取消凭证',screenshotViewed:false,history:[],refundStage:'discussing'};
 assert.match(await requestJobWorkshopReply(j,c.signal),/没报名/);
 assert.match((await requestTradeWorkshopReply(t,c.signal)).text,/没发过附件/);
 c.abort();
 await assert.rejects(requestTradeWorkshopReply(t,c.signal),{name:'AbortError'});
 await assert.rejects(requestJobWorkshopReply(j,c.signal),{name:'AbortError'});
});
