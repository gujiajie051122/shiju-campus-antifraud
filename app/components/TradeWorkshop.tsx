"use client";

import {Fragment,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight,ChevronRight,ImageIcon,MessageSquare,Package,Send,ShieldCheck,Store,X} from 'lucide-react';
import {SiteNav} from './SiteNav';
import {finishTrade,newTradeRun,paymentLabels,readTradeHistory,saveTradeRun,tradeActions,tradeHistoryKey,tradeOrder,tradeOutcome,viewTradeEvidence,type TradeDecision,type TradeFinding,type TradeMessage,type TradeRun} from '@/lib/trade-simulation';

const receiptSource='/documents/trade-buyer-payment.webp';
const amount=`¥${tradeOrder.price.toFixed(2)}`;
const panelTitles={receipt:'付款截图',order:'订单详情',decision:'作出决定'};
type TradePanel=keyof typeof panelTitles;
type TradeView='messages'|'orders'|'order';

function chatTime(at:string){
 const value=new Date(at);
 return Number.isFinite(value.getTime())?value.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'';
}

function TradeProduct({compact=false}:{compact?:boolean}){
 return <div className={`trade-product${compact?' trade-product-compact':''}`}>
  <div className="trade-product-photo" role="img" aria-label="叠放的二手教材"/>
  <div><strong>{tradeOrder.product}</strong><span>订单 {tradeOrder.id}</span></div>
  <b>{amount}</b>
 </div>;
}

function OrderDetails({payment}:{payment:'paid'|'unpaid'}){
 return <dl className="trade-order-details">
  <div><dt>订单编号</dt><dd>{tradeOrder.id}</dd></div>
  <div><dt>买家</dt><dd>{tradeOrder.buyer}</dd></div>
  <div><dt>订单金额</dt><dd>{amount}</dd></div>
  <div><dt>交付方式</dt><dd>校内自提</dd></div>
  <div><dt>付款状态</dt><dd><strong className={`trade-order-state is-${payment}`}>{paymentLabels[payment]}</strong></dd></div>
 </dl>;
}

function TradeDialog({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  const node=dialog.current;
  node?.showModal();
  return ()=>node?.close();
 },[]);
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[title]);
 return <dialog ref={dialog} className="trade-dialog" aria-labelledby="trade-dialog-title"
  onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
  <header><h2 id="trade-dialog-title" ref={heading} tabIndex={-1}>{title}</h2><button type="button" aria-label="关闭窗口" onClick={onClose}><X size={20}/></button></header>
  <div className="trade-dialog-body">{children}</div>
 </dialog>;
}

