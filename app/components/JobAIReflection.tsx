"use client";
import {serviceNotice,savedReviewNotice} from "@/lib/provider-labels";
import {postAI,requireActive} from "@/lib/ai-client";
import {useEffect,useRef,useState} from 'react';
import {Sparkles} from 'lucide-react';
import type {FlowStage} from '@/lib/flow-stream';
import {WorkshopThinking} from './StreamingText';
import styles from './RecordTools.module.css';
import {ReviewCoach} from './ReviewCoach';
import {ReviewGoal} from './ReviewGoal';
import {recordedReflectionStatus,reflectionAction} from './records-view';
export {recordedReflectionStatus} from './records-view';
import type {StoryRun} from '@/lib/story-branches';
import type {JobRun} from '@/lib/job-workshop';
import {jobReviewInput,jobReviewBasis,matchesJobReviewBasis,jobReflectionContext,type JobReviewInput} from '@/lib/job-reflection';
import type {TradeReviewInput} from '@/lib/trade-reflection';
import {validateContextSelection,type ReflectionContext} from '@/lib/reflection-context';
import {isReflectionRecord,type ReflectionRecord,type ReviewFeedback} from '@/lib/reflection-types';
import {waitForWorkshopReflection} from '@/lib/workshop-chat-client';

export function JobAIReflection({run,history,onSave,canPersist=true}:{run:JobRun;history:JobRun[];onSave:(record:ReflectionRecord)=>boolean;canPersist?:boolean}){
 const input=jobReviewInput(run),basis=jobReviewBasis(input),context=jobReflectionContext(input);
 const saved=isReflectionRecord(run.reflection)&&matchesJobReviewBasis(input,run.reflection.basis)&&validateContextSelection(run.reflection.selection,context)?run.reflection:undefined;
 return <RecordedAIReflection jumpId="job-ai-reflection" run={run} history={history} request={{jobInput:input}} basis={basis} context={context} saved={saved} canPersist={canPersist} onSave={onSave} returnTo={'/review?run='+run.id}/>;
}

type ReflectionProps={
 run:StoryRun;history:StoryRun[];
 request:{jobInput:JobReviewInput}|{tradeInput:TradeReviewInput};
 basis:string;context:ReflectionContext;saved?:ReflectionRecord;
 onSave:(record:ReflectionRecord)=>boolean;returnTo:string;jumpId?:string;canPersist?:boolean;
};

class ReflectionNotice extends Error {}

