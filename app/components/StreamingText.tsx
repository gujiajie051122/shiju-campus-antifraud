"use client";

import {useEffect,useState} from 'react';
import {flowLabels,type FlowStage} from '@/lib/flow-stream';
import {Loader2} from 'lucide-react';

export function StreamingText({text,animate}:{text:string;animate:boolean}){
 const [shown,setShown]=useState(()=>animate?0:text.length);
 useEffect(()=>{
  if(!animate)return;
  const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if(reduced)return;
  let current=0;
  const total=text.length;
  const step=Math.max(2,Math.ceil(total/28));
  const timer=window.setInterval(()=>{
   current=Math.min(total,current+step);
   setShown(current);
   if(current>=total)window.clearInterval(timer);
  },22);
  return ()=>window.clearInterval(timer);
 },[animate,text]);

 const visible=!animate||(typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  ?text
  :text.slice(0,Math.min(shown,text.length));
 const active=animate&&visible.length<text.length;

 return <>
  {visible}
  {active&&<span className="workshop-stream-caret" aria-hidden="true"/>}
 </>;
}

export function WorkshopThinking({stage,className}:{stage:FlowStage;className?:string}){
 return <span className={className?`workshop-thinking ${className}`:'workshop-thinking'} role="status" aria-live="polite">
  <Loader2 size={15} aria-hidden="true"/>
  {flowLabels[stage]}…
 </span>;
}
