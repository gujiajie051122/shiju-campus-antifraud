import {jobTurnPlan,jobTurnReply,type JobChatInput} from './job-conversation.ts';
import {focusedJobRoleReply,validJobRoleReply} from './job-role.ts';
import {acceptsTradePause,answersTradeReceipt,onlyDeclinesTradePickup,tradeReceiptAnswer,tradeReceiptQuestion} from './trade-conversation.ts';
import type {TradeChat} from './trade-dialogue.ts';

export class WorkshopChatBusy extends Error {}
export class WorkshopChatReplyRejected extends Error {}

let reflectionReadyAt=0;

export function waitForWorkshopReflection(signal:AbortSignal):Promise<void>|undefined{
 signal.throwIfAborted();
 const delay=Math.ceil(reflectionReadyAt-performance.now());
 if(delay<=0)return;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{
   signal.removeEventListener('abort',cancel);
   resolve();
  },delay);
  function cancel(){
   clearTimeout(timer);
   reject(signal.reason);
  }
  signal.addEventListener('abort',cancel,{once:true});
 });
}

export async function requestWorkshopReply(input:object,signal:AbortSignal,maxLength:number,hasImage=false){
 const response=await fetch(hasImage?'/api/dialogue?attachment=image':'/api/dialogue',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
  signal:AbortSignal.any([signal,AbortSignal.timeout(22000)]),
 });
 const data=await response.json() as {reply?:unknown;attachment?:unknown;budgetCode?:unknown;connectionInterrupted?:unknown;replyRejected?:unknown;engine?:unknown;reflectionWaitMs?:unknown}|null;
 // Older deployments do not send the remaining interval with the reply.
 const wait=data?.reflectionWaitMs;
 if(response.ok&&(data?.engine==='model'||Number.isSafeInteger(wait))){
  const delay=typeof wait==='number'&&Number.isSafeInteger(wait)&&wait>=0&&wait<=60000?wait:1500;
  reflectionReadyAt=Math.max(reflectionReadyAt,performance.now()+delay);
 }
 if(data?.budgetCode==='rapid'||data?.budgetCode==='busy')throw new WorkshopChatBusy();
 if(data?.replyRejected===true)throw new WorkshopChatReplyRejected();
 const retryable=data?.budgetCode==='unavailable'||(data?.budgetCode===undefined&&data?.connectionInterrupted===true);
 if(!response.ok||retryable||typeof data?.reply!=='string'||!data.reply.trim()||data.reply.length>maxLength)
  throw Error('No usable conversation reply');
 return {text:data.reply,attachment:data.attachment};
}

export async function requestJobWorkshopReply(input:JobChatInput,signal:AbortSignal){
 const topics=jobTurnPlan(input);
 try{
  const reply=await requestWorkshopReply({jobWorkshop:true,...input},signal,2000);
  if(validJobRoleReply({reply:reply.text},input,topics))return reply.text;
  const focused=focusedJobRoleReply(reply.text,input,topics);
  if(focused)return focused;
 }catch(error){
  if(!(error instanceof WorkshopChatReplyRejected))throw error;
 }
 signal.throwIfAborted();
 return jobTurnReply(input,topics);
}

export async function requestTradeWorkshopReply(input:TradeChat,signal:AbortSignal):Promise<{text:string;attachment?:unknown}>{
 const checkText=!input.scenario&&!input.image;
 const receipt=checkText?tradeReceiptQuestion(input.text):null;
 const paused=checkText&&onlyDeclinesTradePickup(input.text);
 const reply=await requestWorkshopReply({tradeWorkshop:true,...input},signal,180,Boolean(input.image));
 if(receipt&&!answersTradeReceipt(reply.text,receipt,input.screenshotViewed))
  return {text:tradeReceiptAnswer(receipt,input.screenshotViewed)};
 if(paused&&!acceptsTradePause(reply.text))
  return {text:'好，我先不过去。你确认后我们再约。'};
 return reply;
}
