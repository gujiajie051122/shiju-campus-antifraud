"use client";
import {SceneCards} from './SceneCards';
import {useRef} from 'react';
import {ChevronRight,FolderOpen,X} from 'lucide-react';
import {scheduleLabel} from '@/lib/job-schedule';
import {jobChapterEnding} from '@/lib/story-endings';
import {hasJobStory,jobStoryChoices,jobStoryContract,canReadJobStoryMail,jobStoryMail,jobStoryProgress,canConfirmJobTerms} from '@/lib/job-story';
import {jobNextEvents,canAdvanceJobEvent,jobNextEventText,type JobNextEvent} from '@/lib/story-events';
import type {JobRun} from '@/lib/job-workshop';

export function JobStoryPanel({run,busy,onSend,onReadMail,onPublicFollowup,onConfirmTerms,onAdvance}:{run:JobRun;busy:boolean;onSend:(text:string)=>void;onReadMail:()=>void;onPublicFollowup:()=>void;onConfirmTerms:()=>void;onAdvance:(event:JobNextEvent)=>void}){
 const drawer=useRef<HTMLDialogElement>(null);
 if(!hasJobStory(run))return null;
 const contract=jobStoryContract(run);
 const show=()=>{
  drawer.current?.showModal();
  if(drawer.current)drawer.current.scrollTop=0;
 };
 return <>
  <button className="job-followup" type="button" aria-haspopup="dialog" onClick={show}>
   <FolderOpen size={17}/>沟通事项与补充材料
   <span>{run.storySteps?.includes('terms')?'已有确认单':run.storySteps?.includes('mail')?'已收到回信':''}</span><ChevronRight size={16}/>
  </button>
  <dialog className="job-followup-drawer" ref={drawer} aria-labelledby="job-followup-title"
    onClick={e=>{if(e.target===e.currentTarget)drawer.current?.close();}}>
   <header><h2 id="job-followup-title">沟通事项与补充材料</h2>
    <button type="button" aria-label="返回招聘会话" onClick={()=>drawer.current?.close()}><X size={19}/></button>
   </header>
   <div className="job-story-body">
   <p role="status">{jobStoryProgress(run)}</p>
   {jobChapterEnding(run)&&<p aria-label="本轮剧情结束点">{jobChapterEnding(run)}</p>}
   {canReadJobStoryMail(run)&&!run.storySteps?.includes('mail')&&<button type="button" disabled={busy} onClick={onReadMail}>查看公开渠道模拟回信</button>}
   {run.storySteps?.includes('mail')&&<article aria-label="公开渠道模拟回信"><h3>公开渠道模拟回信</h3><p style={{whiteSpace:'pre-line'}}>{jobStoryMail(run)}</p></article>}
   {run.storySteps?.includes('mail')&&run.mode!=='authorized'&&!run.storySteps.includes('publicFollowup')&&<button type="button" disabled={busy} onClick={onPublicFollowup}>在公开渠道登记重新申请</button>}
   {run.storySteps?.includes('publicFollowup')&&<p role="status">公开申请已登记为待审核，尚未确认录用。请对原联系人流程作出最终处置。</p>}
   {canConfirmJobTerms(run)&&<button type="button" disabled={busy} onClick={onConfirmTerms}>向公开渠道提交工作条件确认</button>}
   {jobNextEvents.filter(event=>canAdvanceJobEvent(run,event)).map(event=><button type="button" key={event} disabled={busy} onClick={()=>onAdvance(event)}>{event==='applicationReply'?'推进至申请后的回信（模拟）':event==='availabilitySent'?(run.storySteps?.includes('schedule')?'补充可工作时段（模拟）':'提交周六下午、周日上午可工作（模拟）'):event==='taskUpdate'?'查看补发的资料核对通知（模拟）':'接收首份资料任务（模拟）'}</button>)}
   {jobNextEvents.filter(event=>run.storySteps?.includes(event)).map(event=><article key={event} aria-label="后续事件"><p style={{whiteSpace:'pre-line'}}>{jobNextEventText(run,event)}</p>
    {run.mode==='authorized'&&run.storySteps?.includes('workPackage')&&(event==='workPackage'||event==='taskUpdate')&&<SceneCards run={run} include={[event==='taskUpdate'?'dates':'pack']}/>}
   </article>)}
   <div className="job-story-choices">{jobStoryChoices(run).map(choice=><button type="button" key={choice.step} disabled={busy} onClick={()=>{drawer.current?.close();onSend(choice.text);}}>{choice.text}</button>)}</div>
   {run.storySteps?.includes('terms')&&<article aria-label="书面条件确认单">
    <h3>{contract.title}</h3><p>出具方 · {contract.issuer}</p><p>{contract.text}</p>
    <small>由当前联系人提供</small>
   </article>}
   {run.scheduleProposal&&<p>新提议 · {scheduleLabel(run.scheduleProposal)}，待你确认。</p>}
   {run.storySteps?.includes('schedule')&&<p>当前排班意向 · {scheduleLabel(run.schedulePlan)}，{run.storySteps.includes('confirmedTerms')?'已在模拟公开渠道确认。':'待入职后双方确认。'}</p>}
  </div>
  </dialog>
 </>;
}
