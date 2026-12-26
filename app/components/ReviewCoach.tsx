"use client";

import {useEffect,useState} from 'react';
import {ArrowRight,BookOpen,RotateCcw} from 'lucide-react';
import {lessons,learningKey,readLearning} from '@/lib/learning';
import {practiceRows,tracks,type Track} from '@/lib/coaching-plan';
import type {ReflectionContext} from '@/lib/reflection-context';
import type {ReflectionRecord} from '@/lib/reflection-types';
import type {StoryRun} from '@/lib/story-branches';
import {alternatives,conversationMoment,progressFor,saveAnswer} from '@/lib/review-journey';
import styles from './ReviewCoach.module.css';

type Props={run:StoryRun;history:StoryRun[];context:ReflectionContext;basis:string;saved?:ReflectionRecord;
 busy:boolean;onSave:(record:ReflectionRecord)=>boolean};

export function ReviewCoach({run,history,context,basis,saved,busy,onSave}:Props){
 const [manual,setManual]=useState<Track>(),[action,setAction]=useState(''),[error,setError]=useState('');
 const [requested]=useState(()=>typeof window==='undefined'?null:new URLSearchParams(window.location.search).get('topic'));
 const [completed]=useState(()=>{
  try{return readLearning(JSON.parse(localStorage.getItem(learningKey)||'null')).completed;}catch{return [];}
 });
 useEffect(()=>{
  if(location.hash==='#review-practice'){
   const frame=requestAnimationFrame(()=>document.getElementById('review-practice')?.scrollIntoView());
   return ()=>cancelAnimationFrame(frame);
  }
 },[]);
 const options=context.training??[];
 const recommended=options.find(t=>t.id===saved?.selection.trainingId)??options[0];
 const recent=saved?.practice.at(-1)?.caseId;
 const resume=options.find(t=>practiceRows(t.id,saved?.practice??[]).some(row=>row.answer&&row.item.id===recent));
 const topic=options.find(t=>t.id===manual)??options.find(t=>t.id===requested)??resume??recommended;
 if(!topic)return null;
 const lesson=lessons.find(l=>l.id===tracks[topic.id].lesson)!;
 const href='/learn?'+new URLSearchParams({lesson:lesson.id,fromReview:'logs' in run?'job':'trade',run:run.id,topic:topic.id});
 const moment=conversationMoment(run,topic.id);
 const comparison=progressFor(run,history);
 const paths=alternatives(run),preview=paths.find(p=>p.action===action)??paths[0];
 const rows=practiceRows(topic.id,saved?.practice??[]),next=rows.find(r=>!r.answer);
 const ai=saved?.selection.engine==='model'&&saved.selection.trainingId===topic.id;
 function answer(id:string,index:number){
  const record=saveAnswer(saved,basis,context,topic.id,id,index);
  setError(record&&onSave(record)?'':'未能保存这道题，请检查本机存储后重试。');
 }
 return <section className={styles.coach} id="review-practice" tabIndex={-1} aria-label="本轮针对性练习">
  <header><strong>下一步练什么</strong><small>{ai?'AI 推荐':topic.id===recommended.id?'根据本轮操作推荐':saved?.selection.trainingId?'AI 推荐 · '+recommended.title:'自选方向'}</small></header>
  <div className={styles.tabs} role="group" aria-label="练习方向">{options.map(t=><button key={t.id} aria-pressed={topic.id===t.id} onClick={()=>{setManual(t.id);setError('');}}>{t.title}{t.id===recommended.id&&options.length>1?' · 推荐':''}</button>)}</div>
  <p>{topic.why}</p>
  {moment&&<div className={styles.quote}><small>你在第 {moment.round} 轮说 · 仅在本机引用</small>
   <blockquote>{moment.quote}</blockquote>{moment.reply&&<p>对方回复　{moment.reply}</p>}</div>}
  <div className={styles.summary}><div className={styles.compare}>
   <h3>{comparison.retry?'与原结局对照':'核查习惯'}</h3>
   <small>{comparison.retry?(comparison.count?'同一案例的重试，不计入独立演练次数。':'找不到原记录，仅展示本次重试。'):comparison.count?'对照此前 '+comparison.count+' 次同类演练，变化以上一次为准。':'目前没有更早的同类演练，先记录这次核查情况。'}</small>
   {comparison.rows.map(c=><div key={c.label}><span>{c.label}</span><strong>{!c.seen?'未查看':c.cited===undefined?'已查看':c.cited?'已引用':'查过未引用'}</strong><span>{c.delta}</span></div>)}
   {comparison.repeated.length>0&&<p>最近 {comparison.count+1} 次里，{comparison.repeated.map(c=>c.label+'漏查 '+c.missed+' 次').join('，')}。下次先核对{comparison.repeated.reduce((a,b)=>a.missed>=b.missed?a:b).label}。</p>}
   {comparison.note&&<p>{comparison.note}</p>}
   {comparison.practiced>0&&<p>上次复盘后已做 {comparison.practiced} 道练习。这里仅比较核查行为，单次变化还不能说明已经掌握。</p>}
  </div>
  {preview&&<div className={styles.preview}><label>如果最后改选<select aria-label="推演其他行动" value={preview.action} onChange={e=>setAction(e.target.value)}>{paths.map(p=><option key={p.action}>{p.action}</option>)}</select></label>
   <div aria-live="polite"><h3>模拟结局 · {preview.title}</h3><p>{preview.detail}</p></div><small>沿用本轮材料、对话和判断，仅推演另一种行动，不写入学习记录。</small></div>}
  </div>
  <a className={styles.lesson} href={href}><BookOpen size={18}/><span>{completed.includes(lesson.id)?'温习已学课程':'学一课'} · {lesson.title}</span><ArrowRight size={16}/></a>
  <div className={styles.quiz}><header><strong>换个情境试试</strong><small>已作答 {rows.filter(r=>r.answer).length} / {rows.length}</small></header>
   {rows.map(({item,answer:given,correct},i)=>!given&&item!==next?.item?null:
    <div key={item.id} className={styles.question}>
     <h3>{i+1}. {item.prompt}</h3>
     {given?<div role="status" data-result={correct?"correct":"retry"}><p>你选了「{item.options[Number(given.choiceId)]}」</p><strong>{correct?'这一步判断正确':'再想一想 · '+item.options[item.correct]}</strong><p>{item.explanation}</p></div>:
      item.options.map((o,index)=><button key={o} disabled={busy} onClick={()=>answer(item.id,index)}>{o}</button>)}
    </div>)}
   {error&&<p role="alert">{error}</p>}
   {!next&&<p role="status">{rows[1].correct?(rows[0].correct?'两题都答对了。':'第二题已答对。')+'回到原情境，试着把依据用在决定里。':'第二题还需要巩固。可以回看课程，再从关键节点试一次。'}</p>}
   <a href="#branch-replay"><RotateCcw size={15}/>回到关键节点重试</a>
  </div>
 </section>;
}
