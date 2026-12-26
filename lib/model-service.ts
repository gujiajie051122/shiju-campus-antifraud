// Server-only transport: never import in client components.
export type ModelTelemetry={status?:number;promptTokens?:number;completionTokens?:number;totalTokens?:number};
export type ModelConfig={base:string;key:string;model:string;format:"schema"|"json";enableThinking?:boolean;localTextOnly?:boolean;provider?:'bailian'|'zhipu'|'cloudflare';timeoutMs?:number;onRefusal?:()=>void;onQuota?:()=>void;observe?:(event:ModelTelemetry)=>void};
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
// One provider request per metered invocation, shared by JSON and native function calling.
export async function requestCompletion(config:ModelConfig,body:Record<string,unknown>,signal?:AbortSignal,transport:typeof fetch=fetch){
 const options=config.provider==='bailian'?{enable_thinking:false,max_tokens:1024,temperature:0.2}:
  config.provider==='zhipu'?{thinking:{type:'disabled'}}:
  config.provider==='cloudflare'?{chat_template_kwargs:{enable_thinking:false}}:
  {...(config.localTextOnly?{cache_prompt:false,temperature:0}:{}),...(config.enableThinking===undefined?{}:{enable_thinking:config.enableThinking})};
 const response=await transport(config.base+"/chat/completions",{
  method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+config.key},
  redirect:'manual',signal:AbortSignal.any([AbortSignal.timeout(config.timeoutMs??18000),...(signal?[signal]:[])]),
  body:JSON.stringify({model:config.model,stream:false,...options,
   ...body})
 });
 config.observe?.({status:response.status});
 if(!response.ok){
  if(response.status===400||response.status===403){
   const error=await response.json().catch(()=>null) as {code?:string;error?:{code?:string|number}}|null;
   if(response.status===403&&config.provider==='bailian'&&/^(insufficient_quota|AllocationQuota\.FreeTierOnly)$/i.test(String(error?.error?.code??error?.code)))config.onQuota?.();
   if(/^(1301|content_filter|content_policy_violation|(?:input|output)?_?data_?inspection_?failed)$/i.test(String(error?.error?.code??error?.code)))config.onRefusal?.();
  }
  throw Error("Model request failed");
 }
 const raw=await response.text();if(raw.length>40000)throw Error("Model response too large");
 const data=JSON.parse(raw) as {usage?:unknown;choices?:{finish_reason?:string;message?:{content?:string;refusal?:unknown;tool_calls?:unknown}}[]};
 config.observe?.(tokenTelemetry(data.usage));
 const choice=data.choices?.[0];
 if(choice?.message?.refusal||choice?.finish_reason==='content_filter')config.onRefusal?.();
 if(!choice||choice.message?.refusal||choice.finish_reason==='content_filter')throw Error("Refused model output");
 return choice;
}
export async function completeJSON(config:ModelConfig,system:string,payload:unknown,schema:Record<string,unknown>,name:string,signal?:AbortSignal,transport:typeof fetch=fetch,imageUrl?:string,dialogue?:{history:{role:'user'|'assistant';content:string}[];question:string}):Promise<unknown>{
 if(config.provider==='bailian'&&config.format==='json')system+='\n只返回一个 JSON 对象，不添加解释或代码块。';
 const text=JSON.stringify(payload);
 const content=imageUrl?[{type:"text",text},{type:"image_url",image_url:{url:imageUrl}}]:text;

 const choice=await requestCompletion(config,{
   messages:[{role:"system",content:system},{role:"user",content},...(dialogue?[...dialogue.history,{role:"user",content:dialogue.question}]:[])],
   response_format:config.format==="json"?{type:"json_object"}:{type:"json_schema",json_schema:{name,strict:true,schema}}},signal,transport);
 if(choice?.finish_reason!=="stop"||choice.message?.refusal||typeof choice.message?.content!=="string")throw Error("Incomplete or refused model output");
 return JSON.parse(choice.message.content);
}
