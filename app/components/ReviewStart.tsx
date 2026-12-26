"use client";
import Image from "next/image";
import {useSyncExternalStore} from 'react';
import {ArrowRight,BookOpenCheck,MessagesSquare,GitBranch} from 'lucide-react';
import {useJobRecords} from './JobHistory';
import {readTradeHistory,tradeHistoryKey} from '@/lib/trade-simulation';
import {scenarioRecords} from '@/lib/scenario-records';
const subscribe=(fn:()=>void)=>{window.addEventListener('storage',fn);return()=>window.removeEventListener('storage',fn);};
function snapshot(){try{return localStorage.getItem(tradeHistoryKey);}catch{return null;}}
export function ReviewStart(){
 const {runs}=useJobRecords();
 const raw=useSyncExternalStore(subscribe,snapshot,()=>null);
 let trades:ReturnType<typeof readTradeHistory>=[];
 try{trades=readTradeHistory(raw);}catch{/* The review entry reports unreadable history. */}
 const pending=scenarioRecords(runs,trades).find(row=>!row.run.decision);
 return <section className="review-start">
  <Image unoptimized width={1536} height={1024} src={pending?.scenario==='trade'?'/design/campus-textbook-trade.webp':'/design/campus-evening.webp'} alt=""/>
  <div><span>AI 复盘</span>
   <h1>{pending?'继续上次的演练':'完成演练后，回看你的判断'}</h1>
   <p>{pending?pending.title+'还没提交决定。':'从一段求职或交易对话开始。'}提交后可直接查看核查记录，按需开启 AI 整理。</p>
   <ol><li><MessagesSquare/>回看关键对话</li><li><GitBranch/>比较不同选择</li><li><BookOpenCheck/>练习容易漏掉的步骤</li></ol>
   <a href={pending?.href??'/simulation'}>{pending?'继续演练':'选择演练情境'}<ArrowRight size={17}/></a>
   {pending&&<a href="/simulation">选择其他情境</a>}
  </div>
 </section>;
}