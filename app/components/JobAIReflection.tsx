"use client";
import {useEffect,useRef,useState} from 'react';
import {Loader2,Sparkles} from 'lucide-react';
import type {JobRun} from '@/lib/job-workshop';
import {jobReviewInput,jobReviewBasis,matchesJobReviewBasis,jobReflectionContext,type JobReviewInput} from '@/lib/job-reflection';
import type {TradeReviewInput} from '@/lib/trade-reflection';
import {validateContextSelection,type ReflectionContext} from '@/lib/reflection-context';
import {isReflectionRecord,type ReflectionRecord,type ReviewFeedback} from '@/lib/reflection-types';
import {waitForWorkshopReflection} from '@/lib/workshop-chat-client';

export function JobAIReflection({run,onSave}:{run:JobRun;onSave:(record:ReflectionRecord)=>boolean}){
 const input=jobReviewInput(run),basis=jobReviewBasis(input),context=jobReflectionContext(input);
 const saved=isReflectionRecord(run.reflection)&&matchesJobReviewBasis(input,run.reflection.basis)&&validateContextSelection(run.reflection.selection,context)?run.reflection:undefined;
 return <RecordedAIReflection request={{jobInput:input}} basis={basis} context={context} saved={saved} onSave={onSave} returnTo={'/review?run='+run.id}/>;
}

type ReflectionProps={
 request:{jobInput:JobReviewInput}|{tradeInput:TradeReviewInput};
 basis:string;context:ReflectionContext;saved?:ReflectionRecord;
 onSave:(record:ReflectionRecord)=>boolean;returnTo:string;jumpId?:string;
};

export function recordedReflectionStatus(saved?:ReflectionRecord){
 return saved?(saved.selection.engine==='model'?'AI整理 · 已保存':'规则摘要 · 已保存'):'尚未生成';
}

