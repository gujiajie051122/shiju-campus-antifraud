// Public progress events are a small allowlist, never prompts, model tokens or tool arguments.
export const flowLabels = {
  planning: '正在核对本轮对话',
  retrieving: '正在检索相关资料',
  reviewing: '正在整理你的判断和核查记录',
  selecting: '正在查找相关材料',
  reading: '正在读取演练材料',
  image: '正在识别教学截图',
  generating: '正在生成回复',
  explaining: '正在根据来源整理回答',
  reflecting: '正在生成复盘建议',
  switching: '正在尝试其他方式',
  validating: '正在核对回答',
  local: '正在使用本地资料',
} as const;
export type FlowStage = keyof typeof flowLabels;
export type FlowListener = (stage:FlowStage)=>void;
const mediaType='application/x-ndjson';
export const flowHeaders={Accept:mediaType};

// A partial or broken stream must never be treated as a completed reply.
// Old clients still get the original JSON response and HTTP error codes.
export async function readFlow<T=unknown>(response:Response,onStage?:FlowListener):Promise<T>{
  if(response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!==mediaType)
    return await response.json() as T;
  if(!response.ok||!response.body)throw Error('Progress stream unavailable');
  const reader=response.body.getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let pending='',bytes=0,count=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)throw Error('Incomplete response');
      bytes+=value.byteLength;
      if(bytes>256*1024)throw Error('Response too large');
      pending+=decoder.decode(value,{stream:true});
      let split;
      while((split=pending.indexOf('\n'))!==-1){
        if(++count>64)throw Error('Too many progress events');
        const event=JSON.parse(pending.slice(0,split));
        pending=pending.slice(split+1);
        if(event?.type==='result'&&event.value&&typeof event.value==='object')return event.value as T;
        if(event?.type!=='stage'||typeof event.stage!=='string'||!Object.prototype.hasOwnProperty.call(flowLabels,event.stage))
          throw Error('Invalid progress response');
        onStage?.(event.stage);
      }
    }
  }finally{
    // A complete result must not wait for a stalled underlying network
    // cancellation. There is no more body data to consume on any exit path.
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

type FlowWork=(signal:AbortSignal,report:FlowListener)=>Promise<unknown>;
export async function flowResponse(request:Request,ctx:{setCookie?:string},first:FlowStage,work:FlowWork){
  const headers=new Headers({'Cache-Control':'no-store, no-transform',Vary:'Accept'});
  if(ctx.setCookie)headers.set('Set-Cookie',ctx.setCookie);
  if(request.headers.get('Accept')!==mediaType)
    return Response.json(await work(request.signal,()=>{}),{headers});
  const closed=new AbortController();
  const signal=AbortSignal.any([request.signal,closed.signal]);
  const encoder=new TextEncoder();
  headers.set('Content-Type',mediaType+'; charset=utf-8');
  const body=new ReadableStream<Uint8Array>({
    start(controller){
      let previous:FlowStage|undefined;
      const send=(event:unknown)=>controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
      const report:FlowListener=stage=>{
        if(signal.aborted||previous===stage||!Object.hasOwn(flowLabels,stage))return;
        previous=stage;
        send({type:'stage',stage});
      };
      report(first);
      void (async()=>{
        try{
          signal.throwIfAborted();
          const value=await work(signal,report);
          if(!signal.aborted)send({type:'result',value});
        }catch{
          if(!signal.aborted)send({type:'error'});
        }finally{
          if(!closed.signal.aborted)controller.close();
        }
      })();
    },
    cancel(){closed.abort();}
  });
  return new Response(body,{headers});
}
