// Server-only. Never accept a URL, model, or credential from a browser request.
import {flash,plus,type PaidModel} from './bailian.ts';
import {metered,type BudgetContext} from './ai-budget.ts';
import {modelConfig,type ModelConfig} from './model-service.ts';

type Feature='dialogue'|'knowledge'|'reflection';
type Provider='bailian-flash'|'bailian-plus'|'zhipu'|'cloudflare'|'local'|'legacy';
type Environment=Record<string,string|undefined>;
type Target={id:Provider;config:ModelConfig};
type Work<T>=(config:ModelConfig|null,transport:typeof fetch)=>Promise<T>;
type Result={engine:string;warning?:string;connectionInterrupted?:boolean;replyRejected?:boolean};
type State={until:number;limits?:number;reason:'ready'|'limit'|'quota'|'access'|'offline'|'invalid'};
const labels={'bailian-flash':'百炼 Qwen3.8-Flash','bailian-plus':'百炼 Qwen3.7-Plus',zhipu:'智谱 GLM-4.7-Flash',cloudflare:'Cloudflare Qwen3.8-27B',local:'本机 Qwen3 4B',legacy:'原有模型'};
const credential=(value?:string)=>value&&/^[!-~]{8,512}$/.test(value.trim())?value.trim():undefined;

export function paidTarget(model:PaidModel,key:string):Target {
 return {id:model===plus?'bailian-plus':'bailian-flash',
  config:{provider:'bailian',base:'https://dashscope.aliyuncs.com/compatible-mode/v1',key,model,format:'json'}};
}

function targets(env:Environment):Target[]{
 const list:Target[]=[];
 if(env.SHIJU_RULES_ONLY==='true')return list;
 const key=credential(env.DASHSCOPE_API_KEY);
 const paid=env.SHIJU_BAILIAN_ENABLED==='true';
 if(paid&&key)list.push(paidTarget(flash,key),paidTarget(plus,key));
 const zhipu=credential(env.ZHIPU_API_KEY);
 const account=env.CLOUDFLARE_ACCOUNT_ID?.trim(),token=credential(env.CLOUDFLARE_API_TOKEN);
 if(zhipu)list.push({id:'zhipu',config:{provider:'zhipu',base:'https://open.bigmodel.cn/api/paas/v4',key:zhipu,model:'glm-4.7-flash',format:'json'}});
 if(env.SHIJU_CF_FREE_CONFIRMED==='true'&&account&&/^[0-9a-f]{32}$/i.test(account)&&token)
  list.push({id:'cloudflare',config:{provider:'cloudflare',base:'https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/v1',key:token,model:'@cf/qwen/qwen3.8-27b',format:'json'}});
 // Never silently fall through from the free providers to a billable endpoint.
 const multi=paid||!!env.DASHSCOPE_API_KEY||env.SHIJU_MULTI_AI==='true'||!!env.ZHIPU_API_KEY||!!env.SHIJU_CF_FREE_CONFIRMED;
 try{
  const config=modelConfig(env);
  if(config?.localTextOnly)list.push({id:'local',config});
  else if(config&&!multi&&!list.length)list.push({id:'legacy',config});
 }catch{/* An incomplete optional provider cannot disable another one. */}
 return list;
}

