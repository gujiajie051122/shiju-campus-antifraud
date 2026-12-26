import {flash,plus} from './bailian.ts';
import {isRequestFailure,ledgerValidationCode,type ModelConfig,type ModelTelemetry} from "./model-service.ts";

export type BudgetPolicy={userDaily:number;siteDaily:number;perMinute:number;minIntervalMs:number;userConcurrent:number;siteConcurrent:number;queueMs?:number;bailianDaily?:number};
export type BudgetDB=Pick<D1Database,"prepare">;
export type BudgetContext={db:BudgetDB|undefined;userId:string|null;policy:BudgetPolicy|null;guest?:boolean;setCookie?:string;now?:()=>number;transport?:typeof fetch};
export type BudgetCode="signin"|"unavailable"|"user_daily"|"site_daily"|"busy"|"rapid"|"provider_daily";
const messages:Record<BudgetCode,string>={
 provider_daily:"百炼今日调用次数达到本机上限。",
 signin:"登录后可使用智能回复；当前仍可使用预设演练与资料检索。",
 unavailable:"智能回复暂不可用，已保留预设演练与资料检索。",
 user_daily:"今日智能回复额度已用完，北京时间零点恢复；可继续预设演练与资料检索。",
 site_daily:"本站今日智能回复额度已用完，北京时间零点恢复；可继续预设演练与资料检索。",
 busy:"当前有回复正在处理，请稍后再试；本次使用预设回复或资料检索。",
 rapid:"操作较快，请稍后再试；本次使用预设回复或资料检索。",
};
export function budgetPolicy(env:Record<string,string|undefined>=process.env):BudgetPolicy|null{
 const read=(key:string,fallback:number,max:number)=>{const raw=env[key];if(raw===undefined||raw==="")return fallback;if(!/^\d+$/.test(raw))throw Error("Invalid budget setting");const n=Number(raw);if(!Number.isSafeInteger(n)||n>max)throw Error("Invalid budget setting");return n;};
 const review=env.SHIJU_REVIEW_MODE==="true";
 try{return {
  userDaily:read("AI_USER_DAILY_LIMIT",review?1000:200,10000),
  siteDaily:read("AI_SITE_DAILY_LIMIT",review?10000:1000,100000),
  perMinute:read("AI_USER_PER_MINUTE",review?30:6,60),
  minIntervalMs:read("AI_MIN_INTERVAL_MS",review?500:1500,60000),
  userConcurrent:1,siteConcurrent:read("AI_SITE_CONCURRENT",review?15:3,20),
  queueMs:review?2000:0,
  bailianDaily:read("SHIJU_BAILIAN_DAILY_LIMIT",1000,100000),
 };}catch{return null;}
}
export function budgetDay(now:number){const shifted=now+8*3600000;const day=new Date(shifted).toISOString().slice(0,10);return {day,resetsAt:new Date((Math.floor(shifted/86400000)+1)*86400000-8*3600000).toISOString()};}
export async function actorHash(id:string){
 // Keep an existing ledger's namespace stable without embedding a hosting ID.
 const namespace=process.env.SHIJU_USAGE_NAMESPACE?.trim() || "usage:v1";
 const input=new TextEncoder().encode(`shiju:${namespace}:${id}`);
 const bytes=await crypto.subtle.digest("SHA-256",input);
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}

