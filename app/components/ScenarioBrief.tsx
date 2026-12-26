"use client";
import {useId,useState,type ReactNode} from 'react';
import {ArrowRight,ChevronDown,ListChecks} from 'lucide-react';

type BriefAction={label:string;onClick:()=>void};

export function ScenarioBrief({children,action}:{children:ReactNode;action?:BriefAction}){
 const [open,setOpen]=useState(true);
 const id=useId();
 return <section className="scenario-brief" aria-label="本轮任务">
  <button className="brief-toggle" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
   <ListChecks size={17}/>本轮任务<ChevronDown size={15}/>
  </button>
  <div className="brief-copy" hidden={!open} id={id}>{children}</div>
  {action&&<button type="button" className="scenario-brief-action" onClick={action.onClick}>{action.label}<ArrowRight size={15} aria-hidden="true"/></button>}
 </section>;
}