export function RecordedAIReflection({run,history,request,basis,context,saved,onSave,jumpId,canPersist=true}:ReflectionProps){
 const [note,setNote]=useState(saved?.feedback?.note??'');
 const trade='tradeInput' in request;
 const [consent,setConsent]=useState(false),[phase,setPhase]=useState<'preparing'|'generating'|null>(null),[error,setError]=useState(''),[signin,setSignin]=useState(false);
 const [stage,setStage]=useState<FlowStage>('reviewing');
 const pending=useRef<AbortController|null>(null);useEffect(()=>()=>pending.current?.abort(),[]);
 const selected=saved?.selection.focusIds.map(id=>context.candidates.find(c=>c.id===id)!).filter(Boolean)??[];
 const factor=context.hypotheses.find(h=>h.id===saved?.selection.factorId);
 const episode=context.candidates.find(c=>c.id==='episode-choice');
 const turns=context.evidence.find(e=>e.id==='episode-turns');
 const decisionReview=context.decisionReview;
 const reasonFeedback=saved?.selection.reasonFeedback;
 const reasonFocus=context.reason?.focuses.find(focus=>focus.id===reasonFeedback?.focusId);
 const canGenerate=canPersist&&(!saved||saved.selection.engine==='rules'||Boolean(context.reason&&!reasonFocus));
 function evidence(ids:string[]){return <details><summary>查看这条整理的依据</summary>{ids.map(id=>{const e=context.evidence.find(x=>x.id===id);return e?<div className="job-ai-evidence" key={id}><strong>{e.title}</strong><p>{e.text}</p></div>:null;})}</details>;}
 async function generate(){
  if(!canGenerate||!consent||pending.current)return;const ctl=new AbortController();pending.current=ctl;setStage('reviewing');setError('');setSignin(false);
  try{
   const wait=waitForWorkshopReflection(ctl.signal);
   if(wait){setPhase('preparing');await wait;}
   requireActive(ctl.signal);
   setPhase('generating');
   const {response,data:payload}=await postAI('/api/reflection',{...request,consent:true},ctl.signal,25000,setStage);
   if(ctl.signal.aborted)return;
   if(!payload||typeof payload!=='object')throw Error('复盘返回格式不正确，已保留操作摘要。');const raw=payload as Record<string,unknown>;
   if(!response.ok)throw new ReflectionNotice(serviceNotice(raw,'AI 复盘暂未完成，请稍后重试。'));
   const selection=validateContextSelection(raw,context);if(!selection||(raw.engine!=='model'&&raw.engine!=='rules'))throw new ReflectionNotice('返回内容无法与本轮依据对应，已保留操作摘要。');
   setSignin(raw.budgetCode==='signin');
   if(saved?.selection.engine==='model'&&raw.engine==='rules')throw new ReflectionNotice('这次未能重新整理，之前保存的复盘可以继续查看。');
   const feedback=saved?.selection.factorId===selection.factorId?saved?.feedback:undefined;
   const record:ReflectionRecord={basis,createdAt:new Date().toISOString(),selection:{engine:raw.engine,...selection,...(raw.engine==='rules'?{warning:serviceNotice(raw)}:{})},practice:saved?.practice??[],...(feedback?{feedback}:{})};
   if(!onSave(record))throw new ReflectionNotice('复盘未能保存，请检查浏览器存储后重试。');
   if(!feedback)setNote('');
  }catch(e){if(!ctl.signal.aborted)setError(e instanceof Error&&e.name==='TimeoutError'?'等待超时，本轮操作摘要仍可查看，请稍后重试。':e instanceof ReflectionNotice?e.message:'复盘暂未完成，本轮操作摘要仍可查看。');}
  finally{if(pending.current===ctl){pending.current=null;setPhase(null);}}
 }
 function feedback(status:ReviewFeedback['status']){
  if(!saved)return;
  const ok=onSave({...saved,feedback:{status,note:note.trim(),at:new Date().toISOString()}});
  setError(ok?'':'确认结果未能保存，请重试。');
 }
 return <section className="job-ai-reflection" aria-label="AI复盘" id={jumpId} tabIndex={jumpId?-1:undefined}>
  <header><div><span className="job-section-kicker"><Sparkles size={15}/>结合本轮依据</span><h2>AI复盘</h2></div><span className="job-ai-badge">{recordedReflectionStatus(saved)}</span></header>
  {decisionReview&&<div className="job-ai-decision">
   <dl><div><dt>查过的材料</dt><dd>{decisionReview.checked}</dd></div>
    <div><dt>提交的依据</dt><dd>{decisionReview.cited}</dd></div>
    <div><dt>你的决定</dt><dd>{decisionReview.decision}</dd></div></dl>
   <h3>依据能支持什么</h3><p>{decisionReview.assessment}</p>
   <ReviewGoal run={run} history={history} next={decisionReview.next}/>
  </div>}
  {episode&&turns&&<article className="job-ai-focus" aria-label="本轮对话选择">
   <h3>{turns.title}</h3>
   {turns.text.split('\n').map((line,index)=><p key={index}>{line}</p>)}
   <p>{episode.text}</p>
  </article>}
  {reasonFocus&&reasonFeedback&&<article className="job-ai-focus job-ai-reason">
   <h3>回应你的判断理由</h3><blockquote>{reasonFeedback.quote}</blockquote><p>{reasonFocus.text}</p>
   {reasonFocus.evidenceIds.length>0&&evidence(reasonFocus.evidenceIds)}
  </article>}
  {selected.length>0&&<details className="job-ai-selected"><summary>查看整理重点与原始依据</summary>
   {selected.map(f=><article className="job-ai-focus" key={f.id}><h3>{f.title}</h3><p>{f.text}</p>{evidence(f.evidenceIds)}</article>)}
  </details>}
  {saved?.selection.warning&&<p className="job-ai-notice" role="status">{savedReviewNotice(saved.selection.warning)}</p>}
  {factor&&<div className="job-ai-factor"><h3>{factor.title} · {saved?.feedback?({confirm:'已确认',reject:'已修正',unsure:'暂未确定'}[saved.feedback.status]):'待你确认'}</h3><p>{saved?.feedback?.status==='reject'?'你已表示不符合，后续不沿用这条解释。':factor.question}</p>{evidence(factor.evidenceIds)}<label>补充你的想法（选填，仅保存在本机）<textarea placeholder="选下方的判断时一起保存" rows={2} maxLength={300} value={note} disabled={!!phase} onChange={e=>setNote(e.target.value)}/></label>{note.trim()!==(saved?.feedback?.note??'')&&<small role="status">补充内容尚未保存，请选择下方一项提交。</small>}<div className="job-ai-feedback" role="group" aria-label="确认或修正AI复盘">{([['confirm','符合'],['reject','不符合'],['unsure','还不确定']] as const).map(([id,label])=><button key={id} aria-pressed={saved?.feedback?.status===id} disabled={!!phase} onClick={()=>feedback(id)}>{label}</button>)}</div>{saved?.feedback&&note.trim()===saved.feedback.note&&<p role="status">你的{saved.feedback.status==='confirm'?'确认':saved.feedback.status==='reject'?'修正':'保留判断'}已保存，可随时更改。</p>}</div>}
  {!canPersist&&<p role="status" className="job-ai-notice">本轮决定尚未确认保存，暂时无法生成 AI 复盘或保存练习。仍可回看操作摘要和判断依据。</p>}
  {canGenerate&&<div className="job-ai-generate" role="group" aria-label="生成 AI 复盘">
   <details className={styles.disclosure}><summary>查看将发送的内容</summary>
    <p>系统会根据操作记录、判断和剧情选择整理证据。涉及费用条件、任务范围或流水归属时，只发送相应的选项摘要，供模型挑选复盘重点与练习方向。聊天原文、上传图片和复盘备注不会随此次请求发送。</p>
    {context.reason&&<p><strong>已保存的判断理由将按原文发送</strong><br/>{context.reason.text}</p>}
    <p>请确认内容不含个人信息。你也可以直接完成下方练习。</p>
    <details><summary>查看本轮操作和判断摘要</summary>
     <p>系统会发送情境、操作与所选条件的编号。下方按演练中的含义展示，便于核对。</p>
     <dl className={styles.reviewSummary}>
      <div><dt>演练情境</dt><dd>{'tradeInput' in request?(request.tradeInput.scenario==='refund'?'校园二手交易 · 订单退款':'校园二手交易 · 教材交付'):(request.jobInput.mode==='learning'?'求职兼职 · 群内招聘':'求职兼职 · 入职面试')}</dd></div>
      {context.evidence.filter(item=>item.id!=='trace'&&item.id!==('jobInput' in request?request.jobInput:request.tradeInput).selfReport?.id).map(item=><div key={item.id}><dt>{item.title}</dt><dd>{item.text}</dd></div>)}
     </dl>
    </details>
   </details>
   <label><input type="checkbox" checked={consent} onChange={e=>{
   setConsent(e.target.checked);
   if(!e.target.checked)pending.current?.abort();
  }}/>同意将本轮操作摘要{turns||context.evidence.some(e=>['dialogue-terms','job-fee-condition','job-task-scope','trade-payment-trace'].includes(e.id))?'（含剧情选项和约定摘要）':''}、提交的判断和已保存的理由发送至已配置的模型服务</label><small>不发送聊天原文{trade?'或截图':''}。按模型请求次数计入额度，自动切换时可能使用多次。生成结果会保存在本轮记录中。</small><button className="job-ai-generate-button" disabled={!consent||Boolean(phase)} onClick={()=>void generate()}>{phase?<WorkshopThinking stage={stage}/>:<><Sparkles size={16}/>{reflectionAction(saved)}</>}</button></div>}
  {signin&&<p className="job-ai-notice" role="status">登录后可使用 AI 复盘。本轮操作摘要和判断依据仍可查看。</p>}
  {error&&<p className="job-ai-notice" role="status">{error}</p>}
  <ReviewCoach run={run} history={history} context={context} basis={basis} saved={saved} busy={!!phase||!canPersist} onSave={onSave}/>
 </section>;
}
