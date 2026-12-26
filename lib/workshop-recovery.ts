import {paymentTraceOf} from './trade-payment-trace.ts';
import {jobChatInput} from './job-conversation.ts';
import {restoreJobApplication} from './job-story.ts';
import type {JobRun} from './job-workshop.ts';
import type {TradeChat} from './trade-dialogue.ts';
import {declinesEarlyPickup,refundConversationStage,hasRefundCode,type TradeRun,type TradeMessage} from './trade-simulation.ts';
import {splitPromiseQuestion,validPromises} from './dialogue-promises.ts';
import {conversationMemory,memoryExcerpt} from './conversation-memory.ts';
import {focusQuestion} from './dialogue-clauses.ts';

// A combined message may already have applied a condition when saved. Use
// the point just before that message for the acknowledgement on retry.
function priorPromises(run:JobRun|TradeRun,index:number){
 const point=Array.isArray(run.branch?.points)?run.branch.points.findLast(p=>p?.length===index&&typeof p.label==='string'&&p.label.startsWith('回复「')):undefined;
 if(!point?.state)return run.promises;
 const previous=point.state.promises;
 const scene='logs' in run?run.mode==='learning'?'learning':'interview':run.scenario??'delivery';
 return previous===undefined||validPromises(previous,scene)?previous:run.promises;
}

// A saved user turn is already in the transcript. Don't append it again,
// count it as previous evidence, or send anything on restoration alone.
export function pendingJobText(run:JobRun){
 if(run.decision)return;
 run=restoreJobApplication(run);
 const index=run.logs.findLastIndex(row=>row.action==='user'||row.action==='actor');
 const last=run.logs[index];
 if(last?.action!=='user'||!last.text.trim())return;
 const before={...run,logs:run.logs.filter((_,i)=>i!==index)};
 const split=last.quote?undefined:splitPromiseQuestion({...before,promises:priorPromises(run,index)},last.text);
 return {runId:run.id,messageId:last.id,ack:split?.ack,input:jobChatInput(before,split?.question??last.text,last.quote)};
}

export function tradeRequest(current:TradeRun,user:TradeMessage,image?:string){
 const split=image?undefined:splitPromiseQuestion(current,user.text);
 const promises=split?.promises??current.promises;
 const question=focusQuestion(split?.question??user.text);
 const refundStage=current.scenario==='refund'&&current.refundStatus!==undefined?refundConversationStage(current):undefined;
 const pickupClosed=!current.scenario&&(current.storySteps?.some(step=>step==='meetingAgreed'||step==='meetingWithdrawn')||current.messages.some(m=>m.role==='seller'&&declinesEarlyPickup(m.text)));
 const paymentTrace=paymentTraceOf(current.storySteps);
 const request:TradeChat={
  ...(paymentTrace?{paymentTrace}:{}),
  lastLookup:current.messages.at(-1)?.lookup,...(promises?{promises}:{}),scenario:current.scenario,
  ...(current.meetingPlan?{meetingPlan:current.meetingPlan}:current.storySteps?.includes('meetingAgreed')?{meetingPlan:{place:'图书馆正门'}}:{}),
  ...(current.meetingProposal?{meetingProposal:current.meetingProposal}:{}),
  text:question,screenshotViewed:current.screenshotViewed,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,
  history:conversationMemory(current.messages,question,m=>m.text,m=>m.role==='seller').map(m=>({role:m.role,text:memoryExcerpt(m.text,question)||(m.hasImage?'[图片]':'')})),
  ...(refundStage?{refundStage,...(hasRefundCode(current)?{refundAttachmentSent:true}:{})}:{}),
  ...(pickupClosed?{pickupClosed:true}:{}),...(image?{image}:{})
 };
 return {ack:split?.ack,runId:current.id,messageId:user.id,refundStage,request};
}

export function pendingTradeText(run:TradeRun){
 const user=run.messages.at(-1);
 if(run.decision||user?.role!=='seller'||user.hasImage||!user.text.trim())return;
 return tradeRequest({...run,promises:priorPromises(run,run.messages.length-1),messages:run.messages.slice(0,-1)},user);
}