// The predicate and insert run as ONE write statement on D1's primary.
// A separate read-then-increment would allow simultaneous requests to exceed caps.
// Only server-owned model constants go into this predicate. Keep old charges
// in today's total when updating a running installation.
const paidPredicate=`model IN ('${flash}','${plus}','qwen3.5-flash')`;
export const RESERVE_SQL=`INSERT INTO ai_requests
 (request_id,actor_hash,day,feature,model,started_at,lease_until,outcome)
 SELECT ?1,?2,?3,?4,?5,?6,?7,'reserved'
 WHERE (SELECT COUNT(*) FROM ai_requests WHERE day=?3) < ?8
 AND (SELECT COUNT(*) FROM ai_requests WHERE actor_hash=?2 AND day=?3) < ?9
 AND (SELECT COUNT(*) FROM ai_requests WHERE actor_hash=?2 AND started_at>?10) < ?11
 AND NOT EXISTS(SELECT 1 FROM ai_requests WHERE actor_hash=?2 AND started_at>?12)
 AND (SELECT COUNT(*) FROM ai_requests WHERE actor_hash=?2 AND outcome IN ('reserved','cancelled') AND lease_until>?6) < ?13
 AND (SELECT COUNT(*) FROM ai_requests WHERE outcome IN ('reserved','cancelled') AND lease_until>?6) < ?14
 AND (?15 < 0 OR (SELECT COUNT(*) FROM ai_requests WHERE day=?3 AND ${paidPredicate}) < ?15)`;
const COUNTS_SQL=`SELECT
 (SELECT COUNT(*) FROM ai_requests WHERE day=?1) AS site,
 (SELECT COUNT(*) FROM ai_requests WHERE actor_hash=?2 AND day=?1) AS personal,
 (SELECT COUNT(*) FROM ai_requests WHERE actor_hash=?2 AND started_at>?3) AS recent,
 (SELECT MAX(started_at) FROM ai_requests WHERE actor_hash=?2) AS last,
 (SELECT COUNT(*) FROM ai_requests WHERE actor_hash=?2 AND outcome IN ('reserved','cancelled') AND lease_until>?4) AS active_user,
 (SELECT COUNT(*) FROM ai_requests WHERE outcome IN ('reserved','cancelled') AND lease_until>?4) AS active_site`;
