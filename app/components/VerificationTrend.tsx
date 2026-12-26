"use client";
import {useState} from 'react';
import {ArrowUpRight,ChartNoAxesColumn} from 'lucide-react';
import {verificationSeries} from '@/lib/verification-series';
import type {scenarioRecords} from '@/lib/scenario-records';

export function VerificationTrend({rows}:{rows:ReturnType<typeof scenarioRecords>}){
 const series=verificationSeries(rows);
 const [selected,setSelected]=useState('');
 const group=series.find(r=>r.id===selected)??series[0];
 if(!group)return null;
 const {points,latest,note}=group;
 return <section id="verification-trend" aria-label="核查变化" className="verification-trend">
  <div><header><h2><ChartNoAxesColumn size={19}/>核查变化</h2>
   <select value={group.id} aria-label="选择对照情境" onChange={e=>setSelected(e.target.value)}>{series.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select>
  </header>
  <p aria-live="polite">最近一次核查 <b>{latest.seen} / {latest.total}</b> 项。{note}{group.suggestion}</p>
  <small>按完成时间显示最近五次同类演练，回退重试不重复计入。查看材料不代表判断正确。</small></div>
  <div className="verification-chart">{points.map((p,i)=>{
    const time=new Date(p.at);
    const label=Number.isFinite(time.getTime())?(time.getMonth()+1)+'/'+time.getDate():'未记录';
    return <a key={p.id} href={p.href+'#review-practice'} title={p.missing.length?"未查 "+p.missing.join("、"):"本轮核查项已看全"} aria-label={`第${i+1}条记录，${label}，查看${p.seen}项，共${p.total}项，打开复盘练习`}>
    <b>{p.seen}/{p.total}</b><span>{Array.from({length:p.total},(_,j)=><i key={j} data-checked={p.seen>j}/>)}</span><time dateTime={p.at}>{i===points.length-1?'最近':label}<ArrowUpRight size={12}/></time></a>;
  })}</div>
 </section>;
}
