"use client";
import {recordPoint,forkRun} from '@/lib/story-branches';
import {WorkshopImage} from './WorkshopImage';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ArrowLeft,ArrowRight,FileText,Search,Smile,MoreHorizontal,X,MessageSquare,BookOpen,ChevronRight,ShieldCheck,Folder,HelpCircle,CornerUpLeft,Mic,MicOff,Volume2,VolumeX} from 'lucide-react';
import {SceneCards} from './SceneCards';
import {ConversationJump} from './ConversationJump';
import {WorkshopLookup} from './WorkshopLookup';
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
import {respondToFreeChat} from '@/lib/practice-episodes';
import {ScenarioLobby} from './ScenarioLobby';
import {ScenarioBrief} from './ScenarioBrief';
import {JobDecisionForm} from './JobDecisionForm';
import {JobConversationDetails,type JobDetailsView,type JobVerification} from './JobConversationDetails';
import {JobReview} from './JobReview';
import {JOB_HISTORY_KEY,readJobHistory,persistJobRun,persistJobReflection} from '@/lib/job-history';
import type {ReflectionRecord} from '@/lib/reflection-types';
export {JobRunRecord} from './JobHistory';
import {hasJobStory,jobStoryResponse,jobTerms,withJobStoryMail,withJobPublicFollowup,withJobConfirmedTerms} from '@/lib/job-story';
import {advanceJobEvent} from '@/lib/story-events';
import {JobStoryPanel} from './JobStoryPanel';
import documents from '@/lib/job-documents.json';
import type {JobFinding} from '@/lib/job-outcome';
import {jobChatInput,jobRequirementDeclined,jobTurnPlan,type JobChatInput} from '@/lib/job-conversation';
import {requestJobWorkshopReply,WorkshopChatBusy,WorkshopChatReplyRejected} from '@/lib/workshop-chat-client';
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
 const run=volatile??(requested?selected:restored);

 const [rationale,setRationale]=useState('');
 const [basis,setBasis]=useState<JobBasis[]|undefined>();
 const [finding,setFinding]=useState<JobFinding>('uncertain'),[deciding,setDeciding]=useState(false);
 const [retryTurn,setRetryTurn]=useState<(PendingJobReply&{reason:'busy'|'reply'|'connection'})|null>(null);
 const requestedMode=useSyncExternalStore(subscribe,()=>new URLSearchParams(window.location.search).get('mode')==='independent'?'independent':'learning',()=> 'learning');
 const [selectedMode,setMode]=useState<JobMode>(),[entered,setEntered]=useState(false),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[latestStreamId,setLatestStreamId]=useState<string|null>(null),[panel,setPanel]=useState<JobDetailsView>('materials'),[document,setDocument]=useState<'posting'|'attachment'|null>(null),[confirm,setConfirm]=useState<JobDecision|null>(null),[hint,setHint]=useState(false),[notice,setNotice]=useState(''),[deskOpen,setDeskOpen]=useState(false),[menu,setMenu]=useState(false),[emoji,setEmoji]=useState(false),[quote,setQuote]=useState<{name:string;text:string}|null>(null),[contactSearch,setContactSearch]=useState('');
 const speech=useWorkshopSpeech({
  onTranscript:text=>setDraft(previous=>(previous?`${previous} ${text}`:text).slice(0,1000)),
  onNotice:setNotice,
 });
 const mode=selectedMode??requestedMode;
 const modalOpen=Boolean(document||confirm||deskOpen||deciding);
 const inChat=entered||Boolean(requested&&run);
 const pending=useRef<AbortController|null>(null),scrollArea=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDivElement>(null);
 const active=useRef(run);useEffect(()=>{active.current=run;},[run]);
 const messageCount=run?.logs.filter(item=>item.action==='actor'||item.action==='user').length??0;
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);setEmoji(false);}};window.document.addEventListener('keydown',close);return()=>window.document.removeEventListener('keydown',close);},[]);

 useEffect(()=>{window.scrollTo({top:0,behavior:'instant'});},[run?.id,run?.decision,entered]);
 useEffect(()=>{if(!modalOpen)return;const body=window.document.body,previousOverflow=body.style.overflow;body.style.overflow='hidden';return()=>{body.style.overflow=previousOverflow;};},[modalOpen]);
 useEffect(()=>{if(!modalOpen)return;const previous=window.document.activeElement as HTMLElement|null;dialog.current?.focus();const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'){setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setDeciding(false);setQuote(null);setContactSearch('');}if(e.key==='Tab'){const nodes=dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary');if(!nodes?.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&(window.document.activeElement===first||window.document.activeElement===dialog.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&window.document.activeElement===last){e.preventDefault();first.focus();}}};window.document.addEventListener('keydown',handler);return()=>{window.document.removeEventListener('keydown',handler);previous?.focus();};},[document,deskOpen,deciding,modalOpen]);
 function save(value:JobRun){value=recordPoint(active.current,value);try{persistJobRun(localStorage,value);}catch{setNotice('浏览器未能保存本轮记录。请先导出已有记录并检查浏览器存储空间。');if(active.current?.id!==value.id)return false;}active.current=value;setVolatile(value);window.dispatchEvent(new Event('shiju-job'));return true;}
 function log(action:JobAction,text:string){const latest=active.current;if(latest)save(jobEvent(latest,action,text));}
 function start(next:JobMode,branch?:JobRun){pending.current?.abort();pending.current=null;speech.stopAll();setBusy(false);setLatestStreamId(null);if(!save(branch??makeJobRun(next)))return false;window.history.replaceState(null,'',branch?'/simulation?run='+encodeURIComponent(branch.id):'/simulation');setEntered(true);setFinding('uncertain');setDeciding(false);setMode(next);setPanel('materials');setRationale('');setBasis(undefined);setRetryTurn(null);setHint(false);setDraft('');setNotice('');setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setQuote(null);setContactSearch('');setEmoji(false);return true;}
 function back(){pending.current?.abort();speech.stopAll();setBusy(false);setLatestStreamId(null);setEntered(false);window.history.replaceState(null,'','/simulation');window.dispatchEvent(new Event('shiju-job'));setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setQuote(null);setContactSearch('');setEmoji(false);}
 function openDoc(kind:'posting'|'attachment'){
  if(!run)return;
  const docKey=hasJobStory(run)?('story-'+jobDocumentMode(run.mode)) as keyof typeof documents:jobDocumentMode(run.mode);
  const doc=documents[docKey];
  log(kind,kind==='posting'?(hasJobStory(run)?jobTerms.work+' '+jobTerms.pay+' '+jobTerms.settlement+' '+jobTerms.schedule:jobStories[run.mode].posting):[doc.org,doc.title,doc.code,...doc.sections.flat()].join('\n'));
  setDeskOpen(false);
  setDocument(kind);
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
  if(!confirm||!current||current.decision||(current.mode!=='learning'&&basis===undefined))return;
  const completed=finishJob(current,confirm,rationale,finding,current.mode==='learning'?undefined:basis);
  if(!completed.decision)return;
  pending.current?.abort();
  setBusy(false);
  if(!save(completed))return;
  setRetryTurn(null);
  setConfirm(null);
  setDeciding(false);
 }
 function pendingRun(turn:PendingJobReply){
  const current=active.current;
  return current?.id===turn.runId&&!current.decision&&current.logs.findLast(log=>log.action==='actor'||log.action==='user')?.id===turn.messageId?current:null;
 }
 async function getReply(turn:PendingJobReply){
  if(pending.current||!pendingRun(turn))return;
  const controller=new AbortController();
  pending.current=controller;setRetryTurn(null);setBusy(true);
  try{
   const storyReply=consultBeforeStory(turn.input)?undefined:jobStoryResponse(active.current!,turn.input.text);
   const remaining=storyReply?.remaining?.join('，');
   let lookup:ToolTrace|undefined;
   const remember=(trace:ToolTrace)=>{lookup=trace;};
   const generated=remaining?await requestJobWorkshopReply({...turn.input,text:remaining},controller.signal,remember):undefined;
   const reply=storyReply?[storyReply.reply,generated].filter(Boolean).join('\n\n'):await requestJobWorkshopReply(turn.input,controller.signal,remember);
   const latest=pendingRun(turn);
   if(!controller.signal.aborted&&latest){
    const replyText=[turn.ack,reply].filter(Boolean).join('\n');
    const updated={...jobEvent(latest,'actor',replyText),...storyReply?.schedulePatch};
    const replyId=updated.logs[updated.logs.length-1].id;
    if(lookup)updated.logs[updated.logs.length-1]={...updated.logs[updated.logs.length-1],lookup};
    if(storyReply?.steps?.length||storyReply?.removeSteps?.length)updated.storySteps=[...new Set([...(latest.storySteps??[]).filter(step=>!storyReply.removeSteps?.includes(step)),...(storyReply.steps??[])])];
    setLatestStreamId(replyId);
    save(updated);
    speech.speak(replyText);
   }
  }catch(error){
   if(!controller.signal.aborted&&pendingRun(turn))setRetryTurn({...turn,reason:error instanceof WorkshopChatBusy?'busy':error instanceof WorkshopChatReplyRejected?'reply':'connection'});
  }finally{
   if(pending.current===controller){pending.current=null;setBusy(false);}
  }
 }
 function send(message?:string){
  const current=active.current,text=(message??draft).trim().slice(0,1000);
  if(!current||current.decision||pending.current||!text)return;
  const local=respondToFreeChat(current,text,quote??undefined);
  if(local){if(save(local)){setQuote(null);setDraft('');setRetryTurn(null);setNotice('');}return;}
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
 let lastChallenge:JobRun|undefined;
 try{lastChallenge=readJobHistory(historyRaw)
  .filter(item=>item.mode!=='learning')
  .sort((a,b)=>b.logs[0].at.localeCompare(a.logs[0].at))[0];}catch{}
 const nextChallenge=nextJobChallenge(lastChallenge?.mode);
 if(!inChat||!run)return <div className="job-module job-lobby-page"><SiteNav active="/simulation"/><main className="job-lobby">{notice&&<p role="status">{notice}</p>}<ScenarioLobby alternateChallenge mode={mode==='learning'?'learning':'independent'} onMode={setMode} ready={ready} hasSession={false} completed={false} onStart={()=>start(mode==='learning'?'learning':nextChallenge)} resume={run&&!run.decision&&<button className="job-resume" onClick={()=>{setEntered(true);setMode(run.mode);}}>继续上次的{run.mode==='learning'?'引导演练':'独立挑战'}<ArrowRight size={16}/></button>}/></main></div>;
 const repair=run.mode==='learning'?legacyMaterialRepair(run.logs):undefined;
 const story=jobStories[run.mode],avatar='/previews/chat-recruiter-96.webp',seen=(action:JobAction)=>run.logs.some(l=>l.action===action);
 const guided=run.mode==='learning';
 const lastQuestion=run.logs.findLast(log=>log.action==='user');
 const latestInput=guided&&lastQuestion&&seen('attachment')?jobChatInput(run,lastQuestion.text,lastQuestion.quote):null;
 const replied=run.logs.findLast(log=>log.action==='user'||log.action==='actor')?.action==='actor';
 const showDecisionHint=replied&&!retryTurn&&!busy&&latestInput&&!jobRequirementDeclined(latestInput)&&jobTurnPlan(latestInput).includes('paymentMethod');
 let guidedAction;
 if(guided){
  if(!seen('posting'))guidedAction={label:'先看岗位说明',onClick:()=>openDoc('posting')};
  else if(!seen('attachment'))guidedAction={label:'查看办理附件',onClick:()=>openDoc('attachment')};
  else if(!seen('directory')||!seen('contact'))guidedAction={label:'查证岗位和联系人',onClick:()=>{setPanel('verify');setDeskOpen(true);}};
  else if(!busy)guidedAction={label:'提交判断',onClick:()=>{setConfirm(null);setDeciding(true);}};
 }
 const brief=<ScenarioBrief action={guidedAction}>
  <p>{guided?'你是正在找兼职的学生。同学群里有人转来一份招聘，你要决定是否继续应聘。':'你已收到兼职面试通过的通知，对方发来一份入职附件。请决定是否按附件办理，并说明依据。'}</p>
  <p>{guided?'可以先问工作和结算，再对照办理附件与核实信息。想好后，点「作出决定」提交判断。':'准备好后，点「作出决定」提交。'}</p>
 </ScenarioBrief>;
 return <div className="job-module job-conversation"><SiteNav active="/simulation"/><main className="job-stage"><div className="job-context"><button onClick={back} className="job-back"><ArrowLeft size={15}/>情境选择</button><span>{story.title}</span><div><span>{run.mode==='learning'?'引导演练':'独立挑战'}</span><span className="job-simulation-label">模拟会话</span></div></div>
 <div className="job-workspace"><aside className="job-contact-list"><label className="job-contact-search"><Search size={16}/><input aria-label="搜索联系人" value={contactSearch} onChange={e=>setContactSearch(e.target.value)} placeholder="搜索联系人"/></label>{story.name.includes(contactSearch.trim())?<button className="job-contact-selected" onClick={()=>{setPanel('materials');setDeskOpen(true);}}><WorkshopImage className="job-avatar" width={40} height={40} src={avatar} alt="虚构招聘联系人头像"/><div><strong>{story.name}</strong><p>{run.logs.filter(l=>l.action==='actor'||l.action==='user').at(-1)?.text}</p></div><time>{new Date(run.logs.at(-1)!.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</time></button>:<p className="job-no-contact">没有找到联系人</p>}<div className="job-sidebar-bottom"><MessageSquare size={17}/><span>人物、头像与材料均为演练设定</span></div></aside>
 <section className="job-chat" aria-label="与招聘联系人的聊天"><header><button className="job-chat-person" onClick={()=>{setPanel('materials');setDeskOpen(true);}}><strong>{story.name}</strong><span>{story.entry.split(' · ')[0]} · 新联系人</span></button><div className="job-chat-actions"><button className="job-evidence-entry" aria-label="核实信息" onClick={()=>{setPanel('verify');setDeskOpen(true);setMenu(false);}}><ShieldCheck size={17}/><span>核实信息</span>{(seen('directory')||seen('contact'))&&<i aria-label="已取得核实材料"/>}</button><button className="job-decision-entry" disabled={busy} onClick={()=>{setConfirm(null);setDeciding(true);setMenu(false);}}>作出决定<ArrowRight size={15}/></button>{run.mode==='learning'&&<button aria-label="学习提示" aria-expanded={hint} onClick={()=>{setHint(!hint);if(!hint)log('hint','查看了独立渠道核实的学习提示。');}}><HelpCircle size={20}/></button>}<button aria-label="会话菜单" aria-expanded={menu} onClick={()=>setMenu(!menu)}><MoreHorizontal size={24}/></button></div>{menu&&<><button className="job-menu-dismiss" aria-label="关闭会话菜单" onClick={()=>setMenu(false)}/><div className="job-menu"><button onClick={()=>{setPanel('materials');setDeskOpen(true);setMenu(false);}}><FileText size={16}/>联系人资料<ChevronRight size={14}/></button><button onClick={()=>{setPanel('verify');setDeskOpen(true);setMenu(false);}}><Folder size={16}/>已保存的核实材料<ChevronRight size={14}/></button><button onClick={()=>{setPanel('history');setDeskOpen(true);setMenu(false);}}><MessageSquare size={16}/>查看聊天记录<ChevronRight size={14}/></button><button onClick={()=>{setPanel('guide');setDeskOpen(true);setMenu(false);}}><HelpCircle size={16}/>演练说明<ChevronRight size={14}/></button></div></>}</header>{brief}{hint&&run.mode==='learning'&&<div className="job-hint" role="status"><BookOpen size={18}/><p>{story.hint}</p><button aria-label="收起学习提示" onClick={()=>setHint(false)}><X size={16}/></button></div>}<JobStoryPanel onAdvance={event=>{const current=active.current;if(current&&!pending.current)save(advanceJobEvent(current,event));}} onConfirmTerms={()=>{const current=active.current;if(current&&!pending.current)save(withJobConfirmedTerms(current));}} run={run} busy={busy||!!draft.trim()||!!quote} onSend={text=>void send(text)} onReadMail={()=>{const current=active.current;if(current&&!pending.current)save(withJobStoryMail(current));}} onPublicFollowup={()=>{const current=active.current;if(current&&!pending.current)save(withJobPublicFollowup(current));}}/><div className="job-chat-history"><div ref={scrollArea} tabIndex={0} aria-label="招聘消息记录" className="job-chat-scroll" role="log" aria-live="polite"><p className="job-chat-date"><time>{new Date(run.logs[0].at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time></p>{run.logs.filter(l=>l.action==='actor'||l.action==='user').map((l,i)=><div className={'job-message-group '+(l.action==='user'?'job-own-group':'')} key={l.id}><div className={'job-message '+(l.action==='user'?'job-mine':'')}><button className="job-avatar-button" aria-label={l.action==='user'?'我的大学生头像':'查看联系人资料'} disabled={l.action==='user'} onClick={()=>{setPanel('materials');setDeskOpen(true);}}><WorkshopImage className="job-avatar" width={40} height={40} src={l.action==='user'?'/previews/chat-student-96.webp':avatar} alt=""/></button><div className="job-message-content"><div className="job-bubble"><JobMessageBody text={l.text} actor={l.action==='actor'} repair={l.id===repair?.id?repair?.note:undefined} stream={l.id===latestStreamId}/>{l.action==='actor'&&<SceneCards run={run} message={l} onDocument={openDoc}/>}{l.lookup&&<WorkshopLookup trace={l.lookup} onDocument={run.decision?undefined:openDoc}/>}</div>{l.quote&&<div className="job-quote">{l.quote.name}：{l.quote.text}</div>}</div><button className="job-quote-action" aria-label={'引用消息：'+l.text.slice(0,20)} onClick={()=>{setQuote({name:l.action==='user'?'我':story.name,text:l.text.slice(0,160)});window.document.querySelector<HTMLTextAreaElement>('.job-composer textarea')?.focus();}}><CornerUpLeft size={15}/></button></div>{i===0&&<><div className="job-message"><WorkshopImage className="job-avatar" width={40} height={40} src={avatar} alt=""/><button className="job-posting-card" onClick={()=>openDoc('posting')}><span className="job-card-org">{story.org}</span><strong>{story.role}</strong><span>每周约 6 小时 · {story.code}</span><footer>招聘信息<ChevronRight size={13}/></footer></button></div><div className="job-message"><WorkshopImage className="job-avatar" width={40} height={40} src={avatar} alt=""/><button className="job-file-message" onClick={()=>openDoc('attachment')}><span><strong>{story.attachment}</strong><small>PDF 文件 · {seen('attachment')?'已查看':'查看文件'}</small></span><span className="job-pdf-icon"><FileText size={25}/><b>PDF</b></span></button></div></>}</div>)}{!retryTurn&&<EpisodeControls run={run} disabled={busy||!!draft.trim()||!!quote} commit={next=>save(next)}/>}{busy&&<p className="job-typing"><WorkshopThinking stages={['正在结合上下文核对演练资料…','正在生成回复并校验事实边界…']}/></p>}</div><ConversationJump key={run.id} area={scrollArea} turns={messageCount} busy={busy} own={run.logs.at(-1)?.action==='user'}/><span className="job-wallpaper-brand" aria-hidden="true">识局</span></div>{retryTurn&&<p className="job-notice workshop-chat-retry" role="status">{retryTurn.reason==='busy'?'会话暂忙。':retryTurn.reason==='reply'?'这条消息暂未收到回复。':'会话连接中断。'}<button type="button" onClick={()=>void getReply(retryTurn)}>{retryTurn.reason==='connection'?'重新连接':'再试一次'}</button></p>}
{showDecisionHint&&<p className="job-notice workshop-chat-retry" role="status">你可以继续核实，或点上方「作出决定」提交判断。</p>}
 <form className="job-composer" onSubmit={e=>{e.preventDefault();void send();}}><div className="job-composer-tools"><span><button type="button" aria-label="选择表情" aria-expanded={emoji} onClick={()=>setEmoji(!emoji)}><Smile size={21}/></button><button type="button" onClick={()=>openDoc('attachment')} aria-label="查看聊天文件"><Folder size={21}/></button><button type="button" className={speech.listening?'workshop-speech-active':undefined} title={speech.listening?'停止语音输入':'语音输入'} aria-label={speech.listening?'停止语音输入':'语音输入'} aria-pressed={speech.listening} disabled={busy} onClick={speech.toggleMic}>{speech.listening?<MicOff size={20}/>:<Mic size={20}/>}</button><button type="button" className={speech.audioOn?'workshop-speech-active':undefined} title={speech.audioOn?'关闭语音朗读':'开启语音朗读'} aria-label={speech.audioOn?'关闭语音朗读':'开启语音朗读'} aria-pressed={speech.audioOn} onClick={speech.toggleAudio}>{speech.audioOn?<Volume2 size={20}/>:<VolumeX size={20}/>}</button></span><small>{speech.listening?'正在聆听语音，识别后自动填入输入框…':'支持文字与语音输入 · 仅记录演练选择'}</small></div>{emoji&&<div className="job-emoji">{['🙂','👍','🤔','👌','🙏'].map(item=><button type="button" key={item} onClick={()=>{setDraft(draft+item);setEmoji(false);}}>{item}</button>)}</div>}<div className="job-input-row">{quote&&<div className="job-composer-quote"><span>引用 {quote.name}：{quote.text}</span><button type="button" aria-label="取消引用" onClick={()=>setQuote(null)}><X size={14}/></button></div>}<textarea value={draft} onChange={e=>setDraft(e.target.value)} aria-label="发送聊天消息" placeholder="输入消息" maxLength={1000} disabled={busy} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/><div className="job-send-row"><small>Enter 发送 · Shift + Enter 换行</small><button disabled={busy||!draft.trim()} type="submit">发送</button></div></div></form></section>
</div>
 <div className="job-session-foot"><span>识局 · 情境演练</span><span>核实依据 → 提交判断 → 查看本轮结果</span></div>{notice&&<p className="job-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="关闭消息"><X size={14}/></button></p>}</main>
 {(document||confirm||deskOpen||deciding)&&<div className="job-modal-backdrop" onClick={()=>{setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setDeciding(false);}}><div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={deskOpen?'会话资料与核实':deciding?'作出本轮决定':confirm?'确认本轮决定':'查看情境材料'} className={'job-modal '+(deskOpen?'job-conversation-details':document==='attachment'?'job-pdf-modal':document==='posting'?'job-posting-modal':'job-judgment-modal')} onClick={e=>e.stopPropagation()}><button className="job-modal-close" aria-label="关闭弹窗" onClick={()=>{setDocument(null);setConfirm(null);setDeskOpen(false);setMenu(false);setDeciding(false);}}><X size={21}/></button>{deciding?<JobDecisionForm action={confirm} finding={finding} reason={rationale} seen={seen}
   requireBasis={!guided} basis={basis} onBasis={setBasis} onAction={setConfirm} onFinding={setFinding} onReason={setRationale}
   onBack={()=>{setDeciding(false);setConfirm(null);}} onSubmit={submitDecision}/>:deskOpen?<JobConversationDetails run={run} view={panel} avatar={avatar} onView={setPanel} onDocument={openDoc} onVerify={verify} onInstall={()=>{
  log('install','点击了安装协作助手；模拟器未下载或安装任何软件。');
  setNotice('已记录你点击安装的操作。本演练不会下载软件或开启屏幕共享。');
 }} />:document==='posting'?<JobPosting enhanced={hasJobStory(run)} mode={run.mode} avatar={avatar} onClose={()=>setDocument(null)}/>:document==='attachment'?<JobDocumentReader enhanced={hasJobStory(run)} mode={run.mode} onClose={()=>setDocument(null)}/>:null}</div></div>}
 </div>;
}