type Counts={site:number;personal:number;recent:number;last:number|null;active_user:number;active_site:number};
function blocked(c:Counts,p:BudgetPolicy,now:number):BudgetCode|null{
 if(c.site>=p.siteDaily)return "site_daily";
 if(c.personal>=p.userDaily)return "user_daily";
 if(c.active_user>=p.userConcurrent||c.active_site>=p.siteConcurrent)return "busy";
 if(c.recent>=p.perMinute||(c.last!==null&&now-c.last<p.minIntervalMs))return "rapid";
 return null;
}
async function counts(db:BudgetDB,hash:string,now:number){return db.prepare(COUNTS_SQL).bind(budgetDay(now).day,hash,now-60000,now).first<Counts>();}
export async function paidUsage(db:BudgetDB,day:string){
 const row=await db.prepare(`SELECT COUNT(*) AS used FROM ai_requests WHERE day=?1 AND ${paidPredicate}`).bind(day).first<{used:number}>();
 if(!row)throw Error("Missing model usage");
 return row.used;
}
export async function reserve(db:BudgetDB,hash:string,feature:"dialogue"|"knowledge"|"reflection",model:string,p:BudgetPolicy,now:number,providerLimit=-1){
 const id=crypto.randomUUID();
 const result=await db.prepare(RESERVE_SQL).bind(id,hash,budgetDay(now).day,feature,model.slice(0,120),now,now+45000,p.siteDaily,p.userDaily,now-60000,p.perMinute,now-p.minIntervalMs,p.userConcurrent,p.siteConcurrent,providerLimit).run();
 if(result.meta.changes===1)return {id,code:null};
 const c=await counts(db,hash,now);
 const reason=c?blocked(c,p,now):"unavailable";
 if(!reason&&providerLimit>=0&&await paidUsage(db,budgetDay(now).day)>=providerLimit)
  return {id:null,code:"provider_daily" as const};
 // A competing request may finish between the rejected INSERT and the
 // diagnostic SELECT. Retry under the same deadline and atomic limits.
 const code:BudgetCode=reason??"busy";
 return {id:null,code,canWait:!!c&&code==="busy"&&c.active_user===0&&p.siteConcurrent>0};
}
export const FINISH_SQL=`UPDATE ai_requests SET finished_at=?2,outcome=?3,http_status=?4,prompt_tokens=?5,completion_tokens=?6,total_tokens=?7 WHERE request_id=?1 AND outcome='reserved'`;
export async function finish(db:BudgetDB,id:string,outcome:string,now:number,telemetry:ModelTelemetry){
 // Cancelled calls may still be running upstream: retain their lease until expiry.
 const fields=[id,now,outcome,telemetry.status??null,telemetry.promptTokens??null,telemetry.completionTokens??null,telemetry.totalTokens??null];
 // The existing diagnostic column accepts only fixed codes. A failed dispatch
 // with no HTTP status must never be counted as an invalid model answer.
 const reason=outcome==='fallback'&&telemetry.status===200?ledgerValidationCode(telemetry):
  (outcome==='failed'||outcome==='cancelled')&&telemetry.status===undefined&&isRequestFailure(telemetry.requestFailure)
   ?telemetry.requestFailure:undefined;
 if(reason){
  try{
   await db.prepare(FINISH_SQL.replace(' WHERE ', ',validation_code=?8 WHERE ')).bind(...fields,reason).run();
   return;
  }catch{
   // A preview may still use the previous schema. Preserve the accounting entry
   // even if that installation hasn't run db:init:local yet.
  }
 }
 await db.prepare(FINISH_SQL).bind(...fields).run();
}
function pause(ms:number,signal?:AbortSignal|null){
 return new Promise<void>((resolve,reject)=>{
  signal?.throwIfAborted();
  const timer=setTimeout(()=>{signal?.removeEventListener("abort",cancel);resolve();},ms);
  function cancel(){clearTimeout(timer);reject(signal?.reason);}
  signal?.addEventListener("abort",cancel,{once:true});
 });
}
type EngineResult={engine:string;warning?:string};
export async function metered<T extends EngineResult>(ctx:BudgetContext & {canDispatch?:()=>boolean;callerSignal?:AbortSignal},feature:"dialogue"|"knowledge"|"reflection",config:ModelConfig|null,work:(config:ModelConfig|null,transport:typeof fetch)=>Promise<T>):Promise<T&{budgetCode?:BudgetCode;reflectionWaitMs?:number}>{
 let id:string|null=null,code:BudgetCode|undefined,telemetry:ModelTelemetry={},providerFailed=false,attempted=false;
 let reflectionReadyAt:number|undefined;
 const now=ctx.now??Date.now;
 const guarded:typeof fetch=async(input,init)=>{
  // Reserve only when generation really needs a provider; deterministic paths are free.
  if(attempted)throw Error("Only one provider attempt is allowed");attempted=true;
  if(init?.signal?.aborted)throw init.signal.reason;
  if(!ctx.userId)code="signin";else if(!ctx.db||!ctx.policy)code="unavailable";
  if(!code){
   try{
    const hash=await actorHash(ctx.userId!);
    const policy=ctx.policy!;
    const ceiling=config!.provider==="bailian"?(policy.bailianDaily??1000):-1;
    // Wait only for competing visitors. Recheck the same atomic SQL predicate
    // so the cap also holds across isolates. No reservation while waiting.
    const until=Date.now()+Math.min(policy.queueMs??0,Math.max(0,(config!.timeoutMs??18000)-1000));
    for(let retry=0;;retry++){
     init?.signal?.throwIfAborted();
     const startedAt=now();
     const booking=await reserve(ctx.db!,hash,feature,config!.model,policy,startedAt,ceiling);
     id=booking.id;
     code=booking.code??undefined;
     if(id&&feature==="dialogue")reflectionReadyAt=startedAt+policy.minIntervalMs;
     if(!('canWait' in booking)||!booking.canWait||retry>=6||Date.now()>=until)break;
     await pause(Math.min(until-Date.now(),90+retry*95+Math.random()*40),init?.signal);
    }
   }catch{init?.signal?.throwIfAborted();code="unavailable";}
  }
  if(code)throw Error("Model budget unavailable");
  // A reservation is an attempt only once the transport is called. A signal
  // can fire during D1 admission, or another visitor can receive Retry-After.
  // Never refund a dispatched call, including one cancelled after dispatch.
  if(init?.signal?.aborted||ctx.canDispatch?.()===false){
   if(id&&ctx.db){
    const unused=id;
    id=null;
    reflectionReadyAt=undefined;
    try{
     await ctx.db.prepare("DELETE FROM ai_requests WHERE request_id=?1 AND outcome='reserved'").bind(unused).run();
    }catch{
     // If the store is unavailable the conservative lease remains in force.
     code="unavailable";
    }
   }
   init?.signal?.throwIfAborted();
   throw Error("Model no longer available");
  }
  try{return await (ctx.transport??fetch)(input,init);}catch(error){
   providerFailed=true;
   // Classify only after dispatch. A provider error message can contain user
   // input or a credential, and even its name does not prove a local timeout.
   const aborted=ctx.callerSignal?.aborted?ctx.callerSignal:init?.signal;
   telemetry.requestFailure=!aborted?.aborted?'request_network':
    aborted.reason?.name!=='TimeoutError'?'request_cancelled':
    ctx.callerSignal?.aborted?'request_deadline':'request_timeout';
   config?.observe?.({requestFailure:telemetry.requestFailure});
   throw error;
  }
 };
 const observed=config?{...config,observe:(event:ModelTelemetry)=>{// Preserve the first (most specific) failure if a higher layer falls back too.
  const first=telemetry.validationCode;
  telemetry={...telemetry,...event,...(first?{validationCode:first,reason:telemetry.reason}:{})};
  config.observe?.(event);}}:null;
 let result:T;
 try{result=await work(observed,guarded);}catch(error){if(id&&ctx.db){try{await finish(ctx.db,id,"cancelled",now(),telemetry);}catch{}}throw error;}
 if(id&&ctx.db){const outcome=providerFailed||(telemetry.status??200)>=400?"failed":result.engine==="model"?"model":"fallback";try{await finish(ctx.db,id,outcome,now(),telemetry);}catch{/* Reservation stays counted and leased if persistence is unavailable. */}}
 if(code)return {...result,warning:messages[code],budgetCode:code};
 return reflectionReadyAt===undefined?result:{...result,reflectionWaitMs:Math.max(0,reflectionReadyAt-now())};
}
export async function usageSnapshot(ctx:BudgetContext,configured:boolean){
 const now=(ctx.now??Date.now)(),p=ctx.policy;const base={configured,guest:ctx.guest===true,limit:p?.userDaily??0,resetsAt:budgetDay(now).resetsAt};
 if(!ctx.userId)return {...base,available:false,requiresSignIn:true,message:messages.signin};
 if(!ctx.db||!p)return {...base,available:false,message:messages.unavailable};
 try{
  const hash=await actorHash(ctx.userId),c=await counts(ctx.db,hash,now);if(!c)throw Error("Missing usage");
  const stats=await ctx.db.prepare(`SELECT COUNT(*) AS attempts, SUM(CASE WHEN outcome='model' THEN 1 ELSE 0 END) AS succeeded, SUM(CASE WHEN outcome IN ('failed','fallback','cancelled') OR (outcome='reserved' AND lease_until<=?3) THEN 1 ELSE 0 END) AS failures, SUM(total_tokens) AS tokens, SUM(CASE WHEN total_tokens IS NULL THEN 1 ELSE 0 END) AS unknown_tokens FROM ai_requests WHERE actor_hash=?1 AND day=?2`).bind(hash,budgetDay(now).day,now).first<{attempts:number;succeeded:number|null;failures:number|null;tokens:number|null;unknown_tokens:number|null}>();
  const reason=blocked(c,p,now);return {...base,available:configured&&!reason,used:c.personal,remaining:Math.max(0,p.userDaily-c.personal),succeeded:stats?.succeeded??0,failures:stats?.failures??0,tokens:stats?.tokens??null,unknownTokens:stats?.unknown_tokens??0,message:!configured?"尚未连接模型，可继续使用预设演练与资料检索。":reason?messages[reason]:ctx.guest?"无需登录即可体验智能问答、情境对话与AI复盘，三项功能共用体验额度。":"对话、资料整理与AI复盘共用额度。"};
 }catch{return {...base,available:false,message:messages.unavailable};}
}
