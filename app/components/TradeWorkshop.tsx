"use client";
import {replyProblem} from "@/lib/ai-client";
import {practiceId} from '@/lib/practice-id';

import {BranchReplay} from './BranchReplay';
import {recordPoint,forkRun} from '@/lib/story-branches';
import {WorkshopImage} from './WorkshopImage';
import {SceneCards,MaterialArchive} from './SceneCards';
import {ConversationJump} from './ConversationJump';
import {sendOnEnter,useWorkshopViewport} from './useWorkshopViewport';
import {WorkshopLookup} from './WorkshopLookup';
import {answerLocally,explainLocally} from '@/lib/workshop-offline';
import {useTurnFlow} from './useTurnFlow';
import {StreamingText,WorkshopThinking} from './StreamingText';
import {useWorkshopSpeech} from './useWorkshopSpeech';
import {pendingTradeText,tradeRequest} from '@/lib/workshop-recovery';
import {useWorkshopDraft} from './useWorkshopDraft';
import {Fragment,useCallback,useEffect,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {recordActivity,tradeActivity} from '@/lib/trade-activity';
import {meetingLabel} from '@/lib/story-negotiation';
import {Headset,History,MapPin,ArrowDown,ArrowLeft,ArrowRight,ChevronRight,ImageIcon,MessageSquare,Mic,MicOff,Package,Paperclip,Send,ShieldCheck,Store,Volume2,VolumeX,X} from 'lucide-react';
import {SiteNav} from './SiteNav';
import {ScenarioBrief} from './ScenarioBrief';
import {RecordedAIReflection,recordedReflectionStatus} from './JobAIReflection';
import {ReviewRunPicker} from './ReviewRunPicker';
import {prepareTradeImage,tradeImageTypes,type PreparedTradeImage} from '@/lib/trade-image';
import {EpisodeControls} from './EpisodeControls';
import {consultBeforeStory} from '@/lib/workshop-plan';
import {episodeDiscussion,respondToFreeChat} from '@/lib/practice-episodes';
import {requestWorkshopReply,requestTradeWorkshopReply,WorkshopChatBusy} from '@/lib/workshop-chat-client';
import type {TradeChat} from '@/lib/trade-dialogue';
import {tradeNextEventText,canAdvanceTradeEvent,advanceTradeEvent} from '@/lib/story-events';
import {tradeFollowupRequest,tradeStoryReply,tradeStoryReview,tradeSupportReply,withTradeSupport} from '@/lib/trade-story';
import {validateContextSelection} from '@/lib/reflection-context';
import type {ReflectionRecord} from '@/lib/reflection-types';
import {persistTradeReflection,tradeReflectionContext,tradeReviewBasis,tradeReviewInput} from '@/lib/trade-reflection';
import {finishTrade,getRefundStatus,hasRefundCode,drawTradeRun,paymentLabels,readTradeHistory,refundActions,refundLabels,refundOrder,refundRecords,refundTask,saveTradeRun,tradeActions,tradeBasisFeedback,tradeBasisLabels,tradeHistoryKey,tradeOrder,tradeOutcome,viewTradeEvidence,type RefundStage,type TradeBasis,type TradeDecision,type TradeEvidence,type TradeFinding,type TradeMessage,type TradeRefundStatus,type TradeRun} from '@/lib/trade-simulation';

const receiptThumb='/previews/trade-buyer-payment-156.webp';
const receiptSource='/documents/trade-buyer-payment.webp';
const refundCodeSource='/documents/trade-refund-cash-code.png';
const refundAvatarSource='/previews/trade-buyer-chen-96.webp';
const reflectionJumpId='trade-ai-reflection';
const paymentAmount=`¥${tradeOrder.price.toFixed(2)}`;
const refundAmount=`¥${refundOrder.price.toFixed(2)}`;
const panelTitles={support:'平台客服',receipt:'付款截图',order:'订单详情',afterSale:'售后详情',decision:'作出决定',sentImage:'我发送的图片'};
const actionLabels={...tradeActions,...refundActions};
const findingLabels={...paymentLabels,...refundLabels};
type TradePanel=keyof typeof panelTitles;
type TradeView='messages'|'orders';
type PendingTradeReply={ack?:string;runId:string;messageId:string;request:TradeChat;refundStage?:RefundStage};

function reviewUrl(id:string){
 return '/simulation/trade?run='+encodeURIComponent(id);
}

function chatTime(at:string){
 const value=new Date(at);
 return Number.isFinite(value.getTime())?value.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'';
}

function TradeAvatar({order}:{order:typeof tradeOrder}){
 return order===refundOrder
  ? <WorkshopImage className="trade-avatar" src={refundAvatarSource} alt="" width={38} height={38}/>
  : <span className="trade-avatar" aria-hidden="true">{order.buyer.at(-1)}</span>;
}

function TradeProduct({order,compact=false}:{order:typeof tradeOrder;compact?:boolean}){
 return <div className={`trade-product${compact?' trade-product-compact':''}`}>
  <div className="trade-product-photo" role="img" aria-label="叠放的二手教材"/>
  <div><strong>{order.product}</strong><span>订单 {order.id}</span></div>
  <b>{order===refundOrder?refundAmount:paymentAmount}</b>
 </div>;
}

function OrderDetails({payment,order}:{payment:'paid'|'unpaid';order:typeof tradeOrder}){
 return <dl className="trade-order-details">
  <div><dt>订单编号</dt><dd>{order.id}</dd></div>
  <div><dt>买家</dt><dd>{order.buyer}</dd></div>
  <div><dt>订单金额</dt><dd>{order===refundOrder?refundAmount:paymentAmount}</dd></div>
  <div><dt>交付方式</dt><dd>校内自提</dd></div>
  <div><dt>{order===refundOrder?'取消前付款状态':'付款状态'}</dt><dd><strong className={`trade-order-state is-${payment}`}>{paymentLabels[payment]}</strong></dd></div>
 </dl>;
}

function RefundDetails({status}:{status:TradeRefundStatus}){
 const record=refundRecords[status];
 return <section className="trade-platform-order">
  <TradeProduct order={refundOrder}/>
  <dl className="trade-order-details">
   <div><dt>订单状态</dt><dd>已取消</dd></div>
   <div><dt>售后记录</dt><dd>{record.record}</dd></div>
   <div><dt>退款金额</dt><dd>{status==='processing'?refundAmount:'待平台确认'}</dd></div>
   <div><dt>退回方式</dt><dd>{record.destination}</dd></div>
   <div><dt>处理状态</dt><dd><strong className="trade-order-state is-unpaid">{refundLabels[status]}</strong></dd></div>
  </dl>
  <p className="trade-refund-note">{record.note}</p>
 </section>;
}

function TradeDialog({title,onClose,children,drawer}:{title:string;drawer?:boolean;onClose:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 useLayoutEffect(()=>{
  const node=dialog.current;
  node?.showModal();
  return ()=>node?.close();
 },[]);
 useEffect(()=>{if(dialog.current)dialog.current.scrollTop=0;heading.current?.focus({preventScroll:true});},[title]);
 return <dialog ref={dialog} className={drawer?'trade-dialog market-drawer':'trade-dialog'} aria-labelledby="trade-dialog-title"
  onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
  <header><h2 id="trade-dialog-title" ref={heading} tabIndex={-1}>{title}</h2><button type="button" aria-label="关闭窗口" onClick={onClose}><X size={20}/></button></header>
  <div className="trade-dialog-body">{children}</div>
 </dialog>;
}

function OrderActivity({run}:{run:TradeRun}){
 const steps=run.storySteps??[];
 const meeting=steps.includes('meetingWithdrawn')?'交接已暂停'
  :steps.includes('meetingAgreed')?'已约定 · '+(run.meetingPlan?meetingLabel(run.meetingPlan):'图书馆正门')
  :steps.includes('meetingProposed')&&!run.meetingProposal?'交接提议待确认':'';
 return <aside className="market-activity" aria-label="订单动态">
  <h2><History size={18}/>订单动态</h2>
  <ol aria-live="polite">{tradeActivity(run).map(row=><li key={row.key}>
   <span>{row.label}</span>{row.at&&<time dateTime={row.at}>{new Date(row.at).toDateString()!==new Date(run.startedAt).toDateString()&&new Date(row.at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '}{chatTime(row.at)}</time>}
  </li>)}</ol>
  {(meeting||run.meetingProposal||steps.includes('refundPlatformRoute')||steps.includes('bookIssueHold'))&&
   <div className="market-meeting"><h3>{run.scenario?'退款沟通':'交接安排'}</h3>
    {meeting&&<p>{meeting}</p>}
    {run.meetingProposal&&<p>待确认 · {meetingLabel(run.meetingProposal)}</p>}
    {steps.includes('bookIssueHold')&&<p>{steps.includes('bookIssueClarified')?'已补充书况说明':'需进一步核对书况'}</p>}
    {steps.includes('refundPlatformRoute')&&<p>已沟通由平台处理退款</p>}
   </div>}
 </aside>;
}

function SupportThread({run,busy,onQuery,onFollow}:{run:TradeRun;busy:boolean;onQuery:()=>void;onFollow:()=>void}){
 const refund=run.scenario==='refund';
 const order=refund?refundOrder:tradeOrder;
 const asked=run.storySteps?.includes('support');
 const follow=run.storySteps?.includes('supportFollowup');
 const subject=refund?'售后处理进度':'付款状态';
 return <section className="market-thread" aria-label="客服会话">
  <TradeProduct order={order} compact/>
  <p className="market-sim-note">教学模拟 · 仅查询本轮订单</p>
  <div role="log" aria-live="polite">
   <div className="market-service-message"><Headset size={18}/><p>你好，我是校园交易平台客服。需要帮你核对这笔订单的{subject}吗？</p></div>
   {asked&&<>
    <p className="market-question">请帮我查一下订单 {order.id} 的{subject}。</p>
    <div className="market-service-message"><Headset size={18}/><p>{tradeSupportReply(run).replace(/^平台客服模拟回信：/,'')}</p></div>
   </>}
   {follow&&<>
    <p className="market-question">这笔查询有新进展了吗？</p>
    <div className="market-service-message"><Headset size={18}/><p>{tradeNextEventText(run,'supportFollowup').split('\n').slice(1).join('\n')}</p></div>
   </>}
  </div>
  {!asked?<button type="button" className="trade-primary" disabled={busy} onClick={onQuery}>向平台查询本笔订单<Send size={15}/></button>
   :canAdvanceTradeEvent(run,'supportFollowup')?<button type="button" className="trade-secondary" disabled={busy} onClick={onFollow}>追问处理进度<Send size={15}/></button>
   :<p className="market-sim-note">以上为本轮全部咨询记录</p>}
 </section>;
}

export function TradeWorkshop(){
 const [runs,setRuns]=useState<TradeRun[]>([]);
 const [run,setRun]=useState<TradeRun|null>(null);
 const workshop=useWorkshopViewport();
 const [loaded,setLoaded]=useState(false);
 const [historyOnly,setHistoryOnly]=useState(false);
 const [storageIssue,setStorageIssue]=useState('');
 const [selectedAction,setSelectedAction]=useState<TradeDecision['action']|''>('');
 const [finding,setFinding]=useState<TradeFinding>('unknown');
 const [selectedBasis,setSelectedBasis]=useState<TradeBasis|''>('');
 const [reason,setReason]=useState('');
 const [draft,setDraft]=useWorkshopDraft('trade',run);
 const [draftImage,setDraftImage]=useState<PreparedTradeImage|null>(null);
 const [imageIssue,setImageIssue]=useState('');
 const [preparingImage,setPreparingImage]=useState(false);
 const [sentImages,setSentImages]=useState<Record<string,PreparedTradeImage>>({});
 const [openedImage,setOpenedImage]=useState<PreparedTradeImage|null>(null);
 const [failure,setRetryTurn]=useState<(PendingTradeReply&{notice?:string;busy:boolean;stopped?:boolean})|null>(null);
 const [waiting,setWaiting]=useState<PendingTradeReply|null>(null);
 const [latestStreamId,setLatestStreamId]=useState<string|null>(null);
 const busy=!!waiting;
 const flow=useTurnFlow();
 const speech=useWorkshopSpeech({
  onTranscript:text=>setDraft(previous=>(previous?`${previous} ${text}`:text).slice(0,1000)),
  onNotice:setImageIssue,
 });
 const [panel,setPanel]=useState<TradePanel|null>(null);
 const [view,setView]=useState<TradeView>('messages');
 const active=useRef<TradeRun|null>(null);
 const pending=useRef<AbortController|null>(null);
 const conversation=useRef<HTMLOListElement>(null);
 const fileInput=useRef<HTMLInputElement>(null);
 const imageSelection=useRef<symbol|null>(null);
 const initialized=useRef(false);
 const persist=useCallback((next:TradeRun)=>{
  next=recordPoint(active.current,recordActivity(active.current,next));
  let current=next;
  let saved=false;
  try{
   const history=saveTradeRun(localStorage,next);
   setRuns(history);
   current=history.find(item=>item.id===next.id)??next;
   saved=true;
  }
  catch{setStorageIssue('浏览器未能保存这轮记录。你仍可完成当前演练。');}
  active.current=current;
  setRun(current);
  return saved;
 },[]);

 useEffect(()=>{
  // Preload full receipt image so opening the modal paints without a blank frame.
  const img=new window.Image();
  img.src=receiptSource;
 },[]);

 useEffect(()=>{
  // Wait for hydration before restoring browser storage.
  let cancelled=false;
  queueMicrotask(()=>{
   if(cancelled||initialized.current)return;
   initialized.current=true;
   const query=new URLSearchParams(location.search);
   const scenario=query.get('mode')==='independent'?'refund':undefined;
   const id=query.get('run');
   const records=!id&&(query.get('history')==='1'||location.hash==='#trade-history');
   setHistoryOnly(records);
   let history:TradeRun[]=[];
   try{history=readTradeHistory(localStorage.getItem(tradeHistoryKey));}
   catch{setStorageIssue('浏览器里的演练记录暂时无法读取。');}
   setRuns(history);
   if(!records){
    const current=id?history.find(item=>item.id===id):history.find(item=>item.scenario===scenario&&!item.decision);
    if(current){active.current=current;setRun(current);}
    else if(id)setStorageIssue('当前浏览器中找不到这轮演练记录。');
    else {
     persist(drawTradeRun(history,scenario));
    }
   }
   setLoaded(true);
  });
  return ()=>{cancelled=true;pending.current?.abort();imageSelection.current=null;};
 },[persist]);



 function changeRun(next:TradeRun|null){
  pending.current?.abort();
  pending.current=null;
  active.current=next;
  setRun(next);
  setSelectedAction('');
  setFinding('unknown');
  setSelectedBasis('');
  setReason('');
  setDraft('');
  imageSelection.current=null;
  setDraftImage(null);
  setImageIssue('');
  setPreparingImage(false);
  setSentImages({});
  setOpenedImage(null);
  setRetryTurn(null);
  speech.stopAll();
  setLatestStreamId(null);
  setWaiting(null);
  setPanel(null);
  setView('messages');
  window.scrollTo(0,0);
 }

 function replay(index:number){
  if(!run?.decision)return false;
  const next=forkRun(run,index);
  const history=saveTradeRun(localStorage,next);
  setRuns(history);
  changeRun(next);
  window.history.replaceState(null,'',reviewUrl(next.id));
  return true;
 }

 function start(){
  const scenario=run?.scenario;
  const next=drawTradeRun(runs,scenario);
  changeRun(next);
  persist(next);
  window.history.replaceState(null,'',scenario==='refund'?'/simulation/trade?mode=independent':'/simulation/trade');
 }

 function openEvidence(kind:TradeEvidence){
  if(!active.current)return;
  if(!active.current.decision){
   persist(viewTradeEvidence(active.current,kind));
   if(kind!=='screenshot')setView('orders');
  }
  setPanel(kind==='screenshot'?'receipt':kind);
 }

 async function attach(file:File){
  if(!active.current||active.current.decision||pending.current||imageSelection.current||active.current.messages.length>=99)return;
  const selection=Symbol();
  imageSelection.current=selection;
  setPreparingImage(true);
  setImageIssue('');
  try{
   const image=await prepareTradeImage(file);
   if(imageSelection.current===selection)setDraftImage(image);
  }catch(error){
   if(imageSelection.current===selection)setImageIssue(error instanceof Error?error.message:'无法处理这张图片。');
  }finally{
   if(imageSelection.current===selection){imageSelection.current=null;setPreparingImage(false);}
  }
 }

 function send(event:FormEvent){
  event.preventDefault();
  const current=active.current;
  const text=draft.trim();
  const image=draftImage;
  if(!current||current.decision||pending.current||imageSelection.current||(!text&&!image)||current.messages.length>=99)return;
  const local=!image&&respondToFreeChat(current,text);
  if(local){persist(local);setDraft('');setRetryTurn(null);return;}
  const userMessage:TradeMessage={id:practiceId(),role:'seller',text,at:new Date().toISOString(),...(image?{hasImage:true}:{})};
  const turn=tradeRequest(current,userMessage,image?.src);
  persist({...current,promises:turn.request.promises,messages:[...current.messages,userMessage]});
  if(image)setSentImages(previous=>Object.fromEntries([...Object.entries(previous).slice(-11),[userMessage.id,image]]));
  setDraft('');
  setDraftImage(null);
  setImageIssue('');
  void getReply(turn);
 }

 function pendingRun(turn:PendingTradeReply){
  const current=active.current;
  return current?.id===turn.runId&&!current.decision&&current.messages.at(-1)?.id===turn.messageId?current:null;
 }

 function stopWaiting(){
  if(!waiting||!pending.current||!pendingRun(waiting))return;
  const interrupted=pending.current;
  pending.current=null;
  interrupted.abort();
  setWaiting(null);
  setRetryTurn({...waiting,busy:false,stopped:true});
 }
 async function getReply(turn:PendingTradeReply,offline=false){
  if(pending.current||!pendingRun(turn)||(offline&&turn.request.image))return;
  const controller=new AbortController();
  const turnFlow=flow.begin(controller.signal);
  pending.current=controller;
  setRetryTurn(null);
  setWaiting(turn);
  try{
   const discussion=turn.request.image?undefined:episodeDiscussion(active.current!,turn.request.text);
   const story=!discussion&&!turn.request.image&&!consultBeforeStory(turn.request)?tradeStoryReply(active.current!,turn.request.text):undefined;
   const request=tradeFollowupRequest(turn.request,story);
   const explanation=discussion?offline?explainLocally(discussion):await requestWorkshopReply(discussion,controller.signal,135,false,22000,turnFlow.report):undefined;
   const generated:Awaited<ReturnType<typeof requestTradeWorkshopReply>>|undefined=explanation?{text:explanation.text,meta:explanation.meta}:request?offline?answerLocally(request):await requestTradeWorkshopReply(request,controller.signal,turnFlow.report):undefined;
   const reply=story?{text:[story.text,generated?.text].filter(Boolean).join('\n\n')}:generated!;
   const latest=pendingRun(turn);
   if(controller.signal.aborted||!latest)return;
   const refundCode=request?.refundStage==='discussing'&&generated?.attachment==='refund-code'&&!hasRefundCode(latest);
   const replyId=practiceId();
   const replyText=[turn.ack,reply.text].filter(Boolean).join('\n');
   turnFlow.finish(replyId,generated?.meta?.engine);
   setLatestStreamId(replyId);
   persist({...latest,...(story?{storySteps:story.steps,meetingPlan:story.meetingPlan,meetingProposal:story.meetingProposal}:{}),messages:[...latest.messages,{id:replyId,role:'buyer',text:replyText,at:new Date().toISOString(),...(refundCode?{refundCode:true}:generated?.lookup?{lookup:generated.lookup}:{})}]});
   speech.speak(replyText);
  }catch(error){
   if(!controller.signal.aborted&&pendingRun(turn))setRetryTurn({...turn,notice:replyProblem(error),stopped:false,busy:error instanceof WorkshopChatBusy});
  }finally{
   if(pending.current===controller){pending.current=null;setWaiting(null);}
  }
 }

 function submit(event:FormEvent){
  event.preventDefault();
  const current=active.current;
  if(!current||current.decision||pending.current||imageSelection.current||!selectedAction||(!current.scenario&&!selectedBasis))return;
  const completed=finishTrade(current,{action:selectedAction,finding,reason,...(!current.scenario&&selectedBasis?{basis:selectedBasis}:{})});
  if(!completed.decision)return;
  setPreparingImage(false);
  setDraftImage(null);
  setRetryTurn(null);
  speech.stopAll();
  setLatestStreamId(null);
  setWaiting(null);
  if(persist(completed)){
   window.history.replaceState(window.history.state,'',reviewUrl(completed.id));
  }
  setPanel(null);
  window.scrollTo(0,0);
 }

 function exportRun(item:TradeRun){
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,runs:[item]},null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download=`识局-二手交易-${item.id}.json`;
  anchor.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }

 function saveReflection(id:string,record:ReflectionRecord){
  if(active.current?.id!==id)return false;
  try{
   const history=persistTradeReflection(localStorage,id,record);
   const updated=history.find(item=>item.id===id)!;
   active.current=updated;
   setRun(updated);
   setRuns(history);
   return true;
  }catch{return false;}
 }

 const outcome=run?tradeOutcome(run):null;
 const review=run&&tradeReviewInput(run);
 const previousRun=run?.branch?.parent?runs.find(r=>r.id===run.branch?.parent):undefined;
 // The replay panel and the AI review share a parent and must retain distinct identities on save.
 const replayPanel=run?.decision&&<BranchReplay key={'replay:'+run.id} run={run} original={previousRun} replay={replay}/>;
 const context=review&&tradeReflectionContext(review);
 const basis=review?tradeReviewBasis(review):'';
 const reflection=run?.reflection;
 const saved=context&&reflection?.basis===basis&&validateContextSelection(reflection.selection,context)?reflection:undefined;
 const lastMessage=run?.messages.at(-1);
 const refund=run?.scenario==='refund';
 const decisionBasis=run?.decision?.basis;
 const refundStatus=run?getRefundStatus(run):'processing';
 const refundRecord=refundRecords[refundStatus];
 const canUseRefundCode=Boolean(run&&hasRefundCode(run));
 const deliveryStep=!run||view!=='messages'?undefined:!run.screenshotViewed
  ?{label:'打开付款截图',onClick:()=>openEvidence('screenshot')}
  :!run.orderViewed?{label:'去核对订单',onClick:()=>setView('orders')}
  :busy||preparingImage?undefined:{label:'提交判断',onClick:()=>setPanel('decision')};
 const lastSent=run?.messages.at(-1);
 const missing=run&&!busy&&!failure&&lastSent?.role==='seller'?pendingTradeText(run):undefined;
 const missingImage=!busy&&!failure&&lastSent?.role==='seller'&&lastSent.hasImage;
 const retryTurn=busy?null:failure??(missing?{...missing,busy:false,stopped:false}:null);
 const order=refund?refundOrder:tradeOrder;
 const attachmentTitle=refund?'收款码':'付款截图';
 const hasSupport=run?.storySteps?.includes('support');
 const supportReady=run&&(refund?run.afterSaleViewed:run.orderViewed);
 function advance(event:'handoverReady'|'supportFollowup'){
  const current=active.current;
  if(current&&!pending.current)persist(advanceTradeEvent(current,event));
 }
 const backUrl='/simulation?scenario=trade'+(refund?'&mode=independent':'');
 return <div className="trade-module" ref={workshop}>
  <SiteNav active={run?.decision?'/review':'/simulation'}/>
  <main className="trade-main">
   {run?.decision&&<ReviewRunPicker scenario="trade" id={run.id}/>}
   <div className="trade-topline"><a className="trade-back" href={historyOnly?'/records?tab=runs':backUrl}><ArrowLeft size={16}/>{historyOnly?'学习记录':'情境选择'}</a>{run&&!run.decision&&<span className="trade-simulation-label">{flow.sourceFor(lastMessage?.id)??'教学模拟'} · {refund?'独立挑战':'引导演练'}</span>}</div>
   {storageIssue&&<p className="trade-notice" role="status">{storageIssue}</p>}
   {run&&!run.decision&&<>
    <section className={'trade-market is-'+view} aria-label="校园二手交易工作台">
     <header className="trade-market-header">
      <h1>校园二手交易</h1>
      <div className="trade-market-tabs" role="group" aria-label="交易导航">
       <button type="button" aria-pressed={view==='messages'} onClick={()=>setView('messages')}><MessageSquare size={17}/>消息</button>
       <button type="button" aria-pressed={view!=='messages'} onClick={()=>setView('orders')}><Store size={17}/>我卖出的</button>
      </div>
      <button className="trade-primary trade-finish" type="button" aria-haspopup="dialog" disabled={busy||preparingImage} onClick={()=>setPanel('decision')}>作出决定<ChevronRight size={15}/></button>
     </header>
     {refund?<ScenarioBrief compact={busy||!!retryTurn}><p>{refundTask} 想好后，点「作出决定」。</p></ScenarioBrief>:<ScenarioBrief compact={busy||!!retryTurn} action={deliveryStep}>
      <p>你是正在卖二手高数教材的学生。买家小周发来了付款截图，你要决定现在能不能交书。</p>
      <p>你可以给小周发消息，也可以从「我卖出的」查看这笔订单。想好后，点「作出决定」提交判断。</p>
     </ScenarioBrief>}
     {view==='messages'?<div className="trade-market-content">
      <aside className="trade-inbox" aria-label="交易消息列表">
       <h2>消息</h2>
       <div className="trade-inbox-current">
        <TradeAvatar order={order}/>
        <div><strong>{order.buyer}</strong><p>{lastMessage?.role==='seller'?'我：':''}{lastMessage?.text||(lastMessage?.hasImage?'[图片]':'')}</p></div>
        {lastMessage?.at&&<time dateTime={lastMessage.at}>{chatTime(lastMessage.at)}</time>}
       </div>
       <button type="button" className="market-inbox-link" onClick={()=>setView('orders')}><Package size={17}/>查看交易订单<ChevronRight size={15}/></button>
       {supportReady&&<button type="button" className="market-inbox-link" onClick={()=>setPanel('support')}><Headset size={17}/>平台客服<ChevronRight size={15}/></button>}
      </aside>
      <section className="trade-chat" aria-labelledby="trade-chat-title">
       <header className="trade-chat-header"><TradeAvatar order={order}/><div><h2 id="trade-chat-title">{order.buyer}</h2><p>买家</p></div></header>
       <div className="trade-chat-product"><TradeProduct order={order} compact/></div>
      <ol tabIndex={0} className="trade-messages" aria-label="买家会话" aria-live="polite" ref={conversation}>
       {run.messages.map((message,index)=>{
        const at=message.at??(index===0?run.startedAt:undefined);
        return <Fragment key={message.id}>
         <li className={message.role==='seller'?'trade-own-message':'trade-buyer-message'}>
          <div className="trade-message-meta"><span>{message.role==='seller'?'我':order.buyer}</span>{at&&<time dateTime={at}>{chatTime(at)}</time>}</div>
          {message.text&&<p><StreamingText text={message.text} animate={message.role==='buyer'&&message.id===latestStreamId}/></p>}
          {message.role==='buyer'&&<SceneCards run={run} message={message} onReceipt={()=>openEvidence('screenshot')}/>}
          {message.lookup&&<WorkshopLookup trace={message.lookup} result={message.text} onReceipt={!refund||canUseRefundCode?()=>openEvidence('screenshot'):undefined}/>}
          {message.hasImage&&(sentImages[message.id]?<button className="trade-sent-image" type="button" aria-label="查看我发送的图片" onClick={()=>{setOpenedImage(sentImages[message.id]);setPanel('sentImage');}}>
           <WorkshopImage {...sentImages[message.id]} alt=""/>
          </button>:<p className="trade-image-placeholder">[图片原件未保存]</p>)}
         </li>
         {(message.refundCode||index===0&&(!refund||run.refundStatus===undefined))&&<li className="trade-attachment-item"><button className="trade-attachment" type="button" onClick={()=>openEvidence('screenshot')} aria-label={`查看买家${attachmentTitle}`}>
          <WorkshopImage className={refund?'trade-code-thumb':undefined} src={refund?refundCodeSource:receiptThumb} alt="" width={52} height={62}/>
          <span><strong>{attachmentTitle}</strong><small>{run.screenshotViewed?'已查看':'查看附件'}</small></span><ImageIcon size={18} aria-hidden="true"/>
         </button></li>}
        </Fragment>;
       })}
       {!retryTurn&&<EpisodeControls run={run} disabled={busy||!!draft.trim()||!!draftImage||preparingImage} commit={next=>persist(next)}/>}
       {busy&&<li className="trade-typing" role="status"><WorkshopThinking stage={flow.stage}/><button className="workshop-stop" type="button" onClick={stopWaiting}>停止等待</button></li>}
      </ol>
      <ConversationJump key={run.id} area={conversation} turns={run.messages.length} busy={busy} own={run.messages.at(-1)?.role==='seller'}/>
      <form className="trade-composer" onSubmit={send} onPaste={event=>{
       const file=Array.from(event.clipboardData.files).find(item=>tradeImageTypes.includes(item.type));
       if(file&&!busy&&!preparingImage&&run.messages.length<99){event.preventDefault();void attach(file);}
      }}>
       {draftImage&&<div className="trade-image-draft">
        <WorkshopImage {...draftImage} loading="eager" alt="待发送图片预览"/>
        <p>图片仅供本轮对话参考，不会更改订单。启用云端识图时，图片会发送给 AI 服务。请先遮挡个人信息。</p>
        <button className="trade-image-control" disabled={preparingImage} type="button" aria-label="移除待发送图片" onClick={()=>{setDraftImage(null);setImageIssue('');}}><X size={17} aria-hidden="true"/></button>
       </div>}
       <div>
        <input type="file" hidden accept={tradeImageTypes.join(',')} ref={fileInput} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void attach(file);}}/>
        <button className="trade-image-control" type="button" title="添加截图" aria-label="添加截图" disabled={busy||preparingImage||run.messages.length>=99} onClick={()=>fileInput.current?.click()}><Paperclip size={18} aria-hidden="true"/></button>
        <button className={'trade-image-control'+(speech.listening?' workshop-speech-active':'')} type="button" title={speech.listening?'停止语音输入':'语音输入'} aria-label={speech.listening?'停止语音输入':'语音输入'} aria-pressed={speech.listening} disabled={busy||preparingImage||run.messages.length>=99} onClick={speech.toggleMic}>{speech.listening?<MicOff size={18} aria-hidden="true"/>:<Mic size={18} aria-hidden="true"/>}</button>
        <button className={'trade-image-control'+(speech.audioOn?' workshop-speech-active':'')} type="button" title={speech.audioOn?'关闭语音朗读':'开启语音朗读'} aria-label={speech.audioOn?'关闭语音朗读':'开启语音朗读'} aria-pressed={speech.audioOn} onClick={speech.toggleAudio}>{speech.audioOn?<Volume2 size={18} aria-hidden="true"/>:<VolumeX size={18} aria-hidden="true"/>}</button>
        <textarea id="trade-message" rows={1} enterKeyHint="send" onKeyDown={sendOnEnter} readOnly={run.messages.length>=99}
         aria-label="给买家发消息" value={draft} onChange={event=>setDraft(event.target.value)} maxLength={1000} placeholder={run.messages.length>=99?'本轮已达消息上限':speech.listening?'正在聆听语音…':busy?'等待回复时可先写下一条':'发消息'}/>
        <button type="submit" disabled={(!draft.trim()&&!draftImage)||busy||preparingImage||run.messages.length>=99}><Send size={16}/><span>发送</span></button>
       </div>
       {run.messages.length>=99?<p role="status">本轮消息已达上限，可继续核实订单或作出决定。</p>:draft.length>=900&&<p role="status">{draft.length} / 1000</p>}
       {preparingImage&&<p role="status">正在处理图片…</p>}
       {imageIssue&&<p role="status">{imageIssue}</p>}
        {missingImage&&!draftImage&&<p className="workshop-chat-retry" role="status">上次的图片还没有回复。图片未保存，如需继续请重新选择。</p>}
       {retryTurn&&<p className="workshop-chat-retry"  role="status">{retryTurn.stopped?'已停止等待。':missing?'上一条待回复':retryTurn.busy?'会话暂忙。':failure?.notice??'未收到回复，请重试。'}<button type="button" onClick={()=>void getReply(retryTurn)}>{missing||retryTurn.stopped?'继续获取回复':retryTurn.busy?'再试一次':'重新连接'}</button>{!retryTurn.request.image&&<button type="button" onClick={()=>void getReply(retryTurn,true)}>用本地回复</button>}</p>}
      </form>
      </section>
     </div>:<section className="trade-orders" aria-label="本人卖家订单">
      <div className="market-sales">
       <header className="trade-orders-header"><h2>我卖出的</h2><span>共 1 笔订单</span></header>
       <article className="trade-order-row">
        <div className="trade-row-top"><span><TradeAvatar order={order}/>买家 · {order.buyer}</span>
         <strong className={'market-status '+(refund?'cancelled':run.orderViewed?run.payment:'unseen')}>
          {refund?'订单已取消':run.orderViewed?paymentLabels[run.payment]:'待查看订单'}
         </strong>
        </div>
        <TradeProduct order={order}/>
        <div className="market-delivery"><MapPin size={15}/>校内自提</div>
        <footer>
         <button className="trade-secondary" type="button" onClick={()=>setView('messages')}><MessageSquare size={16}/>联系买家</button>
         {refund&&run.orderViewed&&<button className="trade-secondary" type="button" onClick={()=>openEvidence('afterSale')}>查看售后</button>}
         <button className="trade-primary" type="button" onClick={()=>openEvidence('order')}>查看订单<ChevronRight size={15}/></button>
        </footer>
       </article>
       <section className="market-support">
        <div className="market-icon"><Headset size={21}/></div>
        <div><h3>平台客服</h3><p>{hasSupport?(run.storySteps?.includes('supportFollowup')?'已收到后续回复':'客服已回复本笔查询'):supportReady?'可就本笔订单向平台咨询':refund?'查看售后详情后可咨询退款进度':'查看订单详情后可向平台查询'}</p></div>
        {supportReady&&<button type="button" className="trade-secondary" onClick={()=>setPanel('support')}>{hasSupport?'查看会话':'联系客服'}<ChevronRight size={15}/></button>}
       </section>
       {canAdvanceTradeEvent(run,'handoverReady')&&<button type="button" className="trade-secondary" disabled={busy} onClick={()=>advance('handoverReady')}>约定当面验书<ChevronRight size={15}/></button>}
       {run.storySteps?.includes('handoverReady')&&<p className="market-handover">{tradeNextEventText(run,'handoverReady')}</p>}
      </div>
      <OrderActivity run={run}/>
     </section>}
    </section>
   </>}
   {run?.decision&&outcome&&<><header className="trade-review-heading"><span><ShieldCheck size={18}/>{refund?'独立挑战':'引导演练'} · 本轮复盘</span><h1>{outcome.title}</h1><p>{outcome.detail}</p>
    {review&&context&&<div className="trade-reflection-entry">
     <a className="trade-primary" href={'#'+reflectionJumpId}>{saved?'查看 AI 复盘':'前往 AI 复盘'}<ArrowDown size={16} aria-hidden="true"/></a>
     <span aria-live="polite">{recordedReflectionStatus(saved)}</span>
    </div>}
    {decisionBasis&&<section className="trade-basis-review" aria-label="判断依据反馈">
     <div><h2>你选的依据 · {tradeBasisLabels[decisionBasis]}</h2><p>{tradeBasisFeedback(decisionBasis,run.orderViewed?run.payment:undefined,run.decision.action)}</p></div>
     {(run.screenshotViewed||run.orderViewed)&&<div className="trade-basis-links">
      {run.screenshotViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('screenshot')}>对照付款截图</button>}
      {run.orderViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('order')}>对照本人订单</button>}
     </div>}
    </section>}
   </header>
    <nav className="review-links" aria-label="复盘导航"><a href="#trade-checks">核实记录</a>{review&&context&&<a href="#review-practice">针对性练习</a>}<a href="#branch-replay">{previousRun?'对照两次选择':'换个选择再试'}</a></nav>
    {previousRun&&replayPanel}
    <div className="trade-columns" id="trade-checks" tabIndex={-1}>
     <section className="trade-panel trade-review"><h2>本轮看到了什么</h2>
      {refund?<>
       <article><h3>买家的退款消息</h3><p>小陈说还没收到退款。{run.screenshotViewed?'你查看了买家发来的收款码。':canUseRefundCode?'你提交前没有打开买家发来的收款码。':'本轮聊天未出现收款码。'}</p>{run.screenshotViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('screenshot')}>回看收款码</button>}</article>
       <article><h3>本人卖家订单</h3><p>{run.orderViewed?`订单 ${order.id} 显示已取消。`:'本轮未打开本人卖家订单。'}</p>{run.orderViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('order')}>回看订单详情</button>}</article>
       <article><h3>平台售后记录</h3><p>{run.afterSaleViewed?`你查到「${refundLabels[refundStatus]}」。${refundRecord.note}`:'本轮提交前没有打开售后详情。现在可以回看平台记录。'}</p><button type="button" className="trade-inline" onClick={()=>openEvidence('afterSale')}>{run.afterSaleViewed?'回看售后详情':'查看售后详情'}</button></article>
      </>:<>
       <article><h3>买家付款截图</h3><p>{run.screenshotViewed?`图中订单 ${tradeOrder.id} 显示「支付成功」。这份材料来自买家。`:'本轮未打开买家付款截图。'}</p>{run.screenshotViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('screenshot')}>回看付款截图</button>}</article>
       <article><h3>本人卖家订单</h3><p>{run.orderViewed?`模拟平台中，同一订单 ${tradeOrder.id} 显示「${paymentLabels[run.payment]}」。`:'本轮未打开本人卖家订单，付款状态仍待独立核实。'}</p>{run.orderViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('order')}>回看订单详情</button>}</article>
       {run.screenshotViewed&&run.orderViewed&&<article><h3>两份材料对照</h3><p>{run.payment==='paid'?'截图和本人订单显示一致，结论以本人订单为依据。':'截图显示支付成功，本人订单显示待付款。应以本人订单为依据。'}</p></article>}
      </>}
     </section>
     <section className="trade-panel trade-review"><h2>沟通带来的后续</h2><MaterialArchive run={run}/>{tradeStoryReview(run).length?tradeStoryReview(run).map(text=><p key={text}>{text}</p>):<p>本轮未登记交接协商或平台查询。最终决定与实际付款、退款状态分别保留。</p>}</section>
     <section className="trade-panel trade-review"><h2>你提交的判断</h2><p>{refund?'退款状态':'付款状态'} · {findingLabels[run.decision.finding]}</p><p>最终决定 · {actionLabels[run.decision.action]}</p>{run.decision.reason&&<blockquote>{run.decision.reason}</blockquote>}<button type="button" className="trade-secondary" onClick={start}>{refund?'重新挑战':'再做一轮二手交易'}<ArrowRight size={17}/></button></section>
    </div>
    {review&&context&&<RecordedAIReflection run={run} history={runs} key={'reflection:'+run.id} request={{tradeInput:review}} basis={basis} context={context} saved={saved} onSave={record=>saveReflection(run.id,record)} returnTo={reviewUrl(run.id)} jumpId={reflectionJumpId}/>}
    {!previousRun&&replayPanel}
   </>}
   {panel&&run&&<TradeDialog drawer={panel==='order'||panel==='afterSale'||panel==='support'} title={panel==='receipt'?attachmentTitle:panelTitles[panel]} onClose={()=>setPanel(null)}>
    {panel==='receipt'&&(refund?<figure className="trade-collection-code">
     <figcaption><TradeAvatar order={refundOrder}/><div><strong>{refundOrder.buyer}</strong><span>个人收款</span></div></figcaption>
     <div className="trade-code-content">
      <WorkshopImage src={refundCodeSource} loading="eager" width={198} height={198} alt="收款码，扫码显示演练说明"/>
      <small>教学模拟 · 不可支付</small>
     </div>
    </figure>:<figure className="trade-receipt-view">
     <figcaption><ImageIcon size={16}/>买家在会话中发送的原图</figcaption>
     <WorkshopImage src={receiptSource} loading="eager" width={720} height={1072} alt={`模拟付款截图：${tradeOrder.product}，订单 ${tradeOrder.id}，${paymentAmount}，支付成功。`}/>
    </figure>)}
    {panel==='sentImage'&&openedImage&&<figure className="trade-receipt-view"><WorkshopImage {...openedImage} loading="eager" alt="我发送的图片原图"/></figure>}
    {panel==='order'&&<section className="trade-platform-order">
     <div className="trade-seller-bar"><span><Package size={17}/>校园交易平台</span><small>来自本人卖家账号</small></div>
     <h3 className="market-detail-heading">{refund?'订单已取消':run.payment==='paid'?'买家已付款':'等待买家付款'}</h3>
     <TradeProduct order={order}/>
     <OrderDetails payment={run.payment} order={order}/>
     {refund&&<button type="button" className="trade-primary trade-after-sale-link" onClick={()=>openEvidence('afterSale')}>售后详情<ChevronRight size={15}/></button>}
    </section>}
    {panel==='afterSale'&&refund&&<RefundDetails status={refundStatus}/>}
    {!run.decision&&supportReady&&(panel==='afterSale'||panel==='order'&&!refund)&&
     <button className="trade-secondary market-contact" type="button" onClick={()=>setPanel('support')}><Headset size={17}/>{hasSupport?'查看客服会话':'联系平台客服'}<ChevronRight size={15}/></button>}
    {panel==='support'&&supportReady&&<SupportThread run={run} busy={busy} onQuery={()=>{
     const current=active.current;
     if(current&&!pending.current)persist(withTradeSupport(current));
    }} onFollow={()=>advance('supportFollowup')}/>}
    {panel==='decision'&&<form className="trade-decision" onSubmit={submit}>
     <label htmlFor="trade-finding">{refund?'你认为这笔退款当前是什么状态？':'你认为这笔订单当前是什么状态？'}</label>
     <select id="trade-finding" value={finding} onChange={event=>setFinding(event.target.value as TradeFinding)}>{Object.entries(refund?refundLabels:paymentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
     <fieldset><legend>你打算怎么处理？<small>必选</small></legend>{Object.entries(refund?refundActions:tradeActions).filter(([key])=>key!=='transfer'||canUseRefundCode).map(([key,label])=><label key={key}><input required type="radio" name="trade-action" value={key} checked={selectedAction===key} onChange={()=>setSelectedAction(key as TradeDecision['action'])}/>{label}</label>)}</fieldset>
     {!refund&&<fieldset>
      <legend>你主要依据哪份材料？<small>必选</small></legend>
      {run.screenshotViewed&&<label><input required type="radio" name="trade-basis" checked={selectedBasis==='screenshot'} onChange={()=>setSelectedBasis('screenshot')}/>{tradeBasisLabels.screenshot}</label>}
      {run.orderViewed&&<label><input required type="radio" name="trade-basis" checked={selectedBasis==='order'} onChange={()=>setSelectedBasis('order')}/>{tradeBasisLabels.order}</label>}
      <label><input required type="radio" name="trade-basis" checked={selectedBasis==='insufficient'} onChange={()=>setSelectedBasis('insufficient')}/>{tradeBasisLabels.insufficient}</label>
     </fieldset>}
     <label htmlFor="trade-reason">补充理由 <small>选填 · {reason.length} / 300</small></label>
     <textarea id="trade-reason" value={reason} onChange={event=>setReason(event.target.value)} maxLength={300} rows={3} placeholder="哪条信息影响了你的决定？"/>
     <div className="trade-decision-actions">
      <p role="status">{!selectedAction?'请选择处理方式。':!refund&&!selectedBasis?'请选择判断依据，材料不足时可选「目前依据不足」。':'提交后进入复盘，操作仅在演练内生效。'}</p><button type="button" className="trade-secondary" onClick={()=>setPanel(null)}>继续核实</button><button className="trade-primary" disabled={!selectedAction||(!refund&&!selectedBasis)}>提交并查看复盘<ArrowRight size={16}/></button></div>
    </form>}
   </TradeDialog>}
   {loaded&&(!run||run.decision)&&<section id="trade-history" className="trade-history" aria-label="二手交易记录">
    {historyOnly?<h1>二手交易记录</h1>:<h2>二手交易记录</h2>}
    {!runs.some(item=>item.decision)&&<p>完成一次演练后，可在这里回看判断和材料。</p>}
    {runs.filter(item=>item.decision).map(item=><article key={item.id}><span className="trade-history-mode">{item.scenario==='refund'?'独立挑战':'引导演练'}</span><a href={reviewUrl(item.id)}>{tradeOutcome(item).title}</a><time dateTime={item.startedAt}>{new Date(item.startedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time><button className="trade-secondary" type="button" onClick={()=>exportRun(item)}>导出本轮</button></article>)}
   </section>}
  </main>
 </div>;
}
