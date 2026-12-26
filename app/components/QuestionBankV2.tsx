"use client";
import Image from 'next/image';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,ArrowLeft,Search,BookOpen,RotateCcw} from 'lucide-react';
import {type LearningProgress} from '@/lib/learning';
import {practiceBank,practiceKinds,practiceCorrect,type PracticeQuestion,type PracticeResponse} from '@/lib/practice-bank';
import {knowledgeChunks} from '@/lib/knowledge';
import {subjects} from './LearningCatalog';
const topicPhotos=['jobs','rewards','trade-platform','service-call','identity','ticket-channel'].map(id=>'/lesson-photos/scene-'+id+'.webp');
const descriptions=['核实招聘来源、入职收费和资料要求。','看清返利诱导、追加投入与提现要求。','核对支付入口、平台订单与售后依据。','核实来电身份，保护验证码与屏幕信息。','面对熟悉的声音和面孔，独立确认身份与请求。','核实票源渠道、付款要求与票务记录。'];
// A new draft answer should not re-scan or concatenate all 960 prompts.
const labels=new WeakMap<PracticeQuestion,string>();
function searchable(question:PracticeQuestion){
 const cached=labels.get(question);
 if(cached!==undefined)return cached;
 const label=[question.topic,question.skill,question.material,question.question,question.explanation].join(' ').toLowerCase();
 labels.set(question,label);
 return label;
}
const emptyRecords:Record<string,PracticeResponse>={};
function markedForReview(q:PracticeQuestion,records:Record<string,PracticeResponse>){
 return q.kind==='材料分析'?Boolean(records[q.id]?.review):practiceCorrect(q,records[q.id])===false;
}
const draftKey='shiju.practice.drafts.v1';
const legacyRunKey='shiju.practice.run';
const practiceRunKey=(scope:string)=>legacyRunKey+':'+scope;
type PracticeDraft={answer:PracticeResponse['answer'];retakeOf?:string};