export function RecordedAIReflection({request,basis,context,saved,onSave,returnTo,jumpId}:ReflectionProps){
 const trade='tradeInput' in request;
 const [consent,setConsent]=useState(false),[phase,setPhase]=useState<'preparing'|'generating'|null>(null),[error,setError]=useState(''),[signin,setSignin]=useState(false);
 const pending=useRef<AbortController|null>(null);useEffect(()=>()=>pending.current?.abort(),[]);
 const selected=saved?.selection.focusIds.map(id=>context.candidates.find(c=>c.id===id)!).filter(Boolean)??[];
 const factor=context.hypotheses.find(h=>h.id===saved?.selection.factorId);
 const decisionReview=context.decisionReview;
 const reasonFeedback=saved?.selection.reasonFeedback;
 const reasonFocus=context.reason?.focuses.find(focus=>focus.id===reasonFeedback?.focusId);
 const canGenerate=!saved||saved.selection.engine==='rules'||Boolean(context.reason&&!reasonFocus);
 function evidence(ids:string[]){return <details><summary>查看这条整理的依据</summary>{ids.map(id=>{const e=context.evidence.find(x=>x.id===id);return e?<div className="job-ai-evidence" key={id}><strong>{e.title}</strong><p>{e.text}</p></div>:null;})}</details>;}
 async function generate(){
  if(!consent||pending.current)return;const ctl=new AbortController();pending.current=ctl;setError('');setSignin(false);
  try{
   const wait=waitForWorkshopReflection(ctl.signal);
   if(wait){setPhase('preparing');await wait;}
   ctl.signal.throwIfAborted();
   setPhase('generating');
   const response=await fetch('/api/reflection',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...request,consent:true}),signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(25000)])});
   const payload=await response.json();if(ctl.signal.aborted)return;
   if(!payload||typeof payload!=='object')throw Error('复盘返回格式不正确，已保留操作摘要。');const raw=payload as Record<string,unknown>;
   if(!response.ok)throw Error(typeof raw.error==='string'?raw.error:'AI复盘暂未完成，请稍后重试。');
   const selection=validateContextSelection(raw,context);if(!selection||(raw.engine!=='model'&&raw.engine!=='rules'))throw Error('返回内容无法与本轮依据对应，已保留操作摘要。');
   setSignin(raw.budgetCode==='signin');
   if(saved?.selection.engine==='model'&&raw.engine==='rules')throw Error('这次未能重新整理，之前保存的复盘可以继续查看。');
   const feedback=saved?.selection.factorId===selection.factorId?saved?.feedback:undefined;
   const record:ReflectionRecord={basis,createdAt:new Date().toISOString(),selection:{engine:raw.engine,...selection,...(raw.engine==='rules'?{warning:typeof raw.warning==='string'?raw.warning.slice(0,400):'本次未获得模型整理，显示规则摘要；可稍后重试。'}:{})},practice:saved?.practice??[],...(feedback?{feedback}:{})};
   if(!onSave(record))throw Error('复盘未能保存，请检查浏览器存储后重试。');
  }catch(e){if(!ctl.signal.aborted)setError(e instanceof Error&&e.name==='TimeoutError'?'等待超时，下面的操作摘要仍可查看，请稍后重试。':e instanceof Error?e.message:'连接暂不可用，下面的操作摘要仍可查看。');}
  finally{if(pending.current===ctl){pending.current=null;setPhase(null);}}
 }
 function feedback(status:ReviewFeedback['status']){if(saved&&!onSave({...saved,feedback:{status,note:'',at:new Date().toISOString()}}))setError('确认结果未能保存，请重试。');}
 return <section className="job-ai-reflection" aria-label="AI复盘" id={saved?jumpId:undefined} tabIndex={saved&&jumpId?-1:undefined}>
  <header><div><span className="job-section-kicker"><Sparkles size={15}/>结合本轮依据</span><h2>AI复盘</h2></div><span className="job-ai-badge">{recordedReflectionStatus(saved)}</span></header>
  {decisionReview&&<div className="job-ai-decision">
   <dl><div><dt>查过的材料</dt><dd>{decisionReview.checked}</dd></div>
    <div><dt>提交的依据</dt><dd>{decisionReview.cited}</dd></div>
    <div><dt>你的决定</dt><dd>{decisionReview.decision}</dd></div></dl>
   <h3>依据能支持什么</h3><p>{decisionReview.assessment}</p>
   <h3>下一步</h3><p>{decisionReview.next}</p>
  </div>}
  {reasonFocus&&reasonFeedback&&<article className="job-ai-focus job-ai-reason">
   <h3>回应你的判断理由</h3><blockquote>{reasonFeedback.quote}</blockquote><p>{reasonFocus.text}</p>
   {reasonFocus.evidenceIds.length>0&&evidence(reasonFocus.evidenceIds)}
  </article>}
  {selected.length>0&&<details className="job-ai-selected"><summary>查看整理重点与原始依据</summary>
   {selected.map(f=><article className="job-ai-focus" key={f.id}><h3>{f.title}</h3><p>{f.text}</p>{evidence(f.evidenceIds)}</article>)}
  </details>}
  {saved?.selection.warning&&<p className="job-ai-notice" role="status">{saved.selection.warning}</p>}
  {factor&&<div className="job-ai-factor"><h3>{factor.title} · {saved?.feedback?({confirm:'已确认',reject:'已修正',unsure:'暂未确定'}[saved.feedback.status]):'待你确认'}</h3><p>{saved?.feedback?.status==='reject'?'你已表示不符合，后续不沿用这条解释。':factor.question}</p>{evidence(factor.evidenceIds)}<div className="job-ai-feedback" role="group" aria-label="确认或修正AI复盘">{([['confirm','符合'],['reject','不符合'],['unsure','还不确定']] as const).map(([id,label])=><button key={id} aria-pressed={saved?.feedback?.status===id} onClick={()=>feedback(id)}>{label}</button>)}</div>{saved?.feedback&&<p role="status">你的{saved.feedback.status==='confirm'?'确认':saved.feedback.status==='reject'?'修正':'保留判断'}已保存，可随时更改。</p>}</div>}
  {canGenerate&&<div className="job-ai-generate" id={!saved?jumpId:undefined} tabIndex={!saved&&jumpId?-1:undefined} role={!saved&&jumpId?'group':undefined} aria-label={!saved&&jumpId?'生成 AI 复盘':undefined}><label><input type="checkbox" checked={consent} onChange={e=>{
   setConsent(e.target.checked);
   if(!e.target.checked)pending.current?.abort();
  }}/>同意将本轮操作摘要、提交的判断和已保存的理由发送至已配置的模型服务</label><small>不发送聊天原文{trade?'或截图':''}。最多使用 1 次智能回复额度。生成结果会保存在本轮记录中。</small><button className="job-ai-generate-button" disabled={!consent||Boolean(phase)} onClick={()=>void generate()}>{phase?<><Loader2 size={16} className="spin"/><span role="status">{phase==='preparing'?'正在准备复盘…':'正在整理…'}</span></>:<><Sparkles size={16}/>{saved?.selection.engine==='model'?'重新整理理由':saved?'重试AI复盘':'生成AI复盘'}</>}</button></div>}
  {signin&&<a className="job-ai-signin" href={'/signin-with-chatgpt?return_to='+encodeURIComponent(returnTo)}>登录并启用AI复盘</a>}
  {error&&<p className="job-ai-notice" role="status">{error}</p>}
 </section>;
}
