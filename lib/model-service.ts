import {maskModelMessages} from './model-privacy.ts';
// Server-only transport: never import in client components.
// These fixed codes are operational metadata. Never persist an exception message,
// provider response, prompt, account identifier or the user's text as a reason.
const validationCodes=[
 'response_size','response_timeout','response_interrupted','response_format','refusal','incomplete','invalid_json',
 'knowledge_shape','knowledge_source','knowledge_unsafe','knowledge_topic','knowledge_legal',
 'knowledge_fact','knowledge_anchor','knowledge_primary',
 'trade_shape','trade_focus','trade_wait','trade_phase','trade_receipt','trade_role',
 'trade_action','trade_refund','trade_fact','trade_time','trade_repeat','trade_other',
 'job_dialogue','job_photo_duty','episode_discussion','episode_pickup_role','episode_pickup_terms','tool_selection','unclassified',
] as const;
export type ValidationCode=typeof validationCodes[number];
export function isValidationCode(value:unknown):value is ValidationCode{
 return typeof value==='string'&&(validationCodes as readonly string[]).includes(value);
}
// Only explicitly mapped, constant categories may be persisted. The detail
// (which could be an exception message) must never leave the validation site.
const rejectionReasons={
 episode_discussion:{
  'Invalid explanation length or type':'shape',
  'Missing option topic':'topic',
  'Unfulfilled delivery claim':'delivery',
  'Unsupported action or outcome':'action',
  'Wrong speaker in explanation':'role',
  'Unexpected alternative':'focus',
  'Unclear or reversed alternatives':'order'
 },
 job_dialogue:{
  'Repeated availability question':'repeat_time',
  'Student availability changed':'wrong_time',
  'Unconfirmed shift or consent':'consent',
  'Weekly hours missing or incorrect':'hours',
  'Missing combined duties':'work_details',
  'Missing work duties after fee refusal':'duties',
  'Recruiter role or fact conflict':'role',
  'Recruiter perspective, time or intent mismatch':'intent',
  'Missing or oversized job response':'shape',
  'Compensation facts or scope mismatch':'pay',
  'Onboarding requirements mismatch':'requirements',
  'Contact authority mismatch':'authority',
  'Job role or fact conflict':'facts'
 },
 trade_shape:{
  'Expected reply object':'object',
  'Missing reply field':'missing',
  'Reply is not a string':'type',
  'Empty reply':'blank',
  'Reply exceeds limit':'length',
  'Echoed prompt':'echo',
  'Unexpected reply fields':'extra',
  'Speaker label in reply':'speaker',
  'Embedded markup in reply':'markup',
  'Array instead of reply object':'array',
  'Embedded object or provider error':'error'
 },
 tool_selection:{
  'Missing or excessive tool calls':'count',
  'Invalid native tool envelope':'envelope',
  'Invalid JSON in tool arguments':'json',
  'Unexpected tool arguments':'arguments',
  'Missing structured calls':'missing',
  'Invalid tool name, shape or duplicate field':'schema',
  'Tool selection differs from requested sources or fields':'scope',
  'Tool result unavailable or oversized':'read'
 }
} as const;
type ReasonGroup=typeof rejectionReasons;
type ReasonKey=keyof ReasonGroup;
type ReasonCode={[K in ReasonKey]:ReasonGroup[K][keyof ReasonGroup[K]]}[ReasonKey];
function reasonsFor(code:ValidationCode):Readonly<Record<string,ReasonCode>>|undefined{
 return Object.hasOwn(rejectionReasons,code)?rejectionReasons[code as ReasonKey]:undefined;
}
export function ledgerValidationCode(event:ModelTelemetry){
 if(!isValidationCode(event.validationCode))return 'unclassified';
 const reason=event.reason;
 const allowed=reasonsFor(event.validationCode);
 return allowed&&reason&&Object.values(allowed).includes(reason)
  ?event.validationCode+'_'+reason:event.validationCode;
}
export function rejected(config:ModelConfig,validationCode:ValidationCode,detail?:string){
 const group=reasonsFor(validationCode);
 const reason=group&&detail&&Object.hasOwn(group,detail)?group[detail]:undefined;
 config.observe?.({validationCode,...(reason?{reason}:{})});
 return Error(detail??validationCode);
}
// Failures before HTTP headers are separate from rejecting a model's output.
const requestFailures=['request_timeout','request_cancelled','request_deadline','request_network'] as const;
type RequestFailure=typeof requestFailures[number];
export function isRequestFailure(value:unknown):value is RequestFailure{
 return typeof value==='string'&&(requestFailures as readonly string[]).includes(value);
}
export type ModelTelemetry={requestFailure?:RequestFailure;validationCode?:ValidationCode;reason?:ReasonCode;status?:number;promptTokens?:number;completionTokens?:number;totalTokens?:number};
export type ModelConfig={base:string;key:string;model:string;format:"schema"|"json";enableThinking?:boolean;localTextOnly?:boolean;provider?:'bailian'|'zhipu'|'cloudflare';timeoutMs?:number;deadlineAt?:number;onRefusal?:()=>void;onQuota?:()=>void;onReceived?:()=>void;observe?:(event:ModelTelemetry)=>void};
export function tokenTelemetry(raw:unknown):ModelTelemetry{
 if(!raw||typeof raw!=="object")return {};
 const u=raw as Record<string,unknown>,n=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=10000000?v:undefined;
 const promptTokens=n(u.prompt_tokens),completionTokens=n(u.completion_tokens),totalTokens=n(u.total_tokens);
 if(promptTokens!==undefined&&completionTokens!==undefined&&totalTokens!==undefined&&promptTokens+completionTokens!==totalTokens)return {};
 return {...(promptTokens===undefined?{}:{promptTokens}),...(completionTokens===undefined?{}:{completionTokens}),...(totalTokens===undefined?{}:{totalTokens})};
}
export function modelConfig(env:Record<string,string|undefined>=process.env):ModelConfig|null{
 // The local launcher issues a disposable credential. Never send a cloud key over HTTP.
 const port=env.SHIJU_LOCAL_MODEL_PORT,token=env.SHIJU_LOCAL_MODEL_TOKEN;
 if(port!==undefined||token!==undefined){
  if(!port||!/^\d{4,5}$/.test(port)||Number(port)<1024||Number(port)>65535||!token||!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid local model settings");
  return {base:'http://127.0.0.1:'+port+'/v1',key:token,model:'Qwen3-4B-Q4_K_M',format:'schema',enableThinking:false,localTextOnly:true};
 }
 const {LLM_BASE_URL:base,LLM_API_KEY:key,LLM_MODEL:model}=env;if(!base||!key||!model)return null;
 const url=new URL(base);if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)throw Error("Invalid model endpoint");
 return {base:base.replace(/\/$/,""),key,model,format:env.LLM_OUTPUT_FORMAT==="json"?"json":"schema"};
}
// Bound the decoded provider body while it is being read. Headers may
// arrive well before the last chunk, including for an error response.
async function completionText(response:Response,config:ModelConfig,signal:AbortSignal){
 const reader=response.body?.getReader();
 if(!reader)return "";
 const cancel=()=>{void reader.cancel().catch(()=>{});};
 signal.addEventListener("abort",cancel,{once:true});
 let raw="";
 const decoder=new TextDecoder();
 // Bound memory before decoding a large chunk. Each UTF-16 code unit
 // occupies at most three UTF-8 bytes, plus a possible leading BOM.
 const maxUnits=40000;
 try{
  signal.throwIfAborted();
  for(;;){
   const {done,value}=await reader.read().catch(error=>{
    // A broken socket after HTTP 200 must not look like invalid model text.
    // User cancellation and timeout are handled separately below.
    if(!signal.aborted)config.observe?.({validationCode:'response_interrupted'});
    throw error;
   });
   signal.throwIfAborted();
   if(value&&value.byteLength>maxUnits*3+3)throw rejected(config,"response_size");
   raw+=decoder.decode(value,{stream:!done});
   if(raw.length>maxUnits)throw rejected(config,"response_size");
   if(done)return raw;
  }
 }catch(error){
  cancel();
  if(signal.aborted&&signal.reason?.name==='TimeoutError')config.observe?.({validationCode:'response_timeout'});
  throw error;
 }finally{
  signal.removeEventListener("abort",cancel);
  reader.releaseLock();
 }
}