function loadDrafts():Record<string,PracticeDraft>{
 try{
  const stored=JSON.parse(localStorage.getItem(draftKey)||'{}');
  const drafts:Record<string,PracticeDraft>={};
  for(const question of practiceBank){
   const entry=stored?.[question.id];
   const answer=entry?.answer??entry;
   const retakeOf=typeof entry?.retakeOf==='string'?entry.retakeOf:undefined;
   if(question.kind==='材料分析'&&typeof answer==='string'){
    drafts[question.id]={answer:answer.slice(0,1000),retakeOf};
   }else if(question.kind!=='材料分析'&&Array.isArray(answer)&&answer.every(i=>Number.isInteger(i)&&i>=0&&i<question.options.length)){
    drafts[question.id]={answer:[...new Set<number>(answer)],retakeOf};
   }
  }
  return drafts;
 }catch{return {};}
}
function pick(items:PracticeQuestion[],records:Record<string,PracticeResponse>){return [...items].map(q=>({q,random:Math.random()})).sort((a,b)=>Number(a.q.id in records)-Number(b.q.id in records)||a.random-b.random).slice(0,10).map(v=>v.q);}
function resume(scope:string):{pool:PracticeQuestion[];index:number;playing:boolean}|null{try{const r=JSON.parse(sessionStorage.getItem(practiceRunKey(scope))??sessionStorage.getItem(legacyRunKey)??'null');if(r?.scope!==scope||!Array.isArray(r.ids)||r.ids.length>10||typeof r.playing!=='boolean'||!Number.isInteger(r.index)||r.index<0||r.index>r.ids.length)return null;const pool=r.ids.map((id:string)=>practiceBank.find(q=>q.id===id));if(pool.some((q:PracticeQuestion|undefined)=>!q)||new Set(r.ids).size!==r.ids.length)return null;return {pool,index:r.index,playing:r.playing};}catch{return null;}}
export function QuestionBank({progress,onProgress,onAsk,initialScope='',lessonUrl,onExitScope,startAtHome=false}:{startAtHome?:boolean;lessonUrl:(lesson:string)=>string;onExitScope?:()=>void;progress:LearningProgress;onProgress:(p:LearningProgress)=>boolean;onAsk:(q:string)=>void;initialScope?:string}){
 const records=progress.practice??emptyRecords;
 const needsReview=(q:PracticeQuestion)=>markedForReview(q,records);
 const directQuestion=useMemo(()=>initialScope?practiceBank.find(q=>q.id===initialScope):undefined,[initialScope]);
 const [restored]=useState(()=>{
  if(directQuestion||startAtHome)return null;
  const run=resume(initialScope);
  // A previous visit may have returned to the library and opened an unrelated topic.
  if(onExitScope&&initialScope&&initialScope!=='wrong'&&(!run?.playing||!run.pool.length||run.pool.some(q=>q.lesson!==initialScope)))return null;
  if(initialScope==='wrong'&&run?.pool.some(q=>!needsReview(q)))return null;
  return run;
 });
 const [kind,setKind]=useState('全部'),[query,setQuery]=useState(''),[playing,setPlaying]=useState(restored?.playing??Boolean(initialScope)),[pool,setPool]=useState(()=>directQuestion?[directQuestion]:restored?.pool??(initialScope?pick(practiceBank.filter(q=>initialScope==='wrong'?needsReview(q):initialScope==='all'||q.lesson===initialScope||q.topic===initialScope),records):[])),[index,setIndex]=useState(restored?.index??0),[drafts,setDrafts]=useState(loadDrafts),[message,setMessage]=useState('');
 const promptRef=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(directQuestion)return;try{sessionStorage.setItem(practiceRunKey(initialScope),JSON.stringify({scope:initialScope,ids:pool.map(q=>q.id),index,playing}));}catch{}},[pool,index,playing,initialScope,directQuestion]);
 const item=pool[index];
 const search=query.trim().toLowerCase();
 const hits=useMemo(()=>search?practiceBank.filter(q=>searchable(q).includes(search)):practiceBank,[search]);
 const matched=useMemo(()=>kind==='全部'?hits:hits.filter(q=>q.kind===kind),[hits,kind]);
 const wrong=useMemo(()=>matched.filter(q=>markedForReview(q,records)),[matched,records]);
 const visibleScope=initialScope&&initialScope!=='wrong'&&!directQuestion?initialScope:'';
 const reviewPool=playing?wrong.filter(q=>directQuestion?q.id===directQuestion.id:!visibleScope||q.lesson===visibleScope):wrong;
 const searchRef=useRef<HTMLInputElement>(null);
 function clearFilters(){
  setQuery('');setKind('全部');searchRef.current?.focus();
 }
 function focusReading(selector:string){
  requestAnimationFrame(()=>{
   const target=document.querySelector<HTMLElement>(selector);
   if(!target||!target.getClientRects().length)return;
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'start',behavior:'instant'});
  });
 }
 function backToBank(){
  if(onExitScope)onExitScope();else setPlaying(false);
  focusReading('.practice-heading');
 }
 function start(scope:string){
  const items=scope==='wrong'?reviewPool:matched.filter(q=>scope==='all'||q.topic===scope||q.lesson===scope);
  if(!items.length)return;
  setPool(pick(items,records));setPlaying(true);move(0);
 }
 function move(i:number){setIndex(i);setMessage('');focusReading('#practice-material-title, .pb-summary h1');}
 function persistDrafts(next:Record<string,PracticeDraft>,failureMessage='草稿暂未保存，请保持当前页面打开。'){
  setDrafts(next);
  try{
   localStorage.setItem(draftKey,JSON.stringify(next));
   setMessage('');
  }catch{setMessage(failureMessage);}
 }
 function draft(answer:PracticeDraft['answer']){
  persistDrafts({...drafts,[item.id]:{answer,retakeOf:current?.at}});
 }
 function save(response:PracticeResponse){
  return onProgress({...progress,practice:{...records,[item.id]:response}});
 }
 function submit(){
  const saved=save({
   answer:item.kind==='材料分析'?text.trim():[...selected].sort((a,b)=>a-b),
   review:current?.review??false,
   at:new Date().toISOString()
  });
  if(saved){
   const remainingDrafts={...drafts};
   delete remainingDrafts[item.id];
   persistDrafts(remainingDrafts,'');
  }
  focusReading('.pb-explanation h2');
 }
 function isRetaking(question:PracticeQuestion){
  const response=records[question.id];
  return Boolean(response&&drafts[question.id]?.retakeOf===response.at);
 }
 function hasSubmitted(question:PracticeQuestion){
  return Boolean(records[question.id])&&!isRetaking(question);
 }
 const current=item?records[item.id]:undefined;
 const retaking=Boolean(item&&isRetaking(item));
 const submitted=Boolean(item&&hasSubmitted(item));
 const itemDraft=item?drafts[item.id]:undefined;
 const draftAnswer=retaking||itemDraft?.retakeOf===undefined?itemDraft?.answer:undefined;
 const answer=submitted?current?.answer:draftAnswer;
 const selected=Array.isArray(answer)?answer:[],text=typeof answer==='string'?answer:'';
 const source=item?knowledgeChunks.find(s=>s.id===item.sourceId):undefined;
 const right=item?practiceCorrect(item,current):undefined;
 const submittedQuestions=pool.filter(hasSubmitted);
 const pendingIndex=pool.findIndex(q=>!hasSubmitted(q));
 if(playing)return <section className="pb-session"><button className="pb-back" onClick={backToBank}><ArrowLeft size={17}/>返回题库</button>{item?<div className="pb-workspace"><article className="pb-question" key={item.id}>
 <progress className="practice-meter" aria-label="当前题目位置" max={pool.length} value={index+1}/><div className="pb-meta"><span>{item.topic} / <b>{item.kind}</b></span><span>第 {index+1} 题，共 {pool.length} 题</span></div>
 <section className="pb-material" aria-labelledby="practice-material-title"><h2 id="practice-material-title" tabIndex={-1}>情境材料</h2><p>{item.material}</p><small>原创教学情境，非真实案件记录</small></section>
 <header className="pb-prompt"><div className="pb-prompt-label"><strong>{item.kind==='判断题'?'请判断':item.kind==='材料分析'?'请分析':'请作答'}</strong><span>{item.kind==='多选题'?'多选 · 请选择所有符合题意的选项':item.kind==='材料分析'?'用自己的话说明判断与依据':'请选择一项'}</span></div><h1 id="practice-question-title" ref={promptRef} tabIndex={-1}>{item.question}</h1><p className="pb-skill">本题练习：{item.skill}</p></header>
 {item.kind==='材料分析'?<div className="pb-writing"><label htmlFor="material-answer">你的分析与回应</label><p id="practice-writing-guide">请说明哪些信息尚未确认、如何核实，以及你会怎样回复对方或采取下一步行动。</p><textarea aria-describedby="practice-writing-guide" id="material-answer" maxLength={1000} rows={5} placeholder="写下你的判断、核实渠道和下一步行动…" value={text} disabled={submitted} onChange={e=>draft(e.target.value)}/><small>{text.length} / 1000</small></div>:<fieldset className="pb-options" aria-labelledby="practice-question-title" disabled={submitted}><legend className="sr-only">{item.kind==='多选题'?'请选择所有合理选项':'请选择一个答案'}</legend>{item.options.map((o,i)=><label key={i} className={(selected.includes(i)?'selected ':'')+(submitted&&item.correct.includes(i)?'correct ':'')+(submitted&&selected.includes(i)&&!item.correct.includes(i)?'incorrect':'')}><input type={item.kind==='多选题'?'checkbox':'radio'} name={item.id} checked={selected.includes(i)} onChange={()=>draft(item.kind==='多选题'?(selected.includes(i)?selected.filter(n=>n!==i):[...selected,i]):[i])}/><span>{String.fromCharCode(65+i)}</span><span>{o}</span></label>)}</fieldset>}
 {message&&<p role="status">{message}</p>}
 {submitted&&<section className="pb-explanation" aria-label="本题解析"><header><h2 tabIndex={-1}>{item.kind==='材料分析'?'参考分析与自查':right?'本题解析 · 回答正确':'本题解析 · 对照依据'}</h2><button onClick={()=>{draft(item.kind==='材料分析'?'':[]);promptRef.current?.focus();}}><RotateCcw size={15}/>重新作答</button></header>
 {item.kind!=='材料分析'&&<p className="pb-answer">你的答案：{(Array.isArray(current?.answer)?current.answer:[]).map(i=>String.fromCharCode(65+i)).join('、')}　参考答案：{item.correct.map(i=>String.fromCharCode(65+i)).join('、')}</p>}<p>{item.explanation}</p>
 {item.kind==='材料分析'?<><h3>对照三个要点</h3><ul>{item.reference.map((s,i)=><li key={i}>{s}</li>)}</ul><h3>示例回答</h3><p className="pb-sample">{item.sample}</p><p className="pb-note">合理表达可以不同。本页提供参考要点，不会自动判定文字回答的对错。</p><label className="pb-review"><input type="checkbox" checked={current!.review} onChange={e=>save({...current!,review:e.target.checked})}/>这道材料题还需要复习</label></>:<div className="pb-option-notes">{item.options.map((o,i)=><div key={i}><b>{String.fromCharCode(65+i)}</b><div><strong>{o}</strong><p>{item.optionNotes[i]}</p></div></div>)}</div>}
 <div className="pb-sources"><a href={lessonUrl(item.lesson)}>学习对应图文课程 →</a>{source&&<a href={source.source.url} target="_blank" rel="noreferrer">{source.source.publisher} · 资料依据 →</a>}<button onClick={()=>onAsk('请解释：'+item.material+' '+item.question)}>进一步了解</button></div>{source&&<small>{source.source.locator}。情境和题目为教学整理，资料支持相关原则。</small>}</section>}
 <footer className="pb-actions"><button className="pb-back" disabled={index===0} onClick={()=>move(index-1)}><ArrowLeft size={16}/>上一题</button>{submitted?<button className="pb-primary" onClick={()=>move(index+1)}>{index===pool.length-1?'查看练习小结':'下一题'}<ArrowRight size={16}/></button>:<button className="pb-primary" disabled={item.kind==='材料分析'?!text.trim():!selected.length} onClick={submit}>{item.kind==='材料分析'?'提交并查看参考分析':'确认答案'}<ArrowRight size={16}/></button>}</footer>
 {!submitted&&<p className="pb-submit-note">{retaking?'正在重新作答。提交前保留上一次的结果。':item.kind==='材料分析'?'提交后查看参考要点与示例回答，自查表达是否完整。':'提交后查看本题解析与资料依据。'}</p>}
 </article><aside className="pb-map"><h2>本轮答题卡</h2><p>已提交 {submittedQuestions.length} / {pool.length}</p><div>{pool.map((q,i)=><button key={q.id} aria-label={`第${i+1}题${isRetaking(q)?'，正在重做':hasSubmitted(q)?'，已提交':'，未提交'}`} aria-current={index===i?'step':undefined} className={hasSubmitted(q)?'answered':''} onClick={()=>move(i)}>{String(i+1).padStart(2,'0')}</button>)}</div><p className="pb-map-help">点击题号可以回看。<br/>提交后展示本题解析。</p><small>材料题通过参考要点自查，可加入待复习。</small></aside></div>:<div className="pb-summary"><BookOpen size={32}/><h1 tabIndex={-1}>{pool.length?'本轮练习小结':'当前范围没有匹配题目'}</h1>{pool.length>0&&<><p>已提交 {submittedQuestions.length} / {pool.length} 题</p><p>客观题答对 {submittedQuestions.filter(q=>practiceCorrect(q,records[q.id])===true).length} 题 · 材料题已作答 {submittedQuestions.filter(q=>q.kind==='材料分析').length} 题</p><button className="pb-outline" onClick={()=>move(0)}>回看本轮答案</button>{pendingIndex>=0&&<button className="pb-outline" onClick={()=>move(pendingIndex)}>继续未答题目</button>}</>}<button className="pb-primary" onClick={backToBank}>返回题库</button>{reviewPool.length>0&&<button className="pb-outline" onClick={()=>start('wrong')}>错题与待复习 {reviewPool.length}</button>}</div>}</section>;
 return <section className={"pb-home"+(subjects.every(s=>matched.some(q=>q.topic===s))?" pb-home-complete":"")}><header className="pb-heading"><div><h1 className="practice-heading" tabIndex={-1}>题库练习</h1></div><span><b>{practiceBank.length}</b> 道题 <span className="pb-topic-total">· 6 个专题</span><small>已答 {Object.keys(records).length} 题</small></span></header>
 <div className="pb-start"><div><h2>综合练习</h2><p>{matched.length?'本轮 '+Math.min(matched.length,10)+' 题，优先抽取未答题目':'当前筛选条件下没有题目'}</p></div><button className="pb-primary" disabled={!matched.length} onClick={()=>start('all')}>开始练习<ArrowRight size={18}/></button><button className="pb-outline" disabled={!wrong.length} onClick={()=>start('wrong')}>错题与待复习 {wrong.length}</button><label className="pb-search"><Search size={18}/><input type="search" ref={searchRef} aria-label="搜索题目或知识点" placeholder="搜索题目、知识点" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
 <div className="pb-filters" aria-label="题型筛选"><strong>题型</strong>{['全部',...practiceKinds].map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k}<small>{k==='全部'?hits.length:hits.filter(q=>q.kind===k).length}</small></button>)}</div>
 <div className="pb-topic-heading"><h2>专题练习</h2><p>选择你想练习的内容</p>{(query.trim()||kind!=='全部')&&<span role="status">匹配 {matched.length} 题 {matched.length>0&&<button className="practice-reset" onClick={clearFilters}>清除筛选</button>}</span>}</div><div className="pb-topics">{subjects.map((s,i)=>{const qs=matched.filter(q=>q.topic===s);return qs.length?<button key={s} onClick={()=>start(s)}><Image unoptimized className="pb-topic-photo" src={topicPhotos[i]} alt="" width={144} height={108} loading="lazy" decoding="async"/><div><h3>{s}</h3><p>{descriptions[i]}</p></div><span><span>{qs.length} 题<ArrowRight size={16}/></span><small>已答 {qs.filter(q=>q.id in records).length} 题</small></span></button>:null;})}</div>{!matched.length&&<div className="pb-empty"><Search size={25}/><h3>没有找到匹配题目</h3><p>试试更短的关键词，或切换题型。</p><button onClick={clearFilters}>清除筛选</button></div>}
 <footer className="pb-home-foot"><BookOpen size={17}/><p>四种题型，练习识别、核实与表达。每题均有解析或参考分析。配图为教学示意。</p></footer></section>;
}
