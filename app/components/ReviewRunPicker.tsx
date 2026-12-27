"use client";

import {useSyncExternalStore} from 'react';
import {ChevronDown} from 'lucide-react';
import {completedScenarioRecords} from '@/lib/scenario-records';
import {isDemoId} from '@/lib/demo-records';
import {readTradeHistory,tradeHistoryKey,type TradeRun} from '@/lib/trade-simulation';
import {useJobRecords} from './JobHistory';
import {ReviewDisclosure} from './ReviewDisclosure';

const subscribe=(notify:()=>void)=>{
 window.addEventListener('storage',notify);
 return ()=>window.removeEventListener('storage',notify);
};
const tradeSnapshot=()=>{
 try{return localStorage.getItem(tradeHistoryKey)??'';}
 catch{return 'error';}
};
const timeFormat=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});

export function useCompletedReviews(){
 const {runs:jobRuns,error:jobError}=useJobRecords();
 const raw=useSyncExternalStore(subscribe,tradeSnapshot,()=>null);
 let tradeRuns:TradeRun[]=[];
 let tradeError=false;
 try{tradeRuns=readTradeHistory(raw).filter(r=>!isDemoId(r.id));}
 catch{tradeError=true;}
 return {reviews:completedScenarioRecords(jobRuns,tradeRuns),loaded:raw!==null,error:Boolean(jobError||tradeError)};
}

type CompletedReview=ReturnType<typeof completedScenarioRecords>[number];

function ReviewTime({review}:{review:CompletedReview}){
 const date=new Date(review.reviewAt);
 return Number.isFinite(date.getTime())
  ? <small>{review.completedAt?'完成于':'最后记录于'} <time dateTime={review.reviewAt}>{timeFormat.format(date)}</time></small>
  : <small>时间未记录</small>;
}

export function ReviewRunPicker({scenario,id}:{scenario:CompletedReview['scenario'];id:string}){
 const {reviews}=useCompletedReviews();
 const current=reviews.find(row=>row.scenario===scenario&&row.run.id===id);
 if(!current)return null;
 return <div className="review-run-picker">
  <div className="review-run-current"><span>{scenario==='job'?'求职兼职':'校园二手交易'} · {current.title}</span><ReviewTime review={current}/></div>
  {reviews.length>1&&<ReviewDisclosure>
   <summary>切换复盘<ChevronDown size={16} aria-hidden="true"/></summary>
   <nav aria-label="已完成的演练复盘">
    {reviews.map(row=><a key={row.scenario+':'+row.run.id} href={row.href} aria-current={row===current?'page':undefined}>
     <span>{row.scenario==='job'?'求职兼职':'校园二手交易'} · {row.title}</span>
     <ReviewTime review={row}/>
    </a>)}
   </nav>
  </ReviewDisclosure>}
 </div>;
}