export function TradeWorkshop(){
 const [runs,setRuns]=useState<TradeRun[]>([]);
 const [run,setRun]=useState<TradeRun|null>(null);
 const [loaded,setLoaded]=useState(false);
 const [storageIssue,setStorageIssue]=useState('');
 const [selectedAction,setSelectedAction]=useState<TradeDecision['action']|''>('');
 const [finding,setFinding]=useState<TradeFinding>('unknown');
 const [reason,setReason]=useState('');
 const [draft,setDraft]=useState('');
 const [replyStatus,setReplyStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [panel,setPanel]=useState<TradePanel|null>(null);
 const [view,setView]=useState<TradeView>('messages');
 const active=useRef<TradeRun|null>(null);
 const pending=useRef<AbortController|null>(null);
 const conversation=useRef<HTMLOListElement>(null);

 useEffect(()=>{
  try{
   const history=readTradeHistory(localStorage.getItem(tradeHistoryKey));
   const id=new URLSearchParams(location.search).get('run');
   const current=history.find(item=>item.id===id)??(!id?history.find(item=>!item.decision):undefined);
   setRuns(history);
   if(current){active.current=current;setRun(current);}
   else if(id)setStorageIssue('当前浏览器中找不到这轮演练记录。');
  }catch{setStorageIssue('浏览器里的演练记录暂时无法读取。');}
  setLoaded(true);
  return ()=>pending.current?.abort();
 },[]);

 useEffect(()=>{
  const thread=conversation.current;
  if(thread)thread.scrollTop=thread.scrollHeight;
 },[run?.messages.length,busy,view]);

 function persist(next:TradeRun){
  let current=next;
  try{
   const history=saveTradeRun(localStorage,next);
   setRuns(history);
   current=history.find(item=>item.id===next.id)??next;
  }
  catch{setStorageIssue('浏览器未能保存这轮记录。你仍可完成当前演练。');}
  active.current=current;
  setRun(current);
 }

 function changeRun(next:TradeRun|null){
  pending.current?.abort();
  pending.current=null;
  active.current=next;
  setRun(next);
  setSelectedAction('');
  setFinding('unknown');
  setReason('');
  setDraft('');
  setReplyStatus('');
  setBusy(false);
  setPanel(null);
  setView('messages');
  window.scrollTo(0,0);
 }

 function start(){
  const next=newTradeRun(run?.payment??runs[0]?.payment);
  changeRun(next);
  persist(next);
  window.history.replaceState(null,'','/simulation/trade');
 }

 function openEvidence(kind:'screenshot'|'order'){
  if(!active.current)return;
  if(!active.current.decision){
   persist(viewTradeEvidence(active.current,kind));
   if(kind==='order'){setView('order');return;}
  }
  setPanel(kind==='screenshot'?'receipt':'order');
 }

 async function send(event:FormEvent){
  event.preventDefault();
  const current=active.current;
  const text=draft.trim();
  if(!current||current.decision||pending.current||!text||current.messages.length>=99)return;
  const userMessage:TradeMessage={id:crypto.randomUUID(),role:'seller',text,at:new Date().toISOString()};
  persist({...current,messages:[...current.messages,userMessage]});
  setDraft('');
  setReplyStatus('');
  setBusy(true);
  const controller=new AbortController();
  pending.current=controller;
  try{
   const response=await fetch('/api/dialogue',{
    method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(22000)]),
    body:JSON.stringify({tradeWorkshop:true,text,screenshotViewed:current.screenshotViewed,history:current.messages.slice(-8).map(({role,text})=>({role,text}))}),
   });
   const data:unknown=await response.json();
   const reply=data as {reply?:unknown;engine?:unknown;warning?:unknown}|null;
   if(!response.ok||typeof reply?.reply!=='string'||!reply.reply.trim()||reply.reply.length>180)throw Error('无效回复');
   const latest=active.current;
   if(controller.signal.aborted||latest?.id!==current.id||latest.decision)return;
   persist({...latest,messages:[...latest.messages,{id:crypto.randomUUID(),role:'buyer',text:reply.reply,at:new Date().toISOString()}]});
   setReplyStatus(reply.engine==='model'?'买家回复由模型生成。':typeof reply.warning==='string'?reply.warning:'当前显示规则回复。');
  }catch{
   if(!controller.signal.aborted)setReplyStatus('买家暂时无法回复，仍可查阅材料并提交判断。');
  }finally{
   if(pending.current===controller){pending.current=null;setBusy(false);}
  }
 }

 function submit(event:FormEvent){
  event.preventDefault();
  if(!active.current||!selectedAction)return;
  pending.current?.abort();
  pending.current=null;
  setBusy(false);
  persist(finishTrade(active.current,{action:selectedAction,finding,reason}));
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

 const outcome=run?tradeOutcome(run):null;
 const lastMessage=run?.messages.at(-1);
 return <div className="trade-module">
  <SiteNav active="/simulation"/>
  <main className="trade-main">
   <div className="trade-topline"><a className="trade-back" href="/simulation"><ArrowLeft size={16}/>情境选择</a><span className="trade-simulation-label">教学模拟</span></div>
   {storageIssue&&<p className="trade-notice" role="status">{storageIssue}</p>}
   {!run&&<header className="trade-intro">
    <span>校园二手交易</span>
    <h1>教材可以交付了吗？</h1>
    <p>你在校园交易平台转卖一本教材。买家发来了付款截图，请核实订单，再决定是否交付。</p>
    <button className="trade-primary" type="button" disabled={!loaded} onClick={start}>进入二手交易情境<ArrowRight size={18}/></button>
   </header>}
   {run&&!run.decision&&<>
    <section className="trade-market" aria-label="校园二手交易工作台">
     <header className="trade-market-header">
      <h1>校园二手交易</h1>
      <div className="trade-market-tabs" role="group" aria-label="交易导航">
       <button type="button" aria-pressed={view==='messages'} onClick={()=>setView('messages')}><MessageSquare size={17}/>消息</button>
       <button type="button" aria-pressed={view!=='messages'} onClick={()=>setView('orders')}><Store size={17}/>我卖出的</button>
      </div>
      <button className="trade-secondary trade-finish" type="button" aria-haspopup="dialog" onClick={()=>setPanel('decision')}>作出决定<ChevronRight size={15}/></button>
     </header>
     {view==='messages'?<div className="trade-market-content">
      <aside className="trade-inbox" aria-label="交易消息列表">
       <h2>消息</h2>
       <div className="trade-inbox-current">
        <span className="trade-avatar" aria-hidden="true">周</span>
        <div><strong>{tradeOrder.buyer}</strong><p>{lastMessage?.role==='seller'?'我：':''}{lastMessage?.text}</p></div>
        {lastMessage?.at&&<time dateTime={lastMessage.at}>{chatTime(lastMessage.at)}</time>}
       </div>
      </aside>
      <section className="trade-chat" aria-labelledby="trade-chat-title">
       <header className="trade-chat-header"><span className="trade-avatar" aria-hidden="true">周</span><div><h2 id="trade-chat-title">{tradeOrder.buyer}</h2><p>买家</p></div></header>
       <div className="trade-chat-product"><TradeProduct compact/></div>
      <ol className="trade-messages" aria-label="买家会话" aria-live="polite" ref={conversation}>
       {run.messages.map((message,index)=>{
        const at=message.at??(index===0?run.startedAt:undefined);
        return <Fragment key={message.id}>
         <li className={message.role==='seller'?'trade-own-message':'trade-buyer-message'}>
          <div className="trade-message-meta"><span>{message.role==='seller'?'我':tradeOrder.buyer}</span>{at&&<time dateTime={at}>{chatTime(at)}</time>}</div>
          <p>{message.text}</p>
         </li>
         {index===0&&<li className="trade-attachment-item"><button className="trade-attachment" type="button" onClick={()=>openEvidence('screenshot')} aria-label="查看买家付款截图">
          <img src={receiptSource} alt="" width={52} height={62}/>
          <span><strong>付款截图</strong><small>图片附件 · {run.screenshotViewed?'已查看':'查看原图'}</small></span><ImageIcon size={18} aria-hidden="true"/>
         </button></li>}
        </Fragment>;
       })}
       {busy&&<li className="trade-typing" role="status">正在等待买家回复…</li>}
      </ol>
      <form className="trade-composer" onSubmit={send}>
       <div><input id="trade-message" aria-label="给买家发消息" value={draft} onChange={event=>setDraft(event.target.value)} maxLength={1000} placeholder="给买家发消息"/><button type="submit" disabled={!draft.trim()||busy||run.messages.length>=99}><Send size={16}/><span>发送</span></button></div>
       {replyStatus&&<p role="status">{replyStatus}</p>}
      </form>
      </section>
     </div>:<section className="trade-orders" aria-label="本人卖家订单">
      {view==='orders'?<>
       <header className="trade-orders-header"><h2>我卖出的</h2><span>1 笔交易</span></header>
       <article className="trade-order-row">
        <div className="trade-row-top"><span>买家 {tradeOrder.buyer}</span><span>交易中</span></div>
        <TradeProduct/>
        <footer><span>校内自提</span><button className="trade-secondary" type="button" onClick={()=>openEvidence('order')}>查看订单<ChevronRight size={15}/></button></footer>
       </article>
      </>:<>
       <button type="button" className="trade-inline trade-seller-back" onClick={()=>setView('orders')}><ArrowLeft size={15}/>我卖出的</button>
       <header className="trade-detail-header"><span>订单 {tradeOrder.id}</span><h2>{run.payment==='paid'?'买家已付款':'等待买家付款'}</h2></header>
       <div className="trade-platform-order"><TradeProduct/><OrderDetails payment={run.payment}/></div>
      </>}
     </section>}
    </section>
   </>}
   {run?.decision&&outcome&&<><header className="trade-review-heading"><span><ShieldCheck size={18}/>校园二手交易 · 本轮复盘</span><h1>{outcome.title}</h1><p>{outcome.detail}</p></header>
    <div className="trade-columns">
     <section className="trade-panel trade-review"><h2>本轮看到了什么</h2>
      <article><h3>买家付款截图</h3><p>{run.screenshotViewed?`图中订单 ${tradeOrder.id} 显示「支付成功」。这份材料来自买家。`:'本轮未打开买家付款截图。'}</p>{run.screenshotViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('screenshot')}>回看付款截图</button>}</article>
      <article><h3>本人卖家订单</h3><p>{run.orderViewed?`模拟平台中，同一订单 ${tradeOrder.id} 显示「${paymentLabels[run.payment]}」。`:'本轮未打开本人卖家订单，付款状态仍待独立核实。'}</p>{run.orderViewed&&<button type="button" className="trade-inline" onClick={()=>openEvidence('order')}>回看订单详情</button>}</article>
      {run.screenshotViewed&&run.orderViewed&&<article><h3>两份材料对照</h3><p>{run.payment==='paid'?'截图和本人订单显示一致，结论以本人订单为依据。':'截图显示支付成功，本人订单显示待付款。应以本人订单为依据。'}</p></article>}
     </section>
     <section className="trade-panel trade-review"><h2>你提交的判断</h2><p>付款状态 · {paymentLabels[run.decision.finding]}</p><p>最终决定 · {tradeActions[run.decision.action]}</p>{run.decision.reason&&<blockquote>{run.decision.reason}</blockquote>}<button type="button" className="trade-primary" onClick={start}>再做一轮二手交易<ArrowRight size={17}/></button></section>
    </div>
   </>}
   {panel&&run&&<TradeDialog title={panelTitles[panel]} onClose={()=>setPanel(null)}>
    {panel==='receipt'&&<figure className="trade-receipt-view">
     <figcaption><ImageIcon size={16}/>买家在会话中发送的原图</figcaption>
     <img src={receiptSource} width={720} height={1072} alt={`模拟付款截图：${tradeOrder.product}，订单 ${tradeOrder.id}，${amount}，支付成功。`}/>
    </figure>}
    {panel==='order'&&<section className="trade-platform-order">
     <div className="trade-seller-bar"><span><Package size={17}/>校园交易平台</span><small>来自本人卖家账号</small></div>
     <TradeProduct/>
     <OrderDetails payment={run.payment}/>
    </section>}
    {panel==='decision'&&<form className="trade-decision" onSubmit={submit}>
     <label htmlFor="trade-finding">你认为这笔订单当前是什么状态？</label>
     <select id="trade-finding" value={finding} onChange={event=>setFinding(event.target.value as TradeFinding)}>{Object.entries(paymentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
     <fieldset><legend>你打算怎么处理？</legend>{Object.entries(tradeActions).map(([key,label])=><label key={key}><input type="radio" name="trade-action" value={key} checked={selectedAction===key} onChange={()=>setSelectedAction(key as TradeDecision['action'])}/>{label}</label>)}</fieldset>
     <label htmlFor="trade-reason">判断依据（选填）</label>
     <textarea id="trade-reason" value={reason} onChange={event=>setReason(event.target.value)} maxLength={300} rows={3} placeholder="写下你参考的材料"/>
     <div className="trade-decision-actions"><button type="button" className="trade-secondary" onClick={()=>setPanel(null)}>继续核实</button><button className="trade-primary" disabled={!selectedAction}>提交并查看复盘<ArrowRight size={16}/></button></div>
    </form>}
   </TradeDialog>}
   <section id="trade-history" className="trade-history" aria-label="二手交易记录">
    <h2>二手交易记录</h2>
    {!runs.some(item=>item.decision)&&<p>完成一次演练后，可在这里回看判断和材料。</p>}
    {runs.filter(item=>item.decision).map(item=><article key={item.id}><a href={'/simulation/trade?run='+encodeURIComponent(item.id)}>{tradeOutcome(item).title}</a><time dateTime={item.startedAt}>{new Date(item.startedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time><button className="trade-secondary" type="button" onClick={()=>exportRun(item)}>导出本轮</button></article>)}
   </section>
  </main>
 </div>;
}
