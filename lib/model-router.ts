// Server-only. Never accept a URL, model, or credential from a browser request.
import type {FlowListener} from './flow-stream.ts';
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
 // A dedicated preview must stay within the two explicitly requested models.
 if(env.SHIJU_QWEN_ONLY==='true')return list;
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
   localTextOnly:list.length===1&&list[0].id==='local',vision:list.some((t,i)=>!providers[i].waitSeconds&&(t.config.provider==='bailian'||t.id==='cloudflare'||t.id==='legacy'))};
 }
 async function run<T extends Result>(ctx:BudgetContext & {lookup?:boolean;complex?:boolean;report?:FlowListener},feature:Feature,signal:AbortSignal,work:Work<T>,image=false,env:Environment=process.env){
  signal.throwIfAborted();
  const now=ctx.now??Date.now;
  const configured=targets(env);
  const high=image||feature==='reflection'||(feature==='dialogue'&&(ctx.lookup||ctx.complex));
  const paidOrder:Provider[]=high?['bailian-plus','bailian-flash']:['bailian-flash','bailian-plus'];
  const order:Provider[]=image?[...paidOrder,'cloudflare','legacy']:
   configured.some(t=>t.config.provider==='bailian')||feature==='reflection'
    ?[...paidOrder,'cloudflare','zhipu','local','legacy']:['zhipu','cloudflare','local','legacy'];
  let skipPaid=false;
  let dailyLimit:{budgetCode:'provider_daily';warning?:string}|undefined;
  const eligible=order.flatMap(id=>configured.filter(t=>t.id===id));
  const list=eligible.filter(t=>(health.get(t.id)?.until??0)<=now());
  const attempts:Provider[]=[];
  // Report only the selected fallback, never a provisional result discarded on retry.
  function finalLocal<R extends T>(result:R){
   if(feature==='dialogue'&&result.engine==='rules'){
    ctx.report?.('local');
    if('lookup' in result&&result.lookup&&typeof result.lookup==='object'&&
      'method' in result.lookup&&result.lookup.method==='local')ctx.report?.('reading');
   }
   return {...result,attempts};
  }
  const fallback=async()=>{
   if(feature==='dialogue'&&!image)ctx.report?.('local');
   const result=await work(null,async()=>{throw Error('No model available')});
   return {...result,attempts,...dailyLimit,...(image&&result.warning?{reply:'我这边暂时看不了图，你能把想问的内容打成文字吗？'}:{})};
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
   // Give Plus a little more room for tool selection, reserving 2.2 s
   // for Flash under the same 6.5 s limit. Never retry the same model.
   const pairedLookup=lookup&&target.id==='bailian-plus'&&list[index+1]?.id==='bailian-flash';
   const slice=pairedLookup?Math.min(4300,remaining-2200):lookup
    ?left===1?remaining:Math.min(target.id==='zhipu'?2100:3600,Math.max(0,remaining-1500))
    :feature==='reflection'&&left>1
    ?target.id==='cloudflare'?8500:Math.min(8000,Math.max(0,remaining-5500))
    :left>=3?6000:left===2?8000:remaining;
   if(slice<250)continue;
   const reserveTime=left===1?0:lookup?800:target.id==='zhipu'?3000:2500;
   const timeout=Math.min(remaining,slice,Math.max(250,remaining-reserveTime));
   const deadlineAt=pairedLookup?deadline-2200:deadline;
   let http=0,wait=0,refused=false,quota=false,started=0,bodyTimedOut=false,bodyInterrupted=false;
   const transport:typeof fetch=async(url,init)=>{
    signal.throwIfAborted();
    started=now();
    ctx.report?.(attempts.length?'switching':image?'image':lookup?'selecting':feature==='reflection'?'reflecting':feature==='knowledge'?'explaining':'generating');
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
    observe:event=>{
     if(event.validationCode==='response_timeout')bodyTimedOut=true;
     if(event.validationCode==='response_interrupted')bodyInterrupted=true;
    },
    timeoutMs:timeout,deadlineAt,onReceived:()=>ctx.report?.('validating'),onQuota:()=>{quota=true},onRefusal:()=>{refused=true}};
   let skipped=false;
   const canDispatch=()=>{
    skipped=signal.aborted||(health.get(target.id)?.until??0)>now()||deadlineAt-Date.now()<250;
    return !skipped;
   };
   const result=await metered({...ctx,policy,transport,canDispatch,callerSignal:signal},feature,config,work);
   signal.throwIfAborted();
   if(skipped&&!result.budgetCode)continue;
   if(target.config.provider==='bailian'){
    if(result.budgetCode==='provider_daily'){
     skipPaid=true;
     dailyLimit={budgetCode:result.budgetCode,warning:result.warning};
     continue;
    }
    // The API key is shared. A rejected credential cannot work on the other model.
    if(http===401&&!refused){
     skipPaid=true;
     for(const id of paidOrder){
      const until=Math.max(now()+300000,health.get(id)?.until??0);
      health.set(id,{reason:'access',until});
     }
    }
   }
   if(result.budgetCode||!attempts.includes(target.id)){
    // A saturated review must still return a validated offline answer. Keep
    // the reason visible and never resend a restricted request upstream.
    if(ctx.policy?.queueMs&&feature==='dialogue'&&(result.budgetCode==='busy'||result.budgetCode==='rapid')){
     return {...await fallback(),budgetCode:result.budgetCode,warning:result.warning};
    }
    return finalLocal(result);
   }
   if(attempts.length>1&&feature==='dialogue'&&ctx.policy){
    result.reflectionWaitMs=Math.max(0,started+ctx.policy.minIntervalMs-now());
   }
   if(result.engine==='model'){
    // A slower in-flight success must not cancel another request's Retry-After.
    if((health.get(target.id)?.until??0)<=now())health.set(target.id,{until:0,reason:'ready'});
    return {...result,provider:target.id,attempts};
   }
   if(refused)return {...finalLocal(result),connectionInterrupted:false};
   if(target.id==='legacy')return finalLocal(result);
   const active=health.get(target.id);
   if(active&&active.until>now()){
    // A late response from an overlapping request must not shorten another
    // visitor's cooldown. Keep repeated 429s within one backoff window.
    if(http===429||http===402||http===503||quota){
     const floor=quota?300000:http===503?15000:active.reason==='limit'?0:60000;
     active.until=Math.max(active.until,now()+Math.max(wait,floor));
    }
    continue;
   }
   // A model-specific quota error does not invalidate the shared credential.
   if(quota)health.set(target.id,{reason:'quota',until:now()+Math.max(wait,300000)});
   else if(http===401||http===403)health.set(target.id,{reason:'access',until:now()+300000});
   else if(http===429||http===402){
    // Repeated limits consume a reservation on every probe. Back off only
    // this provider and forget the streak after a success or a quiet period.
    const previous=health.get(target.id);
    const recent=previous?.reason==='limit'&&now()<previous.until+300000;
    const limits=recent?Math.min(4,(previous.limits??0)+1):1;
    const backoff=Math.min(300000,60000*2**(limits-1));
    health.set(target.id,{reason:'limit',limits,until:now()+Math.max(wait,backoff)});
   }
   else if(http===404)health.set(target.id,{reason:'invalid',until:now()+300000});
   // A short selection deadline says nothing about availability for longer chats.
   else if(bodyInterrupted||((!http||bodyTimedOut)&&!lookup)||http>=500||http===408)health.set(target.id,{reason:'offline',until:now()+Math.max(15000,wait)});
   else health.delete(target.id);
   if(index===list.length-1){
    if(image)return fallback();
    // A validated scenario reply remains usable when every model is down.
    return {...finalLocal(result),connectionInterrupted:false,replyRejected:false};
   }
  }
  return fallback();
 }
 return {run,status};
}
export const modelRouter=createModelRouter();
