import {useState} from 'react';
import type {Track} from '@/lib/coaching-plan';
import type {KnowledgeChunk} from '@/lib/knowledge';
import styles from './ReviewCoach.module.css';

export function ReviewReference({track,callback,official}:{track:Track;callback:boolean;official:boolean}){
 const [entry,setEntry]=useState<KnowledgeChunk>();
 const [error,setError]=useState(false);
 return <details className={styles.reference} onToggle={async e=>{
  if(!e.currentTarget.open||entry)return;
  setError(false);
  try{
   const {referenceFor}=await import('@/lib/review-reference');
   const chunk=referenceFor(track,callback,official);
   if(chunk)setEntry(chunk);else setError(true);
  }catch{setError(true);}
 }}>
  <summary>查看这条建议的知识来源</summary>
  {entry?<><h3>{entry.heading}</h3><p>{entry.text}</p>
   <a href={entry.source.url} target="_blank" rel="noopener noreferrer">{entry.source.publisher} · {entry.source.title} ↗</a>
   <small>{entry.source.locator}　{entry.source.date}</small>
   <small>{entry.source.scope??'资料提供一般核实方法。本次演练的判断依据以你实际查看的材料为准。'}</small>
  </>:<p role="status">{error?'暂时没有取到资料，可收起后重试。':'正在查阅课程资料…'}</p>}
 </details>;
}