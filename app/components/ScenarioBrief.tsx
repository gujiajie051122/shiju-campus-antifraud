"use client";
import {useId,useState,useSyncExternalStore,type ReactNode} from 'react';
import {ArrowRight,ChevronDown,ListChecks} from 'lucide-react';

type BriefAction={label:string;onClick:()=>void};

const shortScreen='(max-height:620px) and (max-width:580px)';
const isShort=()=>window.matchMedia(shortScreen).matches;
function watchHeight(update:()=>void){
 const query=window.matchMedia(shortScreen);
 query.addEventListener('change',update);
 return ()=>query.removeEventListener('change',update);
}

export function ScenarioBrief({children,action,compact=false}:{children:ReactNode;action?:BriefAction;compact?:boolean}){
 const short=useSyncExternalStore(watchHeight,isShort,()=>false);
 const [choice,setOpen]=useState<boolean>();
 const open=choice??!(compact&&short);
 const id=useId();
 return <section className="scenario-brief" aria-label="本轮任务">
  <button className="brief-toggle" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
   <ListChecks size={17}/>本轮任务<ChevronDown size={15}/>
  </button>
  <div className="brief-copy" hidden={!open} id={id}>{children}</div>
  {action&&<button type="button" className="scenario-brief-action" onClick={action.onClick}>{action.label}<ArrowRight size={15} aria-hidden="true"/></button>}
 </section>;
}
