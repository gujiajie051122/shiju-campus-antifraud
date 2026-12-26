import {MessageCirclePlus,ChevronRight} from 'lucide-react';
import {awaitingAnswer,canExchange,openEpisode,pathFor,respondToEpisode,scenarioExchange,type PracticeRun} from '@/lib/practice-episodes';
import {threads} from '@/lib/dialogue-continuation';
import './practice-scenes.css';

export function EpisodeControls<T extends PracticeRun>({run,disabled,commit}:{run:T;disabled:boolean;commit:(run:T)=>void}){
 const episode=run.episode;
 const active=run.promises?.filter(p=>p.active&&typeof p.next!=='number')??[];
 const last=('logs' in run?run.logs.findLast(l=>l.action==='actor'):run.messages.at(-1))?.text;
 const pending=active.find(p=>p.next==='asked'&&threads[p.key].question===last);
 const Wrap='logs' in run?'div':'li';
 const send=(text:string)=>{
  const next=respondToEpisode(run,text);
  if(next)commit(next);
 };
 const more=active.length>0&&canExchange(run)&&(!episode||!awaitingAnswer(episode))&&
  <Wrap className="practice-exchange"><div role="group" aria-label="接着聊刚才的约定">
   <span>{pending?'可以自己回复，也可以选一句':'接着聊'}</span>
   {pending?threads[pending.key].options.map(o=><button type="button" key={o.say} disabled={disabled} onClick={()=>send(o.say)}>{o.say}</button>)
    :active.map(p=><button type="button" key={p.key} disabled={disabled||!canExchange(run,4)} onClick={()=>send(threads[p.key].start)}>{threads[p.key].start}</button>)}
  </div></Wrap>;
 if(!canExchange(run,!episode||!awaitingAnswer(episode)?3:2)||episode&&!awaitingAnswer(episode)&&(episode.level==='standard'||episode.followup))return more||null;
 return <>{more}<Wrap className="practice-exchange">
  <div role="group" aria-label="对话分支">
   {!episode?<><span><MessageCirclePlus size={15} aria-hidden/>展开剧情</span>
    <button type="button" disabled={disabled} onClick={()=>commit(openEpisode(run,'standard'))}>标准 · 单次选择</button>
    <button type="button" disabled={disabled||!canExchange(run,6)} onClick={()=>commit(openEpisode(run,'advanced'))}>进阶 · 连续选择</button></>
    :awaitingAnswer(episode)?<>
      <span>{episode.level==='advanced'?(episode.followup?'进阶 2/2':'进阶 1/2'):'标准'} · 可以先问「两种做法有什么区别？」</span>
      {scenarioExchange(pathFor(run),episode).options.map(option=><button key={option.say} type="button" disabled={disabled} onClick={()=>{
       const next=respondToEpisode(run,option.say);
       if(next)commit(next);
      }}>{option.say}</button>)}
    </>:<>
     <button type="button" disabled={disabled} onClick={()=>commit(openEpisode(run,'advanced'))}>查看后续消息 <ChevronRight size={15} aria-hidden/></button>
     <button type="button" disabled={disabled||!canExchange(run,5)} onClick={()=>{
      const next=respondToEpisode(run,'我改选'+scenarioExchange(pathFor(run),episode).options[episode.first===0?1:0].say);
      if(next)commit(next);
     }}>改选「{scenarioExchange(pathFor(run),episode).options[episode.first===0?1:0].say}」</button>
    </>}
  </div>
 </Wrap></>;
}
