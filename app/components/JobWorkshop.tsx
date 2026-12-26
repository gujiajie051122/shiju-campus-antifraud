"use client";
import {replyProblem} from "@/lib/ai-client";
import {pendingJobText} from '@/lib/workshop-recovery';
import {useWorkshopDraft} from './useWorkshopDraft';
import {recordPoint,forkRun} from '@/lib/story-branches';
import {WorkshopImage} from './WorkshopImage';
import {useEffect,useRef,useState,useSyncExternalStore,useCallback} from 'react';
import {ArrowLeft,ArrowRight,FileText,Search,Smile,MoreHorizontal,X,MessageSquare,BookOpen,ChevronRight,ShieldCheck,Folder,HelpCircle,CornerUpLeft,Mic,MicOff,Volume2,VolumeX} from 'lucide-react';
import {SceneCards} from './SceneCards';
import {ConversationJump} from './ConversationJump';
import {sendOnEnter,useWorkshopViewport} from './useWorkshopViewport';
import {WorkshopLookup} from './WorkshopLookup';
import {answerLocally,explainLocally} from '@/lib/workshop-offline';
import {useTurnFlow} from './useTurnFlow';
import type {ReplyMeta} from '@/lib/provider-labels';
import {WorkshopThinking} from './StreamingText';
import {useWorkshopSpeech} from './useWorkshopSpeech';
import type {ToolTrace} from '@/lib/workshop-catalog';
import {JobMessageBody} from './JobMessageBody';
import {legacyMaterialRepair} from '@/lib/job-materials';
import {JobPosting,JobDocumentReader} from './JobDocuments';
import {SiteNav} from './SiteNav';
import {EpisodeControls} from './EpisodeControls';
import {splitPromiseQuestion} from '@/lib/dialogue-promises';
import {consultBeforeStory} from '@/lib/workshop-plan';
import {episodeDiscussion,respondToFreeChat} from '@/lib/practice-episodes';
import {ScenarioLobby} from './ScenarioLobby';
import {ScenarioBrief} from './ScenarioBrief';
import {JobDecisionForm} from './JobDecisionForm';
import {JobConversationDetails,type JobDetailsView,type JobVerification} from './JobConversationDetails';
import {JobReview} from './JobReview';
import {JOB_HISTORY_KEY,readJobHistory,persistJobRun,persistJobReflection} from '@/lib/job-history';
import type {ReflectionRecord} from '@/lib/reflection-types';
export {JobRunRecord} from './JobHistory';
import {hasJobStory,restoreJobApplication,jobStoryResponse,jobTerms,withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms} from '@/lib/job-story';
import {advanceJobEvent} from '@/lib/story-events';
import {JobStoryPanel} from './JobStoryPanel';
import documents from '@/lib/job-documents.json';
import type {JobFinding} from '@/lib/job-outcome';
import {jobChatInput,jobRequirementDeclined,jobTurnPlan,type JobChatInput} from '@/lib/job-conversation';
import {requestWorkshopReply,requestJobWorkshopReply,WorkshopChatBusy,WorkshopChatReplyRejected} from '@/lib/workshop-chat-client';
import {JOB_RUN_KEY,makeJobRun,jobDocumentMode,jobStories,jobEvent,nextJobChallenge,finishJob,isJobRun,type JobRun,type JobMode,type JobAction,type JobBasis,type JobDecision} from '@/lib/job-workshop';
const subscribe=(fn:()=>void)=>{window.addEventListener('storage',fn);window.addEventListener('shiju-job',fn);window.addEventListener('popstate',fn);return()=>{window.removeEventListener('storage',fn);window.removeEventListener('shiju-job',fn);window.removeEventListener('popstate',fn);};};
const snapshot=()=>{try{return localStorage.getItem(JOB_RUN_KEY)??'';}catch{return '';}};
type PendingJobReply={ack?:string;runId:string;messageId:string;input:JobChatInput};
export function JobWorkshop({reviewOnly=false,fallback}:{reviewOnly?:boolean;fallback?:React.ReactNode}){
 const ready=useSyncExternalStore(subscribe,()=>true,()=>false);
 const raw=useSyncExternalStore(subscribe,snapshot,()=>''),[volatile,setVolatile]=useState<JobRun|null>(null);
 let restored:JobRun|null=null;try{const value=JSON.parse(raw||'null');if(isJobRun(value))restored=value;}catch{}
 const requested=useSyncExternalStore(subscribe,()=>new URLSearchParams(window.location.search).get('run')??'',()=> '');
 const historyRaw=useSyncExternalStore(subscribe,()=>{try{return localStorage.getItem(JOB_HISTORY_KEY)??'';}catch{return '';}},()=> '');
 let archive:JobRun[]=[];
 let selected:JobRun|null=null;try{archive=readJobHistory(historyRaw);selected=archive.find(r=>r.id===requested)??(restored?.id===requested?restored:null);}catch{}
 const currentRun=volatile??(requested?selected:restored);
 const run=currentRun?restoreJobApplication(currentRun):null;

 const [rationale,setRationale]=useState('');
 const [basis,setBasis]=useState<JobBasis[]|undefined>();
 const [finding,setFinding]=useState<JobFinding>('uncertain'),[deciding,setDeciding]=useState(false);
 const [failure,setRetryTurn]=useState<(PendingJobReply&{notice?:string;reason:'busy'|'reply'|'connection'|'stopped'})|null>(null);
 const requestedMode=useSyncExternalStore(subscribe,()=>{const params=new URLSearchParams(window.location.search);return params.get('scenario')!=='trade'&&params.get('mode')==='independent'?'independent':'learning';},()=> 'learning');
 const [selectedMode,setMode]=useState<JobMode>(),[entered,setEntered]=useState(false),[waiting,setWaiting]=useState<PendingJobReply|null>(null),[latestStreamId,setLatestStreamId]=useState<string|null>(null),[panel,setPanel]=useState<JobDetailsView>('materials'),[document,setDocument]=useState<'posting'|'attachment'|null>(null),[confirm,setConfirm]=useState<JobDecision|null>(null),[hint,setHint]=useState(false),[notice,setNotice]=useState(''),[deskOpen,setDeskOpen]=useState(false),[menu,setMenu]=useState(false),[emoji,setEmoji]=useState(false),[quote,setQuote]=useState<{name:string;text:string}|null>(null),[contactSearch,setContactSearch]=useState('');
 const [draft,setDraft]=useWorkshopDraft('job',run);
 const busy=!!waiting;
 const flow=useTurnFlow();
 const speech=useWorkshopSpeech({
  onTranscript:text=>setDraft(previous=>(previous?`${previous} ${text}`:text).slice(0,1000)),
  onNotice:setNotice,
 });
 const mode=selectedMode??requestedMode;
 const detailsOpen=deskOpen&&!document;
 const modalOpen=Boolean(document||deskOpen||deciding);
 const workshop=useWorkshopViewport();
 const composer=useRef<HTMLTextAreaElement>(null);
 const documentTrigger=useRef<string|null>(null);
 const inChat=entered||Boolean(requested&&run);
 const pending=useRef<AbortController|null>(null),scrollArea=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDivElement>(null);
 const active=useRef(run);useEffect(()=>{active.current=run;},[run]);
 const messageCount=run?.logs.filter(item=>item.action==='actor'||item.action==='user').length??0;
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);setEmoji(false);}};window.document.addEventListener('keydown',close);return()=>window.document.removeEventListener('keydown',close);},[]);

 useEffect(()=>{window.scrollTo({top:0,behavior:'instant'});},[run?.id,run?.decision,entered]);
 useEffect(()=>{if(!modalOpen)return;const body=window.document.body,previousOverflow=body.style.overflow;body.style.overflow='hidden';return()=>{body.style.overflow=previousOverflow;};},[modalOpen]);
 // Keep the original opener while switching from contact details to a document.
 useEffect(()=>{
  if(!modalOpen)return;
  const previous=window.document.activeElement;
  return ()=>{if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});};
 },[modalOpen]);
 const closeModal=useCallback(()=>{
  if(document){setDocument(null);return;}
  setDeskOpen(false);setDeciding(false);setMenu(false);
 },[document,setDocument,setDeskOpen,setDeciding,setMenu]);
 useEffect(()=>{
  const node=dialog.current;
  if(!modalOpen||!node)return;
  const origin=detailsOpen&&documentTrigger.current?node.querySelector<HTMLElement>(`[data-document="${documentTrigger.current}"]`):null;
  (origin??node).focus();
  if(!document)documentTrigger.current=null;
  const handler=(event:KeyboardEvent)=>{
   if(event.isComposing||event.keyCode===229)return;
   if(event.key==='Escape'){
    event.preventDefault();
    closeModal();
   }
   if(event.key!=='Tab')return;
   const controls=Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')).filter(element=>element.getClientRects().length);
   if(!controls.length)return;
   const first=controls[0],last=controls[controls.length-1],current=window.document.activeElement;
   if(event.shiftKey&&(current===first||current===node)){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&current===last){event.preventDefault();first.focus();}
  };
  window.document.addEventListener('keydown',handler);
  return ()=>window.document.removeEventListener('keydown',handler);
 },[document,detailsOpen,deciding,modalOpen,closeModal]);
 function save(value:JobRun){value=recordPoint(active.current,value);try{persistJobRun(localStorage,value);}catch{setNotice('浏览器未能保存本轮记录。请先导出已有记录并检查浏览器存储空间。');if(active.current?.id!==value.id)return false;}active.current=value;setVolatile(value);window.dispatchEvent(new Event('shiju-job'));return true;}
 function log(action:JobAction,text:string){const latest=active.current;if(latest)save(jobEvent(latest,action,text));}
 function start(next:JobMode,branch?:JobRun){pending.current?.abort();pending.current=null;speech.stopAll();setWaiting(null);setLatestStreamId(null);if(!save(branch??makeJobRun(next)))return false;window.history.replaceState(null,'',branch?'/simulation?run='+encodeURIComponent(branch.id):'/simulation');setEntered(true);setFinding('uncertain');setDeciding(false);setMode(next);setPanel('materials');setRationale('');setBasis(undefined);setRetryTurn(null);setHint(false);setDraft('');setNotice('');setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setQuote(null);setContactSearch('');setEmoji(false);return true;}
 function back(){pending.current?.abort();pending.current=null;speech.stopAll();setWaiting(null);setLatestStreamId(null);setEntered(false);window.history.replaceState(null,'','/simulation');window.dispatchEvent(new Event('shiju-job'));setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setQuote(null);setContactSearch('');setEmoji(false);}
 function openDoc(kind:'posting'|'attachment'){
  if(!run)return;
  const docKey=hasJobStory(run)?('story-'+jobDocumentMode(run.mode)) as keyof typeof documents:jobDocumentMode(run.mode);
  const doc=documents[docKey];
  log(kind,kind==='posting'?(hasJobStory(run)?jobTerms.work+' '+jobTerms.pay+' '+jobTerms.settlement+' '+jobTerms.schedule:jobStories[run.mode].posting):[doc.org,doc.title,doc.code,...doc.sections.flat()].join('\n'));
  documentTrigger.current=deskOpen?kind:null;
  setEmoji(false);setDocument(kind);
 }
 function verify(kind:JobVerification,code?:string){
  const current=active.current;
  if(!current||current.decision)return false;
  const story=jobStories[current.mode];
  if(kind==='directory'&&code?.trim().toUpperCase()!==story.code)return false;
  const text=kind==='sender'?'你拨通了联系人给出的号码，对方重复了原来的办理要求。这仍是联系人提供的渠道，未取得独立确认。':story[kind];
  return save(jobEvent(current,kind,text));
 }
 function submitDecision(){
  const current=active.current;
  if(!confirm||pending.current||!current||current.decision||(current.mode!=='learning'&&basis===undefined))return;
  speech.stopAll();
  const completed=finishJob(current,confirm,rationale,finding,current.mode==='learning'?undefined:basis);
  if(!completed.decision)return;
  setWaiting(null);
  if(!save(completed))return;
  setRetryTurn(null);
  setConfirm(null);
  setDeciding(false);
 }
 function pendingRun(turn:PendingJobReply){
  const current=active.current;
  return current?.id===turn.runId&&!current.decision&&current.logs.findLast(log=>log.action==='actor'||log.action==='user')?.id===turn.messageId?current:null;
 }
 function stopWaiting(){
  if(!waiting||!pending.current||!pendingRun(waiting))return;
  const interrupted=pending.current;
  pending.current=null;
  interrupted.abort();
  setWaiting(null);
  setRetryTurn({...waiting,reason:'stopped'});
 }
 async function getReply(turn:PendingJobReply,offline=false){
  if(pending.current||!pendingRun(turn))return;
  const controller=new AbortController();
  const turnFlow=flow.begin(controller.signal);
  pending.current=controller;setRetryTurn(null);setWaiting(turn);
  try{
   const discussion=turn.input.quote?undefined:episodeDiscussion(active.current!,turn.input.text);
   const storyReply=discussion||consultBeforeStory(turn.input)?undefined:jobStoryResponse(active.current!,turn.input.text);
   const remaining=storyReply?.remaining?.join('，');
   let lookup:ToolTrace|undefined;
   let source:ReplyMeta['engine']|undefined;
   const recordMeta=(value:ReplyMeta)=>{source=value.engine;};
   const remember=(trace:ToolTrace)=>{lookup=trace;};
   const respond=async(input:JobChatInput)=>{
    if(!offline)return requestJobWorkshopReply(input,controller.signal,remember,recordMeta,turnFlow.report);
    const result=answerLocally(input);
    if(result.lookup)remember(result.lookup);
    recordMeta(result.meta);
    return result.text;
   };
   const generated=remaining?await respond({...turn.input,text:remaining}):undefined;
   const explanation=discussion?offline?explainLocally(discussion):await requestWorkshopReply(discussion,controller.signal,135,false,22000,turnFlow.report):undefined;
   if(explanation)recordMeta(explanation.meta);
   const reply=explanation?explanation.text:storyReply?[storyReply.reply,generated].filter(Boolean).join('\n\n'):await respond(turn.input);
   const latest=pendingRun(turn);
   if(!controller.signal.aborted&&latest){
    const replyText=[turn.ack,reply].filter(Boolean).join('\n');
    const updated={...jobEvent(latest,'actor',replyText),...storyReply?.schedulePatch};
    const replyId=updated.logs[updated.logs.length-1].id;
    if(lookup)updated.logs[updated.logs.length-1]={...updated.logs[updated.logs.length-1],lookup};
    if(storyReply?.steps?.length||storyReply?.removeSteps?.length)updated.storySteps=[...new Set([...(latest.storySteps??[]).filter(step=>!storyReply.removeSteps?.includes(step)),...(storyReply.steps??[])])];
    turnFlow.finish(replyId,source);
    setLatestStreamId(replyId);
    save(updated);
    speech.speak(replyText);
   }
  }catch(error){
   if(!controller.signal.aborted&&pendingRun(turn))setRetryTurn({...turn,notice:replyProblem(error),reason:error instanceof WorkshopChatBusy?'busy':error instanceof WorkshopChatReplyRejected?'reply':'connection'});
  }finally{
   if(pending.current===controller){pending.current=null;setWaiting(null);}
  }
 }
 function send(message?:string){
  const current=active.current,text=(message??draft).trim().slice(0,1000);
  if(!current||current.decision||pending.current||!text)return;
  const local=respondToFreeChat(current,text,quote??undefined);
  if(local){if(save(local)){setQuote(null);setDraft('');setEmoji(false);setRetryTurn(null);setNotice('');}return;}
  const split=quote?undefined:splitPromiseQuestion(current,text);
  const context=split?{...current,promises:split.promises}:current;
  const input=jobChatInput(context,split?.question??text,quote??undefined),next=jobEvent(context,'user',text,quote??undefined);
  setNotice('');
  if(!save(next))return;
  setDraft('');setQuote(null);setEmoji(false);
  void getReply({ack:split?.ack,runId:next.id,messageId:next.logs.at(-1)!.id,input});
 }
 if(requested&&!run)return <div className="job-module"><SiteNav active={reviewOnly?'/review':'/simulation'}/><main className="job-report"><p>这轮记录在当前浏览器中不可用。</p><a href="/records">返回学习记录</a></main></div>;
 if(reviewOnly&&!inChat&&!run?.decision)return <>{fallback}</>;
 if((reviewOnly||inChat)&&run?.decision)return <JobReview history={archive} run={run} original={archive.find(r=>r.id===run.branch?.parent)} replay={index=>start(run.mode,forkRun(run,index))} onStart={start} onSaveReflection={(record:ReflectionRecord)=>{try{const updated=persistJobReflection(localStorage,run.id,record);active.current=updated;setVolatile(updated);window.dispatchEvent(new Event('shiju-job'));return true;}catch{return false;}}}/>;
 if(!inChat||!run)return <div className="job-module job-lobby-page"><SiteNav active="/simulation"/><main className="job-lobby">{notice&&<p role="status">{notice}</p>}<ScenarioLobby alternateChallenge mode={mode==='learning'?'learning':'independent'} onMode={setMode} ready={ready} hasSession={false} completed={false} onStart={()=>start(mode==='learning'?'learning':nextJobChallenge(archive))} resume={run&&!run.decision&&<button className="job-resume" onClick={()=>{setEntered(true);setMode(run.mode);}}>继续上次的{run.mode==='learning'?'引导演练':'独立挑战'}<ArrowRight size={16}/></button>}/></main></div>;
 const repair=run.mode==='learning'?legacyMaterialRepair(run.logs):undefined;
 const story=jobStories[run.mode],avatar='/previews/chat-recruiter-96.webp',seen=(action:JobAction)=>run.logs.some(l=>l.action===action);
 const guided=run.mode==='learning';
 const lastQuestion=run.logs.findLast(log=>log.action==='user');
 const latestInput=guided&&lastQuestion&&seen('attachment')?jobChatInput(run,lastQuestion.text,lastQuestion.quote):null;
 const lastChat=run.logs.findLast(log=>log.action==='user'||log.action==='actor');
 const replied=lastChat?.action==='actor';
 const missing=!busy&&!replied&&!failure?pendingJobText(run):undefined;
 const retryTurn=busy?null:failure??(missing?{...missing,reason:'restored' as const}:null);
 const showDecisionHint=replied&&!retryTurn&&!busy&&latestInput&&!jobRequirementDeclined(latestInput)&&jobTurnPlan(latestInput).includes('paymentMethod');
 let guidedAction;
 if(guided){
  if(!seen('posting'))guidedAction={label:'先看岗位说明',onClick:()=>openDoc('posting')};
  else if(!seen('attachment'))guidedAction={label:'查看办理附件',onClick:()=>openDoc('attachment')};
  else if(!seen('directory')||!seen('contact'))guidedAction={label:'查证岗位和联系人',onClick:()=>{setPanel('verify');setDeskOpen(true);}};
  else if(!busy)guidedAction={label:'提交判断',onClick:()=>{setDeciding(true);}};
 }
 const brief=<ScenarioBrief compact={busy||!!retryTurn} action={guidedAction}>
  <p>{guided?'你是正在找兼职的学生。同学群里有人转来一份招聘，你要决定是否继续应聘。':'你已收到兼职面试通过的通知，对方发来一份入职附件。请决定是否按附件办理，并说明依据。'}</p>
  <p>{guided?'可以先问工作和结算，再对照办理附件与核实信息。想好后，点「作出决定」提交判断。':'准备好后，点「作出决定」提交。'}</p>
 </ScenarioBrief>;
 return <div ref={workshop} className="job-module job-conversation"><SiteNav active="/simulation"/><main className="job-stage"><div className="job-context"><button onClick={back} className="job-back"><ArrowLeft size={15}/>情境选择</button><span>{story.title}</span><div><span>{run.mode==='learning'?'引导演练':'独立挑战'}</span><span className="job-simulation-label">{flow.sourceFor(lastChat?.id)??'模拟会话'}</span></div></div>
 <div className="job-workspace"><aside className="job-contact-list"><label className="job-contact-search"><Search size={16}/><input aria-label="搜索联系人" value={contactSearch} onChange={e=>setContactSearch(e.target.value)} placeholder="搜索联系人"/></label>{story.name.includes(contactSearch.trim())?<button className="job-contact-selected" onClick={()=>{setPanel('materials');setDeskOpen(true);}}><WorkshopImage className="job-avatar" width={40} height={40} src={avatar} alt="虚构招聘联系人头像"/><div><strong>{story.name}</strong><p>{run.logs.filter(l=>l.action==='actor'||l.action==='user').at(-1)?.text}</p></div><time>{new Date(run.logs.at(-1)!.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</time></button>:<p className="job-no-contact">没有找到联系人</p>}<div className="job-sidebar-bottom"><MessageSquare size={17}/><span>人物、头像与材料均为演练设定</span></div></aside>
 <section className="job-chat" aria-label="与招聘联系人的聊天"><header><button className="job-chat-person" onClick={()=>{setPanel('materials');setDeskOpen(true);}}><strong>{story.name}</strong><span>{story.entry.split(' · ')[0]} · 新联系人</span></button><div className="job-chat-actions"><button className="job-evidence-entry" title="核实信息" aria-label="核实信息" onClick={()=>{setPanel('verify');setDeskOpen(true);setMenu(false);}}><ShieldCheck size={17}/><span>核实信息</span>{(seen('directory')||seen('contact'))&&<i aria-label="已取得核实材料"/>}</button><button className="job-decision-entry" aria-haspopup="dialog" disabled={busy} onClick={()=>{setDeciding(true);setMenu(false);}}>作出决定<ArrowRight size={15}/></button>{run.mode==='learning'&&<button title="学习提示" aria-label="学习提示" aria-expanded={hint} onClick={()=>{setHint(!hint);if(!hint)log('hint','查看了独立渠道核实的学习提示。');}}><HelpCircle size={20}/></button>}<button title="会话菜单" aria-label="会话菜单" aria-expanded={menu} onClick={()=>setMenu(!menu)}><MoreHorizontal size={24}/></button></div>{menu&&<><button className="job-menu-dismiss" aria-label="关闭会话菜单" onClick={()=>setMenu(false)}/><div className="job-menu"><button onClick={()=>{setPanel('materials');setDeskOpen(true);setMenu(false);}}><FileText size={16}/>联系人资料<ChevronRight size={14}/></button><button onClick={()=>{setPanel('verify');setDeskOpen(true);setMenu(false);}}><Folder size={16}/>已保存的核实材料<ChevronRight size={14}/></button><button onClick={()=>{setPanel('history');setDeskOpen(true);setMenu(false);}}><MessageSquare size={16}/>查看聊天记录<ChevronRight size={14}/></button><button onClick={()=>{setPanel('guide');setDeskOpen(true);setMenu(false);}}><HelpCircle size={16}/>演练说明<ChevronRight size={14}/></button></div></>}</header>{brief}{hint&&run.mode==='learning'&&<div className="job-hint" role="status"><BookOpen size={18}/><p>{story.hint}</p><button aria-label="收起学习提示" onClick={()=>setHint(false)}><X size={16}/></button></div>}<JobStoryPanel onAdvance={event=>{const current=active.current;if(current&&!pending.current)save(advanceJobEvent(current,event));}} onConfirmTerms={()=>{const current=active.current;if(current&&!pending.current)save(withJobConfirmedTerms(current));}} run={run} busy={busy||!!draft.trim()||!!quote} onSend={text=>void send(text)} onReadMail={()=>{const current=active.current;if(current&&!pending.current)save(withJobStoryMail(current));}} onPublicFollowup={()=>{const current=active.current;if(current&&!pending.current)save(withJobPublicFollowup(current));}}/><div className="job-chat-history"><div ref={scrollArea} tabIndex={0} aria-label="招聘消息记录" className="job-chat-scroll" role="log" aria-live="polite"><p className="job-chat-date"><time>{new Date(run.logs[0].at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time></p>{run.logs.filter(l=>l.action==='actor'||l.action==='user').map((l,i)=><div className={'job-message-group '+(l.action==='user'?'job-own-group':'')} key={l.id}><div className={'job-message '+(l.action==='user'?'job-mine':'')}><button className="job-avatar-button" aria-label={l.action==='user'?'我的大学生头像':'查看联系人资料'} disabled={l.action==='user'} onClick={()=>{setPanel('materials');setDeskOpen(true);}}><WorkshopImage className="job-avatar" width={40} height={40} src={l.action==='user'?'/previews/chat-student-96.webp':avatar} alt=""/></button><div className="job-message-content"><div className="job-bubble"><JobMessageBody text={l.text} actor={l.action==='actor'} repair={l.id===repair?.id?repair?.note:undefined} stream={l.id===latestStreamId}/>{l.action==='actor'&&<SceneCards run={run} message={l} onDocument={openDoc}/>}{l.lookup&&<WorkshopLookup trace={l.lookup} result={l.text} onDocument={run.decision?undefined:openDoc}/>}</div>{l.quote&&<div className="job-quote">{l.quote.name}：{l.quote.text}</div>}</div><button title="引用消息" className="job-quote-action" aria-label={'引用消息：'+l.text.slice(0,20)} onClick={()=>{setQuote({name:l.action==='user'?'我':story.name,text:l.text.slice(0,160)});composer.current?.focus();}}><CornerUpLeft size={15}/></button></div>{i===0&&<><div className="job-message"><WorkshopImage className="job-avatar" width={40} height={40} src={avatar} alt=""/><button className="job-posting-card" onClick={()=>openDoc('posting')}><span className="job-card-org">{story.org}</span><strong>{story.role}</strong><span>每周约 6 小时 · {story.code}</span><footer>招聘信息<ChevronRight size={13}/></footer></button></div><div className="job-message"><WorkshopImage className="job-avatar" width={40} height={40} src={avatar} alt=""/><button className="job-file-message" onClick={()=>openDoc('attachment')}><span><strong>{story.attachment}</strong><small>PDF 文件 · {seen('attachment')?'已查看':'查看文件'}</small></span><span className="job-pdf-icon"><FileText size={25}/><b>PDF</b></span></button></div></>}</div>)}{!retryTurn&&<EpisodeControls run={run} disabled={busy||!!draft.trim()||!!quote} commit={next=>save(next)}/>}{busy&&<p className="job-typing"><WorkshopThinking stage={flow.stage}/><button className="workshop-stop" type="button" onClick={stopWaiting}>停止等待</button></p>}</div><ConversationJump key={run.id} area={scrollArea} turns={messageCount} busy={busy} own={run.logs.at(-1)?.action==='user'}/><span className="job-wallpaper-brand" aria-hidden="true">识局</span></div>{retryTurn&&<p className="job-notice workshop-chat-retry" role="status">{retryTurn.reason==='stopped'?'已停止等待。':retryTurn.reason==='restored'?'上一条待回复':retryTurn.reason==='busy'?'会话暂忙。':retryTurn.reason==='reply'?'这条消息暂未收到回复。':failure?.notice??'未收到回复，请重试。'}<button type="button" onClick={()=>void getReply(retryTurn)}>{retryTurn.reason==='restored'||retryTurn.reason==='stopped'?'继续获取回复':retryTurn.reason==='connection'?'重新连接':'再试一次'}</button><button type="button" onClick={()=>void getReply(retryTurn,true)}>用本地回复</button></p>}
{showDecisionHint&&<p className="job-notice workshop-chat-retry" role="status">你可以继续核实，或点上方「作出决定」提交判断。</p>}
 <form className="job-composer" onSubmit={e=>{e.preventDefault();void send();}}><div className="job-composer-tools"><span><button type="button" title="选择表情" aria-label="选择表情" aria-expanded={emoji} onClick={()=>setEmoji(!emoji)}><Smile size={21}/></button><button type="button" onClick={()=>openDoc('attachment')} title="查看聊天文件" aria-label="查看聊天文件"><Folder size={21}/></button><button type="button" className={speech.listening?'workshop-speech-active':undefined} title={speech.listening?'停止语音输入':'语音输入'} aria-label={speech.listening?'停止语音输入':'语音输入'} aria-pressed={speech.listening} disabled={busy} onClick={speech.toggleMic}>{speech.listening?<MicOff size={20}/>:<Mic size={20}/>}</button><button type="button" className={speech.audioOn?'workshop-speech-active':undefined} title={speech.audioOn?'关闭语音朗读':'开启语音朗读'} aria-label={speech.audioOn?'关闭语音朗读':'开启语音朗读'} aria-pressed={speech.audioOn} onClick={speech.toggleAudio}>{speech.audioOn?<Volume2 size={20}/>:<VolumeX size={20}/>}</button></span><small role={speech.listening?'status':undefined}>{speech.listening?'正在聆听语音，识别后自动填入输入框…' :'Enter 发送 · Shift + Enter 换行'}</small></div>{emoji&&<div className="job-emoji">{['🙂','👍','🤔','👌','🙏'].map(item=><button type="button" key={item} onClick={()=>{if(draft.length+item.length<=1000)setDraft(draft+item);setEmoji(false);composer.current?.focus();}}>{item}</button>)}</div>}<div className="job-input-row">{quote&&<div className="job-composer-quote"><span>引用 {quote.name}：{quote.text}</span><button type="button" aria-label="取消引用" onClick={()=>setQuote(null)}><X size={14}/></button></div>}<textarea ref={composer} value={draft} rows={1} enterKeyHint="send" onChange={e=>setDraft(e.target.value)} aria-label="发送聊天消息" placeholder={busy?'等待回复时可先写下一条':'输入消息'} maxLength={1000} onKeyDown={sendOnEnter}/><div className="job-send-row">{draft.length>=900&&<small role="status">{draft.length} / 1000</small>}<button disabled={busy||!draft.trim()} type="submit">发送</button></div></div></form></section>
</div>
 <div className="job-session-foot"><span>识局 · 情境演练</span><span>核实依据 → 提交判断 → 查看本轮结果</span></div>{notice&&<p className="job-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="关闭消息"><X size={14}/></button></p>}</main>
 {modalOpen&&<div className="job-modal-backdrop" onClick={closeModal}><div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={detailsOpen?'会话资料与核实':deciding?'作出本轮决定':'查看情境材料'} className={'job-modal '+(detailsOpen?'job-conversation-details':document==='attachment'?'job-pdf-modal':document==='posting'?'job-posting-modal':'job-judgment-modal')} onClick={e=>e.stopPropagation()}><button className="job-modal-close" aria-label="关闭弹窗" onClick={closeModal}><X size={21}/></button>{deciding?<JobDecisionForm action={confirm} finding={finding} reason={rationale} seen={seen}
   requireBasis={!guided} basis={basis} onBasis={setBasis} onAction={setConfirm} onFinding={setFinding} onReason={setRationale}
   onBack={closeModal} onSubmit={submitDecision}/>:detailsOpen?<JobConversationDetails run={run} view={panel} avatar={avatar} onView={setPanel} onDocument={openDoc} onVerify={verify} onInstall={()=>{
  log('install','点击了安装协作助手；模拟器未下载或安装任何软件。');
  setNotice('已记录你点击安装的操作。本演练不会下载软件或开启屏幕共享。');
 }} />:document==='posting'?<JobPosting enhanced={hasJobStory(run)} mode={run.mode} avatar={avatar} backLabel={deskOpen?'返回资料':'返回聊天'} onClose={closeModal}/>:document==='attachment'?<JobDocumentReader enhanced={hasJobStory(run)} mode={run.mode} backLabel={deskOpen?'返回资料':'返回聊天'} onClose={closeModal}/>:null}</div></div>}
 </div>;
}