export function createModelRouter(){
 // Per-worker hints only. Quotas and recorded attempts remain in the shared database.
 const health=new Map<Provider,State>();
 function status(env:Environment=process.env,now=Date.now()){
  const list=targets(env);
  const providers=list.map(({id})=>{
   const state=health.get(id);
   const wait=Math.max(0,(state?.until??0)-now);
   return {id,label:labels[id],state:wait?state?.reason:state?.reason==='ready'?'ready':'configured',waitSeconds:Math.ceil(wait/1000)};
  });
  return {providers,configured:!!list.length,available:providers.some(p=>!p.waitSeconds),
   localTextOnly:list.length===1&&list[0].id==='local',vision:list.some(t=>t.config.provider==='bailian'||t.id==='cloudflare'||t.id==='legacy')};
 }
 async function run<T extends Result>(ctx:BudgetContext & {lookup?:boolean;complex?:boolean},feature:Feature,signal:AbortSignal,work:Work<T>,image=false,env:Environment=process.env){
  signal.throwIfAborted();
  const now=ctx.now??Date.now;
  const configured=targets(env);
  const high=image||feature==='reflection'||(feature==='dialogue'&&(ctx.lookup||ctx.complex));
  const paidOrder:Provider[]=high?['bailian-plus','bailian-flash']:['bailian-flash','bailian-plus'];
  const order:Provider[]=image?[...paidOrder,'cloudflare','legacy']:
   configured.some(t=>t.config.provider==='bailian')||feature==='reflection'
    ?[...paidOrder,'cloudflare','zhipu','local','legacy']:['zhipu','cloudflare','local','legacy'];
  let skipPaid=false;
  const eligible=order.flatMap(id=>configured.filter(t=>t.id===id));
  const list=eligible.filter(t=>(health.get(t.id)?.until??0)<=now());
  const attempts:Provider[]=[];
  const fallback=async()=>{
   const result=await work(null,async()=>{throw Error('No model available')});
   return {...result,attempts,...(image&&result.warning?{reply:'我这边暂时看不了图，你能把想问的内容打成文字吗？'}:{})};
  };
  if(!list.length)return fallback();
  // Short read-only calls have a deterministic answer if selection times out.
  // Share one deadline across all attempts without shortening normal chats.
  const lookup=feature==='dialogue'&&!image&&ctx.lookup===true;
  const deadline=Date.now()+(lookup?6500:18000);
  for(const [index,target] of list.entries()){
   signal.throwIfAborted();
   if((skipPaid&&target.config.provider==='bailian')||(health.get(target.id)?.until??0)>now())continue;
   const remaining=deadline-Date.now();
   if(remaining<250)break;
   const left=list.length-index;
   // Reviews with a quoted reason need longer than a short chat. Leave time for local validation.
   const slice=lookup
    ?left===1?remaining:Math.min(target.id==='zhipu'?2100:3600,Math.max(0,remaining-1500))
    :feature==='reflection'&&left>1
    ?target.id==='cloudflare'?8500:Math.min(8000,Math.max(0,remaining-5500))
    :left>=3?6000:left===2?8000:remaining;
   if(slice<250)continue;
   const reserveTime=left===1?0:lookup?800:target.id==='zhipu'?3000:2500;
   const timeout=Math.min(remaining,slice,Math.max(250,remaining-reserveTime));
   let http=0,wait=0,refused=false,quota=false,started=0;
   const transport:typeof fetch=async(url,init)=>{
    signal.throwIfAborted();
    started=now();
    attempts.push(target.id);
    const response=await (ctx.transport??fetch)(url,{...init,redirect:'manual'});
    http=response.status;
    const retry=response.headers.get('retry-after')?.trim();
    if(retry){
     const ms=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-now();
     if(ms>0&&Number.isFinite(ms))wait=Math.min(3600000,ms);
    }
    return response;
   };
   // Same user action, separate reservations. Only the inter-action delay is
   // waived for a continuation. Per-minute, daily and concurrency limits stay on.
   const policy=attempts.length&&ctx.policy?{...ctx.policy,minIntervalMs:0}:ctx.policy;
   const config:ModelConfig={...target.config,
    format:feature==='reflection'&&target.id==='cloudflare'?'schema':target.config.format,
    timeoutMs:timeout,onQuota:()=>{quota=true},onRefusal:()=>{refused=true}};
   const result=await metered({...ctx,policy,transport},feature,config,work);
   signal.throwIfAborted();
   if(target.config.provider==='bailian'){
    if(result.budgetCode==='provider_daily'){skipPaid=true;continue;}
    // The API key is shared. A rejected credential cannot work on the other model.
    if(http===401&&!refused){
     skipPaid=true;
     for(const id of paidOrder)health.set(id,{reason:'access',until:now()+300000});
    }
   }
   if(result.budgetCode||!attempts.includes(target.id)){
    // A saturated review must still return a validated offline answer. Keep
    // the reason visible and never resend a restricted request upstream.
    if(ctx.policy?.queueMs&&feature==='dialogue'&&(result.budgetCode==='busy'||result.budgetCode==='rapid')){
     return {...await fallback(),budgetCode:result.budgetCode,warning:result.warning};
    }
    return {...result,attempts};
   }
   if(attempts.length>1&&feature==='dialogue'&&ctx.policy){
    result.reflectionWaitMs=Math.max(0,started+ctx.policy.minIntervalMs-now());
   }
   if(result.engine==='model'){
    // A slower in-flight success must not cancel another request's Retry-After.
    if((health.get(target.id)?.until??0)<=now())health.set(target.id,{until:0,reason:'ready'});
    return {...result,provider:target.id,attempts};
   }
   if(refused)return {...result,attempts,connectionInterrupted:false};
   if(target.id==='legacy')return {...result,attempts};
   if((health.get(target.id)?.until??0)>now()&&http!==429&&http!==402)continue;
   // A model-specific quota error does not invalidate the shared credential.
   if(quota)health.set(target.id,{reason:'quota',until:now()+Math.max(wait,300000)});
   else if(http===401||http===403)health.set(target.id,{reason:'access',until:now()+300000});
   else if(http===429||http===402){
    // Repeated limits consume a reservation on every probe. Back off only
    // this provider and forget the streak after a success or a quiet period.
    const previous=health.get(target.id);
    if(previous?.reason==='limit'&&previous.until>now()){
     previous.until=Math.max(previous.until,now()+wait);
     continue;
    }
    const recent=previous?.reason==='limit'&&now()<previous.until+300000;
    const limits=recent?Math.min(4,(previous.limits??0)+1):1;
    const backoff=Math.min(300000,60000*2**(limits-1));
    health.set(target.id,{reason:'limit',limits,until:now()+Math.max(wait,backoff)});
   }
   else if(http===404)health.set(target.id,{reason:'invalid',until:now()+300000});
   // A short selection deadline says nothing about availability for longer chats.
   else if((!http&&!lookup)||http>=500||http===408)health.set(target.id,{reason:'offline',until:now()+15000});
   else health.delete(target.id);
   if(index===list.length-1){
    if(image)return fallback();
    // A validated scenario reply remains usable when every model is down.
    return {...result,attempts,connectionInterrupted:false,replyRejected:false};
   }
  }
  return fallback();
 }
 return {run,status};
}
export const modelRouter=createModelRouter();
