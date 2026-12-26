import {flowHeaders,readFlow,type FlowListener} from './flow-stream.ts';

type Endpoint='/api/dialogue'|'/api/dialogue?attachment=image'|'/api/reflection'|'/api/knowledge';
export function requireActive(signal:AbortSignal){
 if(signal.aborted)throw signal.reason??new DOMException('已停止等待','AbortError');
}

// Some embedded browsers have fetch and AbortController but lack the newer
// AbortSignal helpers. Choose JSON before sending so one click makes one POST.
function streamCapable(){
 return typeof AbortSignal!=='undefined'&&typeof AbortSignal.any==='function'
  &&typeof AbortSignal.timeout==='function'&&typeof AbortSignal.prototype.throwIfAborted==='function'
  &&typeof ReadableStream!=='undefined'&&typeof ReadableStream.prototype.getReader==='function'
  &&typeof Response!=='undefined'&&'body' in Response.prototype&&typeof TextDecoder==='function';
}

let preferJSON=false;
export class IncompleteAIResponse extends Error {}
export class AIRequestUnavailable extends Error {}
export function replyProblem(error:unknown){
 if(error instanceof IncompleteAIResponse)return '回复未接收完整，请重试。';
 if(error instanceof AIRequestUnavailable)return '在线服务暂时不可用，请稍后重试。';
 if(error instanceof Error&&error.name==='TimeoutError')return '等待回复超时，请重试。';
 if(typeof navigator!=='undefined'&&navigator.onLine===false)return '网络已断开，请检查网络。';
 return '未收到回复，请检查网络后重试。';
}

export async function postAI<T=unknown>(url:Endpoint,input:object,parent:AbortSignal,timeoutMs:number,onStage?:FlowListener){
 requireActive(parent);
 const controller=new AbortController();
 const relay=()=>controller.abort(parent.reason);
 parent.addEventListener('abort',relay,{once:true});
 const expired=new DOMException('等待回复超时，请重试。','TimeoutError');
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;controller.abort(expired);},timeoutMs);
 const stream=!!onStage&&!preferJSON&&streamCapable();
 try{
  const response=await fetch(url,{
   method:'POST',headers:{Accept:stream?flowHeaders.Accept:'application/json','Content-Type':'application/json'},
   body:JSON.stringify(input),signal:controller.signal,
  });
  requireActive(controller.signal);
  if(response.status>=500)throw new AIRequestUnavailable('在线服务暂时不可用，请稍后重试。');
  try{
   const data=await readFlow<T>(response,onStage);
   requireActive(controller.signal);
   return {response,data};
  }catch(error){
   if(controller.signal.aborted)throw error;
   // A failed stream may already have consumed quota. Only switch the NEXT
   // user-initiated request to JSON. No automatic replay of the current turn.
   if(stream&&response.ok)preferJSON=true;
   if(!response.ok)throw new AIRequestUnavailable('暂时无法取得回复，请稍后重试。');
   throw new IncompleteAIResponse('回复未接收完整，请重试。');
  }
 }catch(error){
  requireActive(parent);
  if(timedOut){if(stream)preferJSON=true;throw expired;}
  if(error instanceof IncompleteAIResponse||error instanceof AIRequestUnavailable)throw error;
  if(stream)preferJSON=true;
  throw new Error('未收到回复，请检查网络后重试。',{cause:error});
 }finally{
  clearTimeout(timer);
  parent.removeEventListener('abort',relay);
 }
}
