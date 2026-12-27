"use client";
import Image from "next/image";
import {useSyncExternalStore} from 'react';
import {ArrowRight,BookOpenCheck,MessagesSquare,GitBranch} from 'lucide-react';
import {useJobRecords} from './JobHistory';
import {readTradeHistory,tradeHistoryKey} from '@/lib/trade-simulation';
import {scenarioRecords} from '@/lib/scenario-records';
import {isDemoId} from '@/lib/demo-records';
const subscribe=(fn:()=>void)=>{window.addEventListener('storage',fn);return()=>window.removeEventListener('storage',fn);};
function snapshot(){try{return localStorage.getItem(tradeHistoryKey);}catch{return null;}}
export function ReviewStart(){
 const {runs}=useJobRecords();
 const raw=useSyncExternalStore(subscribe,snapshot,()=>null);
 let trades:ReturnType<typeof readTradeHistory>=[];
 try{trades=readTradeHistory(raw).filter(r=>!isDemoId(r.id));}catch{/* The review entry reports unreadable history. */}
 const pending=scenarioRecords(runs,trades).find(row=>!row.run.decision);
 return <section className="review-start">
  <Image unoptimized width={1536} height={1024} src={pending?.scenario==='trade'?'/design/campus-textbook-trade.webp':'/design/campus-evening.webp'} alt=""/>
  <div><span>AI 复盘</span>
   <h1>{pending?'继续上次的演练':'回看你是如何做决定的'}</h1>
   <p>{pending?pending.title+'还没提交决定。':'完成求职或交易演练，回看核查记录。'}AI 整理由你选择开启。</p>
   <div className="review-start-actions">
    <a href={pending?.href??'/simulation'}>{pending?'继续演练':'选择演练情境'}<ArrowRight size={17}/></a>
    {pending?<a href="/simulation">选择其他情境</a>:<a href="/review?sample=demo-shiju-job-2&example=1">先看复盘示例</a>}
   </div>
   <ol><li><MessagesSquare/>回看关键对话</li><li><GitBranch/>比较不同选择的结局</li><li><BookOpenCheck/>练习容易漏掉的步骤</li></ol>
  </div>
 </section>;
}
