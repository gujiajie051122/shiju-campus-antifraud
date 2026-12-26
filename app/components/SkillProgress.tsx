import {ArrowRight} from 'lucide-react';
import {lessons} from '@/lib/learning';
import type {StoryRun} from '@/lib/story-branches';
import {skillProfiles} from '@/lib/skill-progress';
import styles from './SkillProgress.module.css';

export function SkillProgress({runs,completed}:{runs:StoryRun[];completed:readonly string[]}){
 const profiles=skillProfiles(runs);
 if(!profiles.length)return null;
 return <section className={styles.panel} aria-label="练习目标追踪">
  <header><h2>练习目标追踪</h2><small>按同类演练最近五轮对照，重试单列。答题与实际操作分开记录。</small></header>
  {profiles.map((p,i)=>{
   const lesson=lessons.find(l=>l.id===p.lessonId);
   const pending=p.total-p.practiced;
   const state=p.gap?(p.repeated>=2?'多次待改进':'待练习'):p.follow?.status==='verified'?'已在新一轮做到':p.follow?'待验证':'本轮有依据';
   return <details key={p.id} open={i===0}>
    <summary><span>{p.label}</span><b>{p.skill}</b><small data-gap={!!p.gap}>{state}</small></summary>
    <div>
     {p.follow&&<p>{p.follow.note}</p>}
     {p.gap?<><p>{p.repeated>=2&&<strong>最近 {p.count} 轮有 {p.repeated} 轮没做到这一步。 </strong>}{p.gap.observed}</p>
      <p>{p.gap.next}</p></>:!p.follow&&<p>本轮记录支持这一步。换一个案例，再看看你会用哪份材料作判断。</p>}
     <small>{p.title}　已答 {p.practiced} / {p.total} 题{p.practiced>0&&'，答对 '+p.correct+' 题'}</small>
     <nav aria-label={p.label+'相关资源'}>
      <a href={p.links.practice}>{pending?(p.practiced?'继续练习':'开始练习')+' · 还剩 '+pending+' 题':'回看练习解析'}<ArrowRight size={14}/></a>
      {lesson&&<a href={p.links.lesson}>{completed.includes(p.lessonId)?'温习':'学习'}「{lesson.title}」</a>}
      <a href={p.links.review}>查看原复盘</a>
      <a href={p.links.again}>再练一轮</a>
     </nav>
    </div>
   </details>;
  })}
 </section>;
}
