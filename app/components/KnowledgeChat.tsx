"use client";
import Image from "next/image";
import {Fragment,useEffect,useRef,useState} from "react";
import {learningQuestionTopics as topics, learningQuestionDescriptions as descriptions} from "@/lib/learning-question-topics";
import {ArrowRight,ArrowUpRight,Square,Plus,BookOpen,MessageCircle} from "lucide-react";
import type {KnowledgeAnswer,KnowledgeTurn} from "@/lib/knowledge-answer";
import {flowHeaders,readFlow,type FlowStage} from "@/lib/flow-stream";
import {WorkshopThinking} from "./StreamingText";
import styles from "./KnowledgeChat.module.css";

type Exchange={id:number;question:string;answer:KnowledgeAnswer};
function AnswerWithSources({exchange}:{exchange:Exchange}){
 const {id,answer}=exchange;
 const list=useRef<HTMLDetailsElement>(null);
 const lastCitation=useRef<HTMLButtonElement|null>(null);
 const [selected,setSelected]=useState("");
 const sourceId=(key:string)=>"knowledge-source-"+id+"-"+key;
 const numbers=new Map(answer.sources.map((s,i)=>[s.id,i+1]));

 function reveal(key:string,button:HTMLButtonElement) {
  if(!list.current)return;
  lastCitation.current=button;
  list.current.open=true;
  setSelected(key);
  const item=document.getElementById(sourceId(key));
  item?.focus({preventScroll:true});
  item?.scrollIntoView({block:"nearest"});
 }
 function back() {
  const button=lastCitation.current;
  if(list.current)list.current.open=false;
  button?.focus({preventScroll:true});
  button?.scrollIntoView({block:"center"});
 }

 return <div className="learn-response">
  <span className="learn-answer-label">{answer.engine==="model"?"知识讲解":answer.engine==="retrieval"?"已收录知识要点":"资料边界"}</span>
  {answer.message&&<p>{answer.message}</p>}
  {answer.warning&&<p className="learn-status">{answer.warning}</p>}
  {answer.points.map((point,i)=><p key={i} className={styles.point}>
   {(point.sentences??[point]).map((sentence,j)=><Fragment key={j}>
    {sentence.text}{sentence.sourceIds.map(key=>{
     const n=numbers.get(key);
     if(!n)return null;
     const heading=answer.sources[n-1].heading;
     return <button type="button" key={key} className={styles.cite}
      title={heading} aria-label={"查看依据 "+n+"，"+heading} aria-controls={sourceId(key)}
      onClick={event=>reveal(key,event.currentTarget)}>[{n}]</button>;
    })}
   </Fragment>)}
  </p>)}
  {answer.sources.length>0&&<details className={"learn-sources "+styles.sources} ref={list}
   onToggle={event=>{if(!event.currentTarget.open)setSelected("");}}>
   <summary>查看本次依据 · {answer.sources.length}条</summary>
   <div className={styles.version}>知识库版本 {answer.version} · 下方为收录资料的释义，可打开原文核对。</div>
   {answer.sources.map((s,i)=><section key={s.id} id={sourceId(s.id)} tabIndex={-1}
    aria-label={"依据 "+(i+1)+"，"+s.heading} className={styles.source} data-selected={selected===s.id}>
    <header><strong>[{i+1}] {s.heading}</strong>
     {selected===s.id&&<button type="button" onClick={back}>回到引用处</button>}
    </header>
    <div className={styles.note}>{s.text}</div>
    <a href={s.source.url} target="_blank" rel="noreferrer">{s.source.title}<ArrowUpRight size={13} aria-hidden="true"/></a>
    <small>{s.source.publisher} · {s.source.date}</small>
    <small>原文位置 · {s.source.locator}</small>
    {s.source.scope&&<small>适用范围 · {s.source.scope}</small>}
   </section>)}
  </details>}
 </div>;
}

function revealExchange(id:number){
 const heading=document.querySelector<HTMLElement>("#exchange-"+id+" h2");
 heading?.focus({preventScroll:true});
 heading?.scrollIntoView({block:"start"});
}

