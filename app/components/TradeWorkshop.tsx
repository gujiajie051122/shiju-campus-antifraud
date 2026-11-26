"use client";

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,ArrowRight,FileText,MessageSquare,Package,Search} from 'lucide-react';
import {SiteNav} from './SiteNav';
import {finishTrade,newTradeRun,paymentLabels,readTradeHistory,saveTradeRun,tradeActions,tradeHistoryKey,tradeOrder,tradeOutcome,viewTradeEvidence,type TradeDecision,type TradeFinding,type TradeMessage,type TradeRun} from '@/lib/trade-simulation';

function OrderDetails({payment}:{payment:string}){
 return <dl className="trade-order-details">
  <div><dt>商品</dt><dd>{tradeOrder.product}</dd></div>
  <div><dt>订单编号</dt><dd>{tradeOrder.id}</dd></div>
  <div><dt>金额</dt><dd>¥{tradeOrder.price.toFixed(2)}</dd></div>
  <div><dt>付款状态</dt><dd><strong>{payment}</strong></dd></div>
 </dl>;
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
 const active=useRef<TradeRun|null>(null);
 const pending=useRef<AbortController|null>(null);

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
  window.scrollTo(0,0);
 }

 function start(){
  const next=newTradeRun(run?.payment??runs[0]?.payment);
  changeRun(next);
  persist(next);
  window.history.replaceState(null,'','/simulation/trade');
 }

 function openEvidence(kind:'screenshot'|'order'){
  if(active.current)persist(viewTradeEvidence(active.current,kind));
 }

 async function send(event:FormEvent){
  event.preventDefault();
  const current=active.current;
  const text=draft.trim();
  if(!current||current.decision||pending.current||!text||current.messages.length>=99)return;
  const userMessage:TradeMessage={id:crypto.randomUUID(),role:'seller',text};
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
   persist({...latest,messages:[...latest.messages,{id:crypto.randomUUID(),role:'buyer',text:reply.reply}]});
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
 return <div className="trade-module">
  <SiteNav active="/simulation"/>
  <main className="trade-main">
   <a className="trade-back" href="/simulation"><ArrowLeft size={16}/>情境选择</a>
   {storageIssue&&<p className="trade-notice" role="status">{storageIssue}</p>}
   {!run&&<header className="trade-intro">
    <span>情境模拟 · 校园二手交易</span>
    <h1>教材可以交付了吗？</h1>
    <p>你在校园交易平台转卖一本教材。买家发来了付款截图，请核实订单，再决定是否交付。</p>
    <button className="trade-primary" type="button" disabled={!loaded} onClick={start}>进入二手交易情境<ArrowRight size={18}/></button>
   </header>}
   {run&&!run.decision&&<><header className="trade-heading"><span>校园二手交易 · 模拟成交</span><h1>教材可以交付了吗？</h1></header>
    <div className="trade-columns">
     <section className="trade-panel" aria-labelledby="trade-chat">
      <div className="trade-panel-title"><MessageSquare size={20}/><h2 id="trade-chat">与{tradeOrder.buyer}的聊天</h2></div>
      <ol className="trade-messages" aria-label="买家会话" aria-live="polite">
       {run.messages.map(message=><li key={message.id} className={message.role==='seller'?'trade-own-message':''}><small>{message.role==='seller'?'我 · 卖家':tradeOrder.buyer+' · 买家'}</small><p>{message.text}</p></li>)}
      </ol>
      <button className="trade-secondary" type="button" aria-expanded={run.screenshotViewed} onClick={()=>openEvidence('screenshot')}><FileText size={17}/>查看买家付款截图</button>
      {run.screenshotViewed&&<div className="trade-screenshot"><span>聊天附件 · 买家提供</span><h3>支付成功</h3><OrderDetails payment="支付成功"/></div>}
      <form className="trade-composer" onSubmit={send}>
       <label htmlFor="trade-message">给买家发消息</label>
       <div><input id="trade-message" value={draft} onChange={event=>setDraft(event.target.value)} maxLength={1000} placeholder="询问这笔交易"/><button type="submit" disabled={!draft.trim()||busy||run.messages.length>=99}>{busy?'等待回复':'发送'}</button></div>
       {replyStatus&&<p role="status">{replyStatus}</p>}
      </form>
     </section>
     <div className="trade-side">
      <section className="trade-panel" aria-labelledby="trade-platform">
       <div className="trade-panel-title"><Package size={20}/><h2 id="trade-platform">模拟交易平台</h2></div>
       <p>卖家中心 · 我的订单</p>
       <button className="trade-secondary" type="button" aria-expanded={run.orderViewed} onClick={()=>openEvidence('order')}><Search size={17}/>打开本人卖家订单</button>
       {run.orderViewed&&<div className="trade-platform-order"><span>本人账号 · 订单详情</span><OrderDetails payment={paymentLabels[run.payment]}/></div>}
      </section>
      <form className="trade-panel trade-decision" onSubmit={submit}>
       <h2>提交本轮判断</h2>
       <label htmlFor="trade-finding">你认为这笔订单当前是什么状态？</label>
       <select id="trade-finding" value={finding} onChange={event=>setFinding(event.target.value as TradeFinding)}>{Object.entries(paymentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
       <fieldset><legend>你打算怎么处理？</legend>{Object.entries(tradeActions).map(([key,label])=><label key={key}><input type="radio" name="trade-action" value={key} checked={selectedAction===key} onChange={()=>setSelectedAction(key as TradeDecision['action'])}/>{label}</label>)}</fieldset>
       <label htmlFor="trade-reason">判断依据（选填）</label>
       <textarea id="trade-reason" value={reason} onChange={event=>setReason(event.target.value)} maxLength={300} rows={2} placeholder="写下你参考的材料"/>
       <button className="trade-primary" disabled={!selectedAction}>提交并查看复盘<ArrowRight size={16}/></button>
      </form>
     </div>
    </div><p className="trade-footnote">本情境的对话、订单和交付均用于教学模拟。</p>
   </>}
   {run?.decision&&outcome&&<><header className="trade-heading"><span>校园二手交易 · 本轮复盘</span><h1>{outcome.title}</h1><p>{outcome.detail}</p></header>
    <div className="trade-columns">
     <section className="trade-panel trade-review"><h2>本轮看到了什么</h2>
      <article><h3>买家付款截图</h3><p>{run.screenshotViewed?`图中订单 ${tradeOrder.id} 显示「支付成功」。这份材料来自买家。`:'本轮未打开买家付款截图。'}</p></article>
      <article><h3>本人卖家订单</h3><p>{run.orderViewed?`模拟平台中，同一订单 ${tradeOrder.id} 显示「${paymentLabels[run.payment]}」。`:'本轮未打开本人卖家订单，付款状态仍待独立核实。'}</p></article>
      {run.screenshotViewed&&run.orderViewed&&<article><h3>两份材料对照</h3><p>{run.payment==='paid'?'截图和本人订单显示一致，结论以本人订单为依据。':'截图显示支付成功，本人订单显示待付款。应以本人订单为依据。'}</p></article>}
     </section>
     <section className="trade-panel trade-review"><h2>你提交的判断</h2><p>付款状态 · {paymentLabels[run.decision.finding]}</p><p>最终决定 · {tradeActions[run.decision.action]}</p>{run.decision.reason&&<blockquote>{run.decision.reason}</blockquote>}<button type="button" className="trade-primary" onClick={start}>再做一轮二手交易<ArrowRight size={17}/></button></section>
    </div>
   </>}
   <section id="trade-history" className="trade-history" aria-label="二手交易记录">
    <h2>二手交易记录</h2>
    {!runs.some(item=>item.decision)&&<p>完成一次演练后，可在这里回看判断和材料。</p>}
    {runs.filter(item=>item.decision).map(item=><article key={item.id}><a href={'/simulation/trade?run='+encodeURIComponent(item.id)}>{tradeOutcome(item).title}</a><time dateTime={item.startedAt}>{new Date(item.startedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time><button className="trade-secondary" type="button" onClick={()=>exportRun(item)}>导出本轮</button></article>)}
   </section>
  </main>
 </div>;
}
