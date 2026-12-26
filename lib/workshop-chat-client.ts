import {flowHeaders,readFlow,type FlowListener} from './flow-stream.ts';
import {planLookup,type LookupInput,type LookupPlan} from './workshop-plan.ts';
import {executeLookup,fallbackLookup} from './workshop-lookup.ts';
import {validTrace,type ToolTrace} from './workshop-catalog.ts';
import {jobTurnPlan,jobTurnReply,type JobChatInput} from './job-conversation.ts';
import {focusedJobRoleReply,validJobRoleReply} from './job-role.ts';
import {acceptsTradePause,answersTradeReceipt,onlyDeclinesTradePickup,tradeReceiptAnswer,tradeReceiptQuestion} from './trade-conversation.ts';
import {tradeGroundedReply} from './trade-grounding.ts';
import type {TradeChat} from './trade-dialogue.ts';
import type {ReplyMeta} from './provider-labels.ts';
export type {ReplyMeta} from './provider-labels.ts';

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

export async function requestWorkshopReply(input:object,signal:AbortSignal,maxLength:number,hasImage=false,timeoutMs=22000,onStage?:FlowListener){
 const started=Date.now();
 const response=await fetch(hasImage?'/api/dialogue?attachment=image':'/api/dialogue',{
  method:'POST',headers:{...flowHeaders,'Content-Type':'application/json'},body:JSON.stringify(input),
  signal:AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]),
 });
 const data=await readFlow(response,onStage) as {reply?:unknown;lookup?:unknown;attachment?:unknown;budgetCode?:unknown;connectionInterrupted?:unknown;replyRejected?:unknown;engine?:unknown;provider?:unknown;attempts?:unknown;reflectionWaitMs?:unknown}|null;
 // Older deployments do not send the remaining interval with the reply.
 const wait=data?.reflectionWaitMs;
 if(response.ok&&(data?.engine==='model'||Number.isSafeInteger(wait))){
  const delay=typeof wait==='number'&&Number.isSafeInteger(wait)&&wait>=0&&wait<=60000?wait:1500;
  reflectionReadyAt=Math.max(reflectionReadyAt,performance.now()+delay);
 }
 const usableRule=response.ok&&data?.engine==='rules'&&typeof data.reply==='string'&&data.reply.trim();
 if(!usableRule&&(data?.budgetCode==='rapid'||data?.budgetCode==='busy'))throw new WorkshopChatBusy();
 if(data?.replyRejected===true)throw new WorkshopChatReplyRejected();
 const retryable=data?.budgetCode==='unavailable'||(data?.budgetCode===undefined&&data?.connectionInterrupted===true);
 if(!response.ok||retryable||typeof data?.reply!=='string'||!data.reply.trim()||data.reply.length>maxLength)
  throw Error('No usable conversation reply');
 const meta:ReplyMeta={
  engine:data.engine==='model'?'model':'rules',
  ...(typeof data.provider==='string'?{provider:data.provider}:{}),
  ...(Array.isArray(data.attempts)?{attempts:data.attempts.filter((a):a is string=>typeof a==='string')}:{}),
  ms:Math.max(1,Date.now()-started),
 };
 return {text:data.reply,attachment:data.attachment,lookup:data.lookup,meta};
}

// Rebuild the actor text from the live run. Never trust returned markup,
// document IDs, actions, or a provider-supplied answer on a tool turn.
async function requestLookup(input:LookupInput,plan:LookupPlan,signal:AbortSignal,onStage?:FlowListener){
 const job='mode' in input;
 try{
  const response=await requestWorkshopReply(job?{jobWorkshop:true,...input}:{tradeWorkshop:true,...input},signal,job?480:180,false,8000,onStage);
  signal.throwIfAborted();
  if(validTrace(response.lookup,plan.scope)){
   const result=executeLookup(input,plan,response.lookup);
   if(result&&result.reply===response.text&&!response.attachment)return {text:result.reply,lookup:result.lookup,meta:response.meta};
  }
 }catch{signal.throwIfAborted();}
 const safe=fallbackLookup(input,plan);
 if(safe)return {text:safe.reply,lookup:safe.lookup,meta:{engine:'rules' as const}};
 return {text:job?'你想核对岗位说明或附件中的哪一项？':'你想看付款截图上的哪一项？',meta:{engine:'rules' as const}};
}

export async function requestJobWorkshopReply(input:JobChatInput,signal:AbortSignal,onLookup?:(trace:ToolTrace)=>void,onMeta?:(meta:ReplyMeta)=>void,onStage?:FlowListener){
 signal.throwIfAborted();
 const plan=planLookup(input);
 if(plan){
  const result=await requestLookup(input,plan,signal,onStage);
  signal.throwIfAborted();
  if(result.lookup)onLookup?.(result.lookup);
  if(result.meta)onMeta?.(result.meta);
  return result.text;
 }
 const topics=jobTurnPlan(input);
 if(topics.includes('material')||topics.includes('actionStatus')){signal.throwIfAborted();onMeta?.({engine:'rules'});return jobTurnReply(input,topics);}
 signal.throwIfAborted();
 try{
  const reply=await requestWorkshopReply({jobWorkshop:true,...input},signal,2000,false,22000,onStage);
  if(validJobRoleReply({reply:reply.text},input,topics)){onMeta?.(reply.meta);return reply.text;}
  const focused=focusedJobRoleReply(reply.text,input,topics);
  if(focused){onMeta?.(reply.meta);return focused;}
 }catch(error){
  if(!(error instanceof WorkshopChatReplyRejected))throw error;
 }
 signal.throwIfAborted();
 onMeta?.({engine:'rules'});
 return jobTurnReply(input,topics);
}

export async function requestTradeWorkshopReply(input:TradeChat,signal:AbortSignal,onStage?:FlowListener):Promise<{text:string;attachment?:unknown;lookup?:ToolTrace;meta?:ReplyMeta}>{
 signal.throwIfAborted();
 const plan=planLookup(input);
 if(plan)return requestLookup(input,plan,signal,onStage);
 const grounded=tradeGroundedReply(input);
 if(grounded)return {text:grounded,meta:{engine:'rules'}};
 const checkText=!input.scenario&&!input.image;
 const receipt=checkText?tradeReceiptQuestion(input.text):null;
 const paused=checkText&&onlyDeclinesTradePickup(input.text);
 const reply=await requestWorkshopReply({tradeWorkshop:true,...input},signal,180,Boolean(input.image),22000,onStage);
 if(receipt&&!answersTradeReceipt(reply.text,receipt,input.screenshotViewed))
  return {text:tradeReceiptAnswer(receipt,input.screenshotViewed),meta:{engine:'rules'}};
 if(paused&&!acceptsTradePause(reply.text))
  return {text:'好，我先不过去。你确认后我们再约。',meta:{engine:'rules'}};
 return {text:reply.text,attachment:reply.attachment,meta:reply.meta};
}