export function KnowledgeChat({initialQuestion="",requestId=0}:{initialQuestion?:string;requestId?:number}){
 const [draft,setDraft]=useState(initialQuestion),[exchanges,setExchanges]=useState<Exchange[]>([]),[pending,setPending]=useState(""),[stage,setStage]=useState<FlowStage>("retrieving"),[error,setError]=useState("");
 const [topic,setTopic]=useState("骗局识别");
 const controller=useRef<AbortController|null>(null),epoch=useRef(0),input=useRef<HTMLTextAreaElement>(null),waiting=useRef<HTMLDivElement>(null);
 const [prefill,setPrefill]=useState(requestId);
 if(prefill!==requestId){setPrefill(requestId);setDraft(initialQuestion.slice(0,300));setError("");}
 useEffect(()=>{
  if(!requestId)return;
  input.current?.focus({preventScroll:true});
  input.current?.closest("form")?.scrollIntoView({block:"center"});
 },[requestId]);
 useEffect(()=>()=>{epoch.current++;controller.current?.abort();},[]);
 useEffect(()=>{
  if(pending)waiting.current?.scrollIntoView({block:"nearest"});
  else if(exchanges.length){
   const article=document.getElementById("exchange-"+exchanges[exchanges.length-1].id);
   if(article&&article.getBoundingClientRect().top<window.innerHeight)
    article.scrollIntoView({block:"start"});
  }
 },[pending,exchanges]);
 async function ask(question?:string){
  const q=(question??draft).trim();
  if(pending||!q)return;
  if(!question)setDraft("");
  setStage("retrieving");setPending(q);setError("");const token=++epoch.current,ctl=new AbortController();controller.current=ctl;
  const history:KnowledgeTurn[]=exchanges.slice(-3).flatMap(e=>[{role:"user" as const,content:e.question},{role:"assistant" as const,content:e.answer.points.map(p=>p.text).join("\n").slice(0,2400)||e.answer.message||"资料不足"}]);
  try{
   const r=await fetch("/api/knowledge",{method:"POST",headers:{"Content-Type":"application/json",...flowHeaders},body:JSON.stringify({question:q,history}),signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(26000)])});
   const data=await readFlow<KnowledgeAnswer&{error?:string}>(r,next=>{if(token===epoch.current)setStage(next);});
   if(!r.ok)throw Error(data.error||"答疑暂未完成");
   // Preserve the exact note revision that supported this answer, even if
   // the open browser tab and the server have different release versions.
   if(!Array.isArray(data.points)||!Array.isArray(data.sources)||data.sources.some(s=>!s.text||!s.source?.url?.startsWith("https://")))throw Error("缺少引用资料");
   if(token===epoch.current)setExchanges(v=>[...v.slice(-19),{id:token,question:q,answer:data}]);
  }
  catch(e){if(token===epoch.current){setDraft(previous=>previous||q);setError(e instanceof Error&&e.name==="TimeoutError"?"等待超时，请稍后重试。":"答疑暂未完成，请稍后重试。");requestAnimationFrame(()=>input.current?.focus());}}
  finally{if(token===epoch.current)setPending("");}
 }
 function resetConversation(){setExchanges([]);setError("");setDraft("");requestAnimationFrame(()=>input.current?.focus());}
 function stop(){epoch.current++;controller.current?.abort();setDraft(previous=>previous||pending);setPending("");setStage("retrieving");setError("已停止回答。");requestAnimationFrame(()=>input.current?.focus());}
 return <section className={"knowledge-v2 "+(exchanges.length||pending?"has-thread":"")} aria-label="反诈知识答疑">
 <aside className="knowledge-history"><h2>问答记录</h2><button disabled={Boolean(pending)} onClick={resetConversation}><Plus size={16}/>新的问题</button>
 {exchanges.length?<><small>本次提问</small>{exchanges.map(e=><button className="knowledge-history-item" key={e.id} onClick={()=>revealExchange(e.id)}>{e.question}</button>)}<button disabled={Boolean(pending)} onClick={()=>setExchanges([])}>清空本次记录</button></>:<div className="knowledge-history-empty"><MessageCircle size={30} strokeWidth={1.3}/><p>暂无提问记录</p><small>你的问题会显示在这里</small></div>}
 <div className="knowledge-history-tip"><strong>提问小提示</strong><p>描述对方的要求、已有材料和你的疑问。</p></div></aside>
 <div className="knowledge-main"><div hidden={!exchanges.length} className="knowledge-mobile-tools">
  <select aria-label="跳转到本次提问" value="" onChange={event=>revealExchange(Number(event.target.value))}>
   <option value="" disabled>本次提问（{exchanges.length}）</option>
   {exchanges.map((entry,i)=><option key={entry.id} value={entry.id}>{i+1}. {entry.question}</option>)}
  </select>
  <button disabled={Boolean(pending)} onClick={resetConversation}><Plus size={15}/>新的问题</button></div>
 {!exchanges.length&&!pending&&<header className="knowledge-welcome"><div><span>反诈知识问答</span><h1><span>把疑问说清，</span><span>把依据弄明白。</span></h1><p>说说遇到的情况，了解风险和核实办法。</p></div><Image unoptimized src="/design/question-desk.webp" alt="" width={174} height={116}/></header>}
 <div className="learn-thread" aria-live="polite">{exchanges.map(e=><article className="learn-exchange" id={"exchange-"+e.id} key={e.id}><header className="knowledge-question"><span>你的问题</span><h2 tabIndex={-1}>{e.question}</h2></header><AnswerWithSources exchange={e}/></article>)}{pending&&<div className="learn-pending" ref={waiting}><strong>{pending}</strong><WorkshopThinking stage={stage}/><button onClick={stop}><Square size={13}/>停止</button></div>}</div>
 {exchanges.length>0&&!pending&&<div className="learn-followups">{["再简单讲一下","举个大学生的例子","把核实步骤讲清楚"].map(q=><button key={q} onClick={()=>void ask(q)}>{q}</button>)}</div>}
 <form onSubmit={e=>{e.preventDefault();void ask();}}><div className="knowledge-composer"><label htmlFor="theory-question">{exchanges.length?"继续提问":"你的问题"}</label><textarea id="theory-question" ref={input}
  onKeyDown={event=>{
   if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)&&!event.nativeEvent.isComposing){
    event.preventDefault();event.currentTarget.form?.requestSubmit();
   }
  }} aria-keyshortcuts="Control+Enter Meta+Enter" aria-describedby="knowledge-compose-help" rows={3} maxLength={300} value={draft} disabled={Boolean(pending)} onChange={e=>setDraft(e.target.value)} placeholder={exchanges.length?"针对刚才的回答，继续提问…":"例如，入职前要求先交培训费，我该核实什么？"} required/><div className="knowledge-compose-actions"><small id="knowledge-compose-help">请勿填写姓名、账号或验证码。<span className="knowledge-key-hint">Ctrl / ⌘ + Enter 提交</span></small><span className="question-count">{draft.length} / 300</span><button disabled={Boolean(pending)||!draft.trim()} type="submit">提交问题<ArrowRight size={17}/></button></div></div>{error&&<p className="learn-status" role="alert">{error}</p>}</form>
 {!exchanges.length&&!pending&&<section className="knowledge-discover"><header><h2>从你关心的问题开始</h2><p>选择一个问题，继续了解</p></header><nav aria-label="问题主题">{Object.keys(topics).map(t=><button key={t} aria-pressed={topic===t} onClick={()=>setTopic(t)}>{t}</button>)}</nav><div>{topics[topic].map((q,i)=><button key={q} onClick={()=>void ask(q)}><span>{String(i+1).padStart(2,"0")}</span><div><strong>{q}</strong><small>{descriptions[topic][i]}</small></div><ArrowRight size={17}/></button>)}</div><p><BookOpen size={15}/>回答供反诈学习参考，涉及具体事项请结合原始材料核实。</p></section>}
 </div></section>;
}
