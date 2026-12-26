import {briefFacts,briefTask,briefTitle} from '@/lib/job-materials';
import {StreamingText} from './StreamingText';

export function JobMessageBody({text,actor,repair,stream=false}:{text:string;actor:boolean;repair?:string;stream?:boolean}){
 const suffix=[briefTitle,briefFacts,briefTask].join('\n');
 const visible=repair??text;
 if(!actor||!visible.endsWith(suffix))return <StreamingText text={text} animate={stream&&actor}/>;
 return <>
  {repair&&<div className="job-previous-line">{text}</div>}
  <StreamingText text={visible.slice(0,-suffix.length).trim()} animate={stream}/>
  <details className="job-sample" open>
   <summary>{briefTitle}</summary>
   <p>{briefFacts}</p>
   <p>{briefTask}</p>
   <small>模拟素材 · 可跳过，不影响应聘</small>
  </details>
 </>;
}
