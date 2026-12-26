"use client";

import {useEffect,useRef,useState} from 'react';
import {ArrowRight,BookOpen,RotateCcw} from 'lucide-react';
import {lessons,learningKey,readLearning} from '@/lib/learning';
import {practiceLesson,practiceRows,tracks,type Track} from '@/lib/coaching-plan';
import type {ReflectionContext} from '@/lib/reflection-context';
import type {ReflectionRecord} from '@/lib/reflection-types';
import type {StoryRun} from '@/lib/story-branches';
import {alternatives,conversationMoment,progressFor,saveAnswer} from '@/lib/review-journey';
import {ReviewReference} from './ReviewReference';
import {skillFollowup} from '@/lib/skill-progress';
import {practiceTransfer,reviewFeedback} from '@/lib/review-feedback';
import styles from './ReviewCoach.module.css';

type Props={run:StoryRun;history:StoryRun[];context:ReflectionContext;basis:string;saved?:ReflectionRecord;
 sample?:boolean;example?:boolean;busy:boolean;onSave:(record:ReflectionRecord)=>boolean};

export function ReviewCoach({run,history,context,basis,saved,busy,onSave,sample=false,example=false}:Props){
 const [manual,setManual]=useState<Track>(),[action,setAction]=useState(''),[error,setError]=useState('');
 const [requested]=useState(()=>typeof window==='undefined'?null:new URLSearchParams(window.location.search).get('topic'));
 const [completed]=useState(()=>{
  if(sample)return [];
  try{return readLearning(JSON.parse(localStorage.getItem(learningKey)||'null')).completed;}catch{return [];}
 });
 const practice=useRef<HTMLElement>(null);
 const focusAnswer=useRef<string|null>(null);
 useEffect(()=>{
  if(location.hash!=='#review-practice')return;
  const frame=requestAnimationFrame(()=>{
   practice.current?.focus({preventScroll:true});
   practice.current?.scrollIntoView();
  });
  return ()=>cancelAnimationFrame(frame);
 },[]);
 useEffect(()=>{
  if(!focusAnswer.current)return;
  const result=document.getElementById(focusAnswer.current);
  focusAnswer.current=null;
  if(!result)return;
  result.focus({preventScroll:true});
  result.scrollIntoView({block:'nearest'});
 },[saved?.practice]);
 const options=context.training??[];
 const goal=reviewFeedback(run,history)?.goal;
 const selectedAI=saved?.selection.engine==='model'?options.find(t=>t.id===saved.selection.trainingId):undefined;
 const recommended=options.find(t=>t.id===goal?.track)??selectedAI??options[0];
 const recent=saved?.practice.at(-1)?.caseId;
 const resume=options.find(t=>practiceRows(t.id,saved?.practice??[]).some(row=>row.answer&&row.item.id===recent));
 const topic=options.find(t=>t.id===manual)??options.find(t=>t.id===requested)??resume??recommended;
 if(!topic)return null;
 const lesson=lessons.find(l=>l.id===practiceLesson(topic.id,topic.focusId))!;
 const params=new URLSearchParams({lesson:lesson.id,fromReview:'logs' in run?'job':'trade',run:run.id,topic:topic.id});
 if(lesson.id!==tracks[topic.id].lesson)params.set('reviewLesson',lesson.id);
 const href='/learn?'+params;
 const moment=conversationMoment(run,topic.id);
 const earlier=moment?.earlier;
 const follow=sample?undefined:skillFollowup(run,history);
 const job='logs' in run;
 const comparison=progressFor(run,history);
 const paths=alternatives(run),preview=paths.find(p=>p.action===action)??paths[0];
 const rows=practiceRows(topic.id,saved?.practice??[],topic.focusId),next=rows.find(r=>!r.answer);
 const transfer=!next&&practiceTransfer(run,topic.id,rows.map(row=>row.correct===true));
 const ai=selectedAI?.id===topic.id;
 function locate(){
  const panel=document.getElementById('branch-replay');
  if(panel&&moment?.index)panel.dispatchEvent(new CustomEvent('reviewpoint',{detail:{id:run.id,index:moment.index}}));
 }
 function answer(id:string,index:number){
  const record=saveAnswer(saved,basis,context,topic.id,id,index);
  if(!record||!onSave(record)){
   setError('未能保存这道题，请检查本机存储后重试。');
   return;
  }
  focusAnswer.current='practice-answer-'+id;
  setError('');
 }
 return <section ref={practice} className={styles.coach} id="review-practice" tabIndex={-1} aria-label="本轮针对性练习">
  <header><h2>下一步练什么</h2><small>{ai?'AI 推荐':topic.id===recommended.id?'根据本轮操作推荐':'自选方向'}</small></header>
  <div className={styles.tabs} role="group" aria-label="练习方向">{options.map(t=><button key={t.id} aria-pressed={topic.id===t.id} onClick={()=>{setManual(t.id);setError('');}}>{t.title}{t.id===recommended.id&&options.length>1?' · 推荐':''}</button>)}</div>
  {goal&&topic.id===goal.track&&<p className={styles.goal}><strong>优先练习 · {goal.skill}</strong>　{goal.observed}
   {selectedAI&&selectedAI.id!==goal.track&&<small>AI 还建议练习「{selectedAI.title}」。可以在上方切换。</small>}</p>}
  <p>{topic.why}</p>
  {moment&&<div className={styles.quote}><small>{sample?"样本第":"你在第"} {moment.round} 轮{sample?"发言":"说 · 仅在本机引用"}</small>
   <blockquote>{moment.quote}</blockquote>{moment.reply&&<p>对方回复　{moment.reply}</p>}
   {moment.note&&<p className={styles.effect}>{moment.note}</p>}
   {earlier&&<details className={styles.earlier}><summary>对照第 {earlier.round} 轮的说法</summary>
    <blockquote>{earlier.quote}</blockquote>{earlier.reply&&<p>当时的回复　{earlier.reply}</p>}
    <small>两次都谈到了这个话题。对照原话，看看最后的决定用上了哪条依据。</small>
   </details>}
   {!sample&&moment.alternative&&<details className={styles.earlier}>
    <summary>如果第 {moment.round} 轮换一种说法</summary>
    <blockquote>{moment.alternative.say}</blockquote><p>模拟回应　{moment.alternative.reply}</p>
    <small>只使用那一轮之前的材料推演下一句，原记录和最终决定保持不变。</small>
   </details>}
  </div>}
  <div className={styles.quiz}><header><strong>换个情境试试</strong><small aria-live="polite">已作答 {rows.filter(r=>r.answer).length} / {rows.length}</small></header>
   <progress value={rows.filter(r=>r.answer).length} max={rows.length} aria-label="本组练习进度"/>
   {rows.map(({item,answer:given,correct},i)=>!given&&item!==next?.item?null:
    <div key={item.id} className={styles.question}>
     <h3>{i+1}. {item.prompt}</h3>
     {given?<div role="status" id={'practice-answer-'+item.id} tabIndex={-1} data-result={correct?"correct":"retry"}><p>你选了「{item.options[Number(given.choiceId)]}」</p><strong>{correct?'这一步判断正确':'再想一想 · '+item.options[item.correct]}</strong><p>{item.explanation}</p></div>:
      item.options.map((o,index)=><button key={o} disabled={busy} onClick={()=>answer(item.id,index)}>{o}</button>)}
    </div>)}
   {error&&<p role="alert">{error}</p>}
   {sample&&<p role="status">这里的作答仅供体验，离开预览后不会保存。</p>}
   {!sample&&transfer&&<div role="status" className={styles.transfer}>
    <strong>{transfer.lead}</strong><p>{transfer.prompt}</p>
   </div>}
   {example?<a href="/simulation"><ArrowRight size={15}/>自己试一轮</a>:sample?<a href="/records#verification-trend"><ArrowRight size={15}/>回看核查趋势</a>:<>
    {!next&&<a href={href+"&tab=quiz&scope="+encodeURIComponent(lesson.id)}><BookOpen size={15}/>继续练习「{lesson.title}」专题题库</a>}
    <a href="#branch-replay" onClick={locate}><RotateCcw size={15}/>{moment?.index?'回到第 '+moment.round+' 轮发言前，查看重试节点':'回到关键节点重试'}</a>
   </>}
  </div>
  {topic.focusId!=='task-scope'&&<ReviewReference key={topic.id} track={topic.id}
    callback={job&&run.logs.some(l=>l.action==='sender')} official={job&&run.mode==='authorized'}/>}
  {!sample&&<a className={styles.lesson} href={href}><BookOpen size={18}/><span>{completed.includes(lesson.id)?'温习已学课程':'学一课'} · {lesson.title}</span><ArrowRight size={16}/></a>}
  <div className={styles.summary}><div className={styles.compare}>
   <h3>{comparison.retry?'与原结局对照':'核查习惯'}</h3>
   <small>{comparison.retry?(comparison.count?'同一案例的重试，不计入独立演练次数。':'找不到原记录，仅展示本次重试。'):comparison.count?'对照此前 '+comparison.count+' 次同类演练，变化以上一次为准。':'目前没有更早的同类演练，先记录这次核查情况。'}</small>
   {comparison.rows.map(c=><div key={c.label}><span>{c.label}</span><strong>{!c.seen?'未查看':c.cited===undefined?'已查看':c.cited?'已引用':'查过未引用'}</strong><span>{c.delta}</span></div>)}
   {comparison.repeated.length>0&&<p>最近 {comparison.count+1} 次里，{comparison.repeated.map(c=>c.label+'漏查 '+c.missed+' 次').join('，')}。下次先核对{comparison.repeated.reduce((a,b)=>a.missed>=b.missed?a:b).label}。</p>}
   {follow?<div className={styles.follow} data-status={follow.status}>
    <strong>{follow.status==='verified'?'这次有记录支持进步':follow.status==='missed'?'这项目标仍需练习':'暂时无法验证变化'}</strong>
    <p>{follow.note}</p>
    <a href={(job?'/review':'/simulation/trade')+'?run='+encodeURIComponent(follow.previousId)+'&topic='+follow.track+'#review-practice'}>查看上次练习</a>
   </div>:comparison.note&&<p>{comparison.note}</p>}
   {!follow&&comparison.practiced>0&&<p>上次复盘后已做 {comparison.practiced} 道练习。这里仅比较核查行为，单次变化还不能说明已经掌握。</p>}
  </div>
  {preview&&<div className={styles.preview}><label>如果最后改选<select aria-label="推演其他行动" value={preview.action} onChange={e=>setAction(e.target.value)}>{paths.map(p=><option key={p.action}>{p.action}</option>)}</select></label>
   <div aria-live="polite"><h3>模拟结局 · {preview.title}</h3><p>{preview.detail}</p></div><small>沿用本轮材料、对话和判断，仅推演另一种行动，不写入学习记录。</small></div>}
  </div>
 </section>;
}