// One provider request per metered invocation, shared by JSON and native function calling.
export async function requestCompletion(config:ModelConfig,body:Record<string,unknown>,signal?:AbortSignal,transport:typeof fetch=fetch){
 const options=config.provider==='bailian'?{enable_thinking:false,max_tokens:1024,temperature:0.2}:
  config.provider==='zhipu'?{thinking:{type:'disabled'}}:
  config.provider==='cloudflare'?{chat_template_kwargs:{enable_thinking:false}}:
  {...(config.localTextOnly?{cache_prompt:false,temperature:0}:{}),...(config.enableThinking===undefined?{}:{enable_thinking:config.enableThinking})};
 // Prompt preparation and switching also consume the router's wall-clock window.
 signal?.throwIfAborted();
 const slice=config.timeoutMs??18000;
 const timeout=config.deadlineAt===undefined?slice:Math.min(slice,config.deadlineAt-Date.now());
 if(timeout<=0)throw new DOMException('Model deadline expired','TimeoutError');
 const attempt=AbortSignal.any([AbortSignal.timeout(timeout),...(signal?[signal]:[])]);
 const response=await transport(config.base+"/chat/completions",{
  method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+config.key},
  redirect:'manual',signal:attempt,
  body:JSON.stringify({model:config.model,stream:false,...options,
   ...maskModelMessages(body)})
 });
 config.observe?.({status:response.status});
 if(!response.ok){
  if(response.status===400||response.status===403){
   const error=await completionText(response,config,attempt).then(data=>JSON.parse(data)).catch(()=>null) as {code?:string;error?:{code?:string|number}}|null;
   if(response.status===403&&config.provider==='bailian'&&/^(insufficient_quota|AllocationQuota\.FreeTierOnly)$/i.test(String(error?.error?.code??error?.code)))config.onQuota?.();
   if(/^(1301|content_filter|content_policy_violation|(?:input|output)?_?data_?inspection_?failed)$/i.test(String(error?.error?.code??error?.code)))config.onRefusal?.();
  }else{void response.body?.cancel().catch(()=>{});}
  throw Error("Model request failed");
 }
 const raw=await completionText(response,config,attempt);
 config.onReceived?.();
 let envelope:unknown;
 try{envelope=JSON.parse(raw);}catch{throw rejected(config,'response_format');}
 if(!envelope||typeof envelope!=='object')throw rejected(config,'response_format');
 const data=envelope as {usage?:unknown;choices?:{finish_reason?:string;message?:{content?:string;refusal?:unknown;tool_calls?:unknown}}[]};
 config.observe?.(tokenTelemetry(data.usage));
 const choice=data.choices?.[0];
 if(choice?.message?.refusal||choice?.finish_reason==='content_filter')config.onRefusal?.();
 if(!choice)throw rejected(config,'response_format');
 if(choice.message?.refusal||choice.finish_reason==='content_filter')throw rejected(config,'refusal');
 return choice;
}
export async function completeJSON(config:ModelConfig,system:string,payload:unknown,schema:Record<string,unknown>,name:string,signal?:AbortSignal,transport:typeof fetch=fetch,imageUrl?:string,dialogue?:{history:{role:'user'|'assistant';content:string}[];question:string}):Promise<unknown>{
 if(config.provider==='bailian'&&config.format==='json')system+='\n只返回一个 JSON 对象，不添加解释或代码块。';
 const text=JSON.stringify(payload);
 const content=imageUrl?[{type:"text",text},{type:"image_url",image_url:{url:imageUrl}}]:text;

 const choice=await requestCompletion(config,{
   messages:[{role:"system",content:system},{role:"user",content},...(dialogue?[...dialogue.history,{role:"user",content:dialogue.question}]:[])],
   response_format:config.format==="json"?{type:"json_object"}:{type:"json_schema",json_schema:{name,strict:true,schema}}},signal,transport);
 if(choice?.finish_reason!=="stop"||choice.message?.refusal||typeof choice.message?.content!=="string")throw rejected(config,'incomplete');
 try{return JSON.parse(choice.message.content);}catch{throw rejected(config,'invalid_json');}
}
