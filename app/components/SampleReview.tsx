"use client";

import {useState} from 'react';
import {ArrowLeft,ArrowRight} from 'lucide-react';
import {sampleRecords,sampleSnapshot} from '@/lib/demo-records';
import {jobReflectionContext,jobReviewInput} from '@/lib/job-reflection';
import {tradeReflectionContext,tradeReviewInput} from '@/lib/trade-reflection';
import {describeBranch,sameCase} from '@/lib/story-branches';
import type {ReflectionRecord} from '@/lib/reflection-types';
import {ReviewCoach} from './ReviewCoach';
import {SiteNav} from './SiteNav';
import styles from './RecordTools.module.css';

// The sample view never mounts the live workshop, persistence or AI components.
export function SampleReview({id,example=false}:{id:string;example?:boolean}){
 const [samples]=useState(()=>sampleRecords(example?String(Date.UTC(2026,0,15,8)):sampleSnapshot()));
 const history=samples?[...samples.jobs,...samples.trades]:[];
 const run=history.find(r=>r.id===id);
 const [saved,setSaved]=useState<ReflectionRecord|undefined>(run?.reflection);
 if(!run?.decision)return <>
  <SiteNav active="/review"/>
  <main className={styles.preview}><h1>当前标签页没有这条样本</h1><a href="/records">返回学习记录重新载入</a></main>
 </>;
 const job='logs' in run;
 const context=job?jobReflectionContext(jobReviewInput(run)):tradeReflectionContext(tradeReviewInput(run)!);
 const result=describeBranch(run);
 const related=history.find(other=>sameCase(other,run)||sameCase(run,other));
 const lines=job?run.logs.flatMap(l=>l.action==='actor'||l.action==='user'?
  [{id:l.id,who:l.action==='user'?'应聘者':'联系人',text:l.text,lookup:l.lookup}]:[])
  :run.messages.map(m=>({id:m.id,who:m.role==='seller'?'卖家':'买家',text:m.text,lookup:m.lookup}));
 return <>
  <SiteNav active="/review"/>
  <main className={styles.preview}>
   <a href={example?'/review':'/records'}><ArrowLeft size={16}/>{example?'返回 AI 复盘':'返回演示样本'}</a>
   <aside className={styles.banner}><strong>模拟复盘 · {job?'求职兼职':'校园二手交易'}</strong>
    对话、查询和结局均为教学样本。本页练习不会调用模型，也不计入个人记录。
   </aside>
   <h1>{result.title}</h1><p>{result.detail}</p>
   <dl className={styles.facts}>
    <div><dt>核查动作</dt><dd>{result.checks.join('、')||'尚未查看材料'}</dd></div>
    <div><dt>选择</dt><dd>{result.action}</dd></div>
    <div><dt>当时的理由</dt><dd>{job?run.rationale:run.decision.reason}</dd></div>
   </dl>
   {related&&<a href={'/review?sample='+related.id+(example?'&example=1':'')}>{run.branch?.parent?'对照原决定':'看看重试时的决定'}<ArrowRight size={16}/></a>}
   <details className={styles.disclosure}><summary>回看样本对话</summary>
    {lines.map(line=><p key={line.id}><strong>{line.who}</strong>　{line.text}{line.lookup&&<small>（模拟资料查询）</small>}</p>)}
   </details>
   {context.decisionReview&&<><h2>判断依据</h2><p>{context.decisionReview.assessment}</p><p>{context.decisionReview.next}</p></>}
   <ReviewCoach sample example={example} run={run} history={history} context={context} basis={saved?.basis??'sample'}
    saved={saved} busy={false} onSave={next=>{setSaved(next);return true;}}/>
  </main>
 </>;
}
