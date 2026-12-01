import type {ReactNode} from 'react';
import {ArrowRight} from 'lucide-react';

type BriefAction={label:string;onClick:()=>void};

export function ScenarioBrief({children,action}:{children:ReactNode;action?:BriefAction}){
 return <section className="scenario-brief" aria-label="本轮任务">
  <div>
   <h2>本轮任务</h2>
   {children}
  </div>
  {action&&<button type="button" className="scenario-brief-action" onClick={action.onClick}>{action.label}<ArrowRight size={16} aria-hidden="true"/></button>}
 </section>;
}
