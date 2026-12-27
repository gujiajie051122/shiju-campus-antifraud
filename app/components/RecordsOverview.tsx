"use client";
import {useMemo,useRef,useState,useSyncExternalStore,type ChangeEvent,type KeyboardEvent} from "react";
import {ArrowRight,ArrowUpRight,BookOpen,Download,Upload,Sparkles,Trash2,History,ChevronLeft,ChevronRight,Check} from "lucide-react";
import {clearDemoRecords,isDemoId,loadDemoRecords,sampleRecords,sampleSnapshot} from "@/lib/demo-records";
import {allRecordsPayload,importRecordsPayload,MAX_IMPORT_BYTES} from "@/lib/record-transfer";
import styles from "./RecordTools.module.css";
import {ReviewDisclosure} from "./ReviewDisclosure";
import {lessons,quizItems,learningKey,readLearning} from "@/lib/learning";
import {practiceBank,practiceCorrect} from "@/lib/practice-bank";
import {scenarioRecords} from "@/lib/scenario-records";
import {courseSuggestion,questionSuggestion,runSuggestion} from "./records-view";
import {readTradeHistory,tradeHistoryKey,type TradeRun} from "@/lib/trade-simulation";
import type {Session} from "@/lib/scenario";
import {SkillProgress} from './SkillProgress';
import {VerificationTrend} from './VerificationTrend';
import {useJobRecords} from "./JobHistory";

const subscribeHydration=()=>()=>{};
const subscribeLearning=(fn:()=>void)=>{window.addEventListener("storage",fn);return()=>window.removeEventListener("storage",fn);};
const learningSnapshot=()=>{try{return localStorage.getItem(learningKey)||"";}catch{return "error";}};
const PAGE_SIZE=6;
type Tab="runs"|"courses"|"questions";
function date(at?:string){if(!at||!Number.isFinite(Date.parse(at)))return "日期未记录";return new Date(at).toLocaleString("zh-CN",{month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"});}
function download(value:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const tradeSnapshot=()=>{try{return localStorage.getItem(tradeHistoryKey)||"";}catch{return "error";}};
function RecordEmpty({title,text,href,action,onDemo}:{title:string;text:string;href:string;action:string;onDemo?:()=>void}){return <div className="records-empty"><History size={28}/><h2>{title}</h2><p>{text}</p><div className="records-empty-actions"><a href={href}>{action}<ArrowRight size={17}/></a>{onDemo&&<button type="button" className="records-demo-btn" onClick={onDemo}><Sparkles size={15}/>载入演示样本</button>}</div></div>;}
function Pagination({page,total,onChange,noun}:{page:number;total:number;onChange:(n:number)=>void;noun:string}){const pages=Math.ceil(total/PAGE_SIZE);return <div className="records-pagination"><p>显示 {(page-1)*PAGE_SIZE+1}–{Math.min(page*PAGE_SIZE,total)} 条，共 {total} {noun}</p>{pages>1&&<nav aria-label="记录分页"><button aria-label="上一页" disabled={page===1} onClick={()=>onChange(page-1)}><ChevronLeft size={17}/></button>{Array.from({length:pages},(_,i)=>i+1).filter(n=>pages<=7||n===1||n===pages||Math.abs(n-page)<=1).map((n,i,ns)=><span key={n}>{i>0&&n-ns[i-1]>1&&<span className="records-ellipsis">…</span>}<button aria-label={`第 ${n} 页`} aria-current={n===page?"page":undefined} onClick={()=>onChange(n)}>{n}</button></span>)}<button aria-label="下一页" disabled={page===pages} onClick={()=>onChange(page+1)}><ChevronRight size={17}/></button></nav>}</div>;}

export function RecordsOverview({session,previous,onOpen,onExport,onDelete}:{session:Session|null;previous:Session[];onOpen:()=>void;onExport:()=>void;onDelete:()=>void}){
 const loaded=useSyncExternalStore(subscribeHydration,()=>true,()=>false),raw=useSyncExternalStore(subscribeLearning,learningSnapshot,()=>"");
 const {runs:personalJobs,error}=useJobRecords();
 const sampleTime=useSyncExternalStore(subscribeLearning,sampleSnapshot,()=>null);
 const samples=useMemo(()=>sampleRecords(sampleTime),[sampleTime]);
 const demoLoaded=Boolean(samples);
 const jobRuns=samples?.jobs??personalJobs.filter(r=>!isDemoId(r.id));
 const tradeRaw=useSyncExternalStore(subscribeLearning,tradeSnapshot,()=> "");
 let tradeRuns:TradeRun[]=[];
 let tradeError=false;
 try{tradeRuns=samples?.trades??readTradeHistory(tradeRaw).filter(r=>!isDemoId(r.id));}catch{tradeError=true;}
 const runs=scenarioRecords(jobRuns,tradeRuns).map(row=>demoLoaded?{...row,href:'/review?sample='+encodeURIComponent(row.run.id)}:row);
 const [scenario,setScenario]=useState("all");
 const [tab,setTab]=useState<Tab>("runs"),[status,setStatus]=useState("all"),[mode,setMode]=useState("all"),[page,setPage]=useState(1),[courseStatus,setCourseStatus]=useState("all"),[questionStatus,setQuestionStatus]=useState("all"),[notice,setNotice]=useState("");
 const importInput=useRef<HTMLInputElement>(null);
 const recordsTable=useRef<HTMLDivElement>(null);
 const importButton=<button type="button" className="records-tool-btn" onClick={()=>importInput.current?.click()}><Upload size={16}/>导入记录</button>;
 function changePage(next:number){
  setPage(next);
  requestAnimationFrame(()=>{
   const list=recordsTable.current;
   list?.focus({preventScroll:true});
   list?.scrollIntoView({block:"start"});
  });
 }

 function notifyStorage(){window.dispatchEvent(new Event("storage"));window.dispatchEvent(new Event("shiju-job"));}
 function resetFilters(){
  setScenario("all");setMode("all");setPage(1);setStatus("all");setTab("runs");setCourseStatus("all");setQuestionStatus("all");
 }
 function handleLoadDemo(){
  try{loadDemoRecords(sessionStorage);notifyStorage();resetFilters();setNotice("");}
  catch{setNotice("无法开启样本预览，请检查当前标签页的存储权限。");}
 }
 function handleClearDemo(){
  try{clearDemoRecords(sessionStorage);notifyStorage();resetFilters();setNotice("已退出样本预览。");}
  catch{setNotice("无法退出样本预览，请检查浏览器存储权限。");}
 }
 async function handleImportFile(e:ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value="";if(!file)return;
  try{
   if(file.size>MAX_IMPORT_BYTES)throw Error("文件超过 8 MB，请按分类筛选后分批导出。");
   const text=await file.text();
   const {jobCount,tradeCount,lessons:read,practice,answers,skipped}=importRecordsPayload(localStorage,text);
   notifyStorage();resetFilters();
   if(!jobCount&&!tradeCount)setTab(practice||answers?"questions":"courses");
   setNotice(`已新增 ${jobCount+tradeCount} 轮演练、${read} 节已读课程、${practice} 条题库和 ${answers} 条随堂作答。保留本机已有记录，跳过 ${skipped} 条重复项。`);
  }catch(err){setNotice(err instanceof Error?err.message:"导入失败，请确认文件为识局导出的 JSON 记录。");}
 }
 let progress=readLearning(null),learningError=false;try{if(samples)progress=samples.progress;else{if(raw==="error")throw Error();progress=readLearning(JSON.parse(raw||"null"));}}catch{learningError=true;}
 const scenarioRuns=runs.filter(row=>scenario==="all"||row.scenario===scenario);
 const completed=runs.filter(row=>row.run.decision&&!row.run.branch?.parent).length;
 const retries=runs.filter(row=>row.run.decision&&row.run.branch?.parent).length;

 const responses=practiceBank.filter(q=>progress.practice?.[q.id]).sort((a,b)=>(progress.practice?.[b.id]?.at??"").localeCompare(progress.practice?.[a.id]?.at??""));
 const wrong=responses.filter(q=>practiceCorrect(q,progress.practice?.[q.id])===false),review=responses.filter(q=>q.kind==="材料分析"&&progress.practice?.[q.id]?.review);
 const modeRuns=scenarioRuns.filter(row=>mode==="all"||mode===row.mode);
 const scenarioCompleted=modeRuns.filter(row=>row.run.decision).length;
 const filteredRuns=modeRuns.filter(row=>(status==="all"||(status==="completed"?!!row.run.decision:!row.run.decision)));
 const filteredCourses=lessons.filter(l=>courseStatus==="all"||(courseStatus==="completed"?progress.completed.includes(l.id):!progress.completed.includes(l.id)));
 const filteredQuestions=responses.filter(q=>questionStatus==="all"||(questionStatus==="wrong"?practiceCorrect(q,progress.practice?.[q.id])===false:q.kind==="材料分析"&&progress.practice?.[q.id]?.review));
 const total=tab==="runs"?filteredRuns.length:learningError?0:tab==="courses"?filteredCourses.length:filteredQuestions.length;
 const currentPage=Math.min(page,Math.max(1,Math.ceil(total/PAGE_SIZE))),start=(currentPage-1)*PAGE_SIZE;
 const missing=[!demoLoaded&&error&&"求职兼职",tradeError&&"校园二手交易",learningError&&"课程与题库"].filter(Boolean);
 const runsError=!demoLoaded&&Boolean(error||tradeError);
 const newHistory=tab==="runs"&&!demoLoaded&&!runs.length&&!runsError;
 const recommendation=tab==="runs"?runSuggestion(filteredRuns)
  :demoLoaded||learningError?undefined
  :tab==="courses"?courseSuggestion(progress.completed)
  :filteredQuestions.length?questionSuggestion(wrong.length,review.length):undefined;
 function switchTab(next:Tab){setTab(next);setPage(1);setNotice("");}
 function tabKeys(e:KeyboardEvent<HTMLButtonElement>){const tabs:Tab[]=["runs","courses","questions"],i=tabs.indexOf(tab);const next=e.key==="ArrowRight"?tabs[(i+1)%3]:e.key==="ArrowLeft"?tabs[(i+2)%3]:e.key==="Home"?tabs[0]:e.key==="End"?tabs[2]:null;if(next){e.preventDefault();switchTab(next);e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button")[tabs.indexOf(next)].focus();}}
 function exportRecords(){download({version:1,exportedAt:new Date().toISOString(),scope:tab,...(tab==="runs"?{runs:filteredRuns.flatMap(row=>row.scenario==="job"?[row.run]:[]),tradeRuns:filteredRuns.flatMap(row=>row.scenario==="trade"?[row.run]:[])}:tab==="courses"?{lessons:filteredCourses.map(l=>({id:l.id,title:l.title,completed:progress.completed.includes(l.id)}))}:{practice:Object.fromEntries(filteredQuestions.map(q=>[q.id,{question:q.question,...progress.practice?.[q.id]}])),...(questionStatus==="all"?{courseAnswers:progress.answers}:{})})},`识局-${tab==="runs"?"情境演练":tab==="courses"?"课程进度":"题库记录"}.json`);setNotice("已导出当前筛选范围内可读取的记录。");}
 if(!loaded)return <section className="records-overview"><h1>学习概览</h1><p className="module-loading" role="status">正在读取本地学习进度…</p></section>;
 return <section className="records-overview">
  <header className="records-masthead"><div><h1>{demoLoaded?"演示样本":"学习概览"}</h1><p>{demoLoaded?"当前仅展示预设的模拟记录。":"回看学习进度，留下每一次判断的依据。"}</p></div><div className="records-summary"><dl><div><dt>已读课程</dt><dd><strong>{learningError?"—":progress.completed.length}</strong><span> / {lessons.length}</span></dd></div><div><dt>已答题库题目</dt><dd><strong>{learningError?"—":responses.length}</strong><span> / {practiceBank.length}</span></dd></div><div><dt>已完成演练</dt><dd><strong>{runsError?"—":completed}</strong><span> 轮</span></dd></div></dl><small>{runsError?"部分记录暂时无法读取":retries?`另有 ${retries} 次重试，只计入记录条数`:demoLoaded?"样本不计入个人统计":"记录保存在当前浏览器"}</small></div></header>
  {demoLoaded&&<aside className={styles.banner} role="status"><strong>样本预览</strong>点选核查图可回看决定。样本不计入个人统计，预览不调用模型。</aside>}
  {missing.length>0&&<p className="records-storage-error" role="alert">暂时无法读取{missing.join("、")}记录。“—”表示统计不完整，列表只显示可读取的内容。请检查浏览器存储权限后重新打开本页。</p>}
  <div className="records-tabs" role="tablist" aria-label="学习档案分类">{([["runs","情境演练"],["courses","课程进度"],["questions","题库记录"]] as const).map(([id,title])=><button key={id} id={`records-tab-${id}`} role="tab" aria-selected={tab===id} aria-controls="records-panel" tabIndex={tab===id?0:-1} onClick={()=>switchTab(id)} onKeyDown={tabKeys}>{title}</button>)}</div>
  <section id="records-panel" role="tabpanel" aria-labelledby={`records-tab-${tab}`} className="records-panel">
{!demoLoaded&&<input ref={importInput} type="file" accept="application/json,.json" hidden onChange={e=>void handleImportFile(e)}/>}
   {!newHistory&&<div className="records-toolbar"><div className="records-filters" role="group" aria-label="记录筛选">{(tab==="runs"?[["all","全部",modeRuns.length],["completed","已完成",scenarioCompleted],["ongoing","进行中",modeRuns.length-scenarioCompleted]]:tab==="courses"?[["all","全部课程",lessons.length],["completed","已读完",progress.completed.length],["unread","待阅读",lessons.length-progress.completed.length]]:[["all","全部作答",responses.length],["wrong","客观错题",wrong.length],["review","材料待复习",review.length]]).map(([id,label,count])=><button key={id} aria-pressed={(tab==="runs"?status:tab==="courses"?courseStatus:questionStatus)===id} onClick={()=>{if(tab==="runs")setStatus(String(id));else if(tab==="courses")setCourseStatus(String(id));else setQuestionStatus(String(id));setPage(1);}}>{label}<span>{tab!=="runs"&&learningError?"—":count}</span></button>)}</div><div className="records-toolbar-actions">{tab==="runs"&&<>
     <select aria-label="演练场景" value={scenario} onChange={e=>{setScenario(e.target.value);setPage(1);setNotice("");}}>
      <option value="all">全部场景</option><option value="job">求职兼职</option><option value="trade">校园二手交易</option>
     </select><select aria-label="演练模式" value={mode} onChange={e=>{setMode(e.target.value);setPage(1);setNotice("");}}><option value="all">全部模式</option><option value="learning">引导演练</option><option value="independent">独立挑战</option></select></>}<button type="button" className="records-tool-btn" onClick={demoLoaded?handleClearDemo:handleLoadDemo}><Sparkles size={15}/>{demoLoaded?"清除演示样本":"载入演示样本"}</button>{!demoLoaded&&<>{importButton}<button className="records-export" disabled={total===0&&!(tab==="questions"&&questionStatus==="all"&&Object.keys(progress.answers).length)} onClick={exportRecords}><Download size={16}/>导出记录</button></>}</div></div>}
   {notice&&<p role="status" className="records-export-notice">{notice}</p>}
   {tab==="runs"&&!runsError&&status!=="ongoing"&&<VerificationTrend key={demoLoaded?"sample":"personal"} rows={filteredRuns}/>}
   {tab==="runs"&&!demoLoaded&&!learningError&&!runsError&&status!=="ongoing"&&<SkillProgress runs={filteredRuns.map(r=>r.run)} completed={progress.completed}/>}
   <div className="records-list" ref={recordsTable} tabIndex={-1} role="group" aria-label={`${tab==="runs"?"情境演练":tab==="courses"?"课程进度":"题库记录"}，第 ${currentPage} 页，共 ${total} 条`}>
   {tab==="runs"&&(total?<table className="records-table records-runs">
    <caption className="records-sr-only">情境演练记录，按开始时间从近到远排列</caption>
    <thead><tr><th scope="col">场景与模式</th><th scope="col">时间</th><th scope="col">本轮结果</th><th scope="col">核实情况</th><th scope="col">操作</th></tr></thead>
    <tbody>{filteredRuns.slice(start,start+PAGE_SIZE).map(row=>{
     const {run,title,at}=row;
     const category=row.scenario==="job"?"求职兼职":"校园二手交易";
     const action=run.decision?"查看复盘":"继续演练";
     return <tr key={row.scenario+":"+run.id}>
      <th scope="row"><strong>{title}</strong><small>{demoLoaded?"样本 · ":""}{run.branch?.parent?"重试 · ":""}{category} · {row.mode==="learning"?"引导演练":"独立挑战"}</small></th>
      <td className="records-time" data-label="时间"><time dateTime={at}>{date(at)}</time></td>
      <td data-label="本轮结果"><span className={`records-outcome is-${row.state}`}><i aria-hidden="true"/>{run.decision?row.result:"尚未作出决定"}</span></td>
      <td className="records-evidence" data-label="核实情况">{row.evidence}{run.decision&&<small className="record-training"><a href={row.href+"#review-practice"}>{run.reflection?.practice.length?"回看练习 · 已答 "+run.reflection.practice.length+" 题":"针对性练习"}</a></small>}</td>
      <td className="records-row-actions">
       <a href={row.href} aria-label={`${action}：${title}，${date(at)}`}>{action}{run.decision?<ArrowUpRight size={16}/>:<ArrowRight size={16}/>}</a>
       {!demoLoaded&&<button aria-label={`导出本轮：${title}，${date(at)}`} title="导出本轮记录" onClick={()=>{
        const isTrade=row.scenario==="trade";
        download(isTrade?{version:1,runs:[run]}:run,`识局-${isTrade?"二手交易":"求职演练"}-${run.id}.json`);
        setNotice("已导出本轮演练记录。");
       }}><Download size={17}/></button>}
      </td>
     </tr>;
    })}</tbody>
   </table>:runsError?<RecordEmpty title="当前筛选范围内没有可读取的记录" text="暂时无法确认演练进度。请检查浏览器存储权限后重试。" href="/records" action="重新读取"/>:<RecordEmpty title={runs.length?"没有符合筛选条件的记录":"从第一轮演练开始"} text={runs.length?"试试其他场景、完成状态或演练模式。":"在求职或交易演练后回看核查过程。"} href="/simulation" action="去情境演练" onDemo={runs.length?undefined:handleLoadDemo}/>)}
   {tab==="courses"&&!learningError&&(total?<table className="records-table records-courses"><caption className="records-sr-only">本站图文课程阅读进度</caption><thead><tr><th scope="col">课程与专题</th><th scope="col">学习重点</th><th scope="col">阅读状态</th><th scope="col">操作</th></tr></thead><tbody>{filteredCourses.slice(start,start+PAGE_SIZE).map(l=><tr key={l.id}><th scope="row"><strong>{l.title}</strong><small>{l.topic??"校园反诈"} · 图文课程</small></th><td data-label="学习重点">{l.description}</td><td data-label="阅读状态"><span className={`records-course-status ${progress.completed.includes(l.id)?"is-read":""}`}>{progress.completed.includes(l.id)&&<Check size={15}/>} {progress.completed.includes(l.id)?"已标记读完":"待阅读"}</span></td><td className="records-row-actions"><a href={`/learn?lesson=${l.id}`}>{demoLoaded?"打开实际课程":progress.completed.includes(l.id)?"回看课程":"开始阅读"}<ArrowRight size={16}/></a></td></tr>)}</tbody></table>:<RecordEmpty title={courseStatus==="unread"?"所有图文课程都已标记读完":"还没有标记读完的课程"} text={courseStatus==="unread"?"切换到「已读完」可回看课程。":"读完课程后，在课程页标记为已读，即可在这里回看。"} href="/learn" action="浏览图文课程"/>)}
   {tab==="questions"&&!learningError&&(total?<table className="records-table records-questions"><caption className="records-sr-only">题库作答记录，按最后提交时间从近到远排列</caption><thead><tr><th scope="col">题目与专题</th><th scope="col">提交时间</th><th scope="col">作答情况</th><th scope="col">操作</th></tr></thead><tbody>{filteredQuestions.slice(start,start+PAGE_SIZE).map(q=>{const response=progress.practice![q.id],correct=practiceCorrect(q,response);return <tr key={q.id}><th scope="row"><strong>{q.question}</strong><small>{q.topic} · {q.kind} · {q.skill}</small></th><td className="records-time" data-label="提交时间"><time dateTime={response.at}>{date(response.at)}</time></td><td data-label="作答情况"><span className={`records-outcome ${correct===true?"is-verified":correct===false?"is-risk":"is-safe"}`}><i aria-hidden="true"/>{q.kind==="材料分析"?(response.review?"已作答 · 待复习":"已作答 · 自主对照"):correct?"回答正确":"待订正"}</span></td><td className="records-row-actions"><ReviewDisclosure><summary>回看作答<ChevronRight size={16}/></summary><div className="records-answer"><p><b>情境材料</b>{q.material}</p><p><b>{demoLoaded?"样本回答":"你的回答"}</b>{typeof response.answer==="string"?response.answer:response.answer.map(i=>`${String.fromCharCode(65+i)}. ${q.options[i]}`).join("；")}</p><p><b>{q.kind==="材料分析"?"参考要点":"参考答案"}</b>{q.kind==="材料分析"?q.reference.join(" "):q.correct.map(i=>`${String.fromCharCode(65+i)}. ${q.options[i]}`).join("；")}</p><p><b>解析</b>{q.explanation}</p>{!demoLoaded&&<a href={`/learn?tab=quiz&scope=${q.id}`}>回到这道题<ArrowRight size={16}/></a>}</div></ReviewDisclosure></td></tr>;})}</tbody></table>:<RecordEmpty title={responses.length?(questionStatus==="wrong"?"目前没有客观错题":"目前没有标记待复习的材料题"):"还没有题库作答记录"} text={responses.length?(questionStatus==="wrong"?"材料题单独列在「材料待复习」中。":"做完材料题后，可自行标记需要复习的题目。"):"单选、多选、判断和材料分析，选一个专题开始练习。"} href="/learn?tab=quiz" action="去题库练习"/>)}
   </div>
   {tab!=="runs"&&learningError&&<RecordEmpty title="暂时无法读取学习进度" text="请检查浏览器存储权限后重试。" href="/records" action="重新读取"/>}
   {total>0&&<Pagination page={currentPage} total={total} onChange={changePage} noun={tab==="runs"?"轮演练":tab==="courses"?"节课程":"道题目"}/>}
   {tab==="courses"&&<p className="records-panel-note">仅统计手动标记为已读的图文课程，未计入站外视频和阅读时长。</p>}
   {tab==="questions"&&Object.keys(progress.answers).length>0&&<details className="records-legacy-quiz"><summary>课程随堂作答 · {Object.keys(progress.answers).length} 题（单独保留，不计入题库统计）</summary>{quizItems.filter(q=>q.id in progress.answers).map(q=><article key={q.id}><h3>{q.question}</h3><p>你的回答：{q.options[progress.answers[q.id]]} · {progress.answers[q.id]===q.correct?"回答正确":"待订正"}</p><p>{q.explanation}</p><a href={`/learn?lesson=${q.lesson}`}>回看相关课程<ArrowRight size={15}/></a></article>)}</details>}
  </section>
  {recommendation&&<aside className="records-next"><div className="records-next-label"><BookOpen size={25}/><span>下一步建议</span></div><div><h2>{recommendation.title}</h2><p>{recommendation.why}</p></div><a href={recommendation.href}>{recommendation.action}<ArrowRight size={19}/></a></aside>}
  {!demoLoaded&&(session||previous.length>0)&&<details className="records-legacy"><summary>早期版本练习档案 · {previous.length+(session?1:0)} 轮</summary><p>原有练习记录单独保留，未计入新版演练统计。</p>{session&&<div><button onClick={onOpen}>打开当前早期练习<ArrowRight size={16}/></button><button onClick={onExport}><Download size={15}/>导出当前记录</button><button className="danger-link" onClick={onDelete}><Trash2 size={15}/>删除当前早期记录</button></div>}{[...previous].reverse().map(past=><details key={past.id}><summary>课余兼职 · {past.decision?"已作决定":"未完成"} · {date(past.events[0]?.at)}</summary>{past.events.map(e=><p key={e.id}><strong>{e.title}</strong> · {e.text}</p>)}<button onClick={()=>download(past,`识局-早期练习-${past.id}.json`)}>导出这轮记录<Download size={15}/></button></details>)}</details>}
  {!demoLoaded&&<div className={styles.backup}><div><strong>本机备份与恢复</strong>
   <p>导入的 JSON 文件不超过 8 MB，重复项保留本机版本。</p>
   <details><summary>备份范围与隐私</summary><p>{!newHistory&&"「导出记录」只保存当前筛选结果。"}完整备份包含两种情境、复盘、课程和题库作答，未包含早期档案或草稿。文件可能含有对话和判断理由，请妥善保管。</p></details></div>
   <div className="records-backup-actions">{newHistory&&importButton}<button type="button" className="records-tool-btn" disabled={Boolean(error||tradeError||learningError)} onClick={()=>{
    download(allRecordsPayload(jobRuns,tradeRuns,progress),"识局-个人学习记录.json");
    setNotice("已导出个人记录备份，请妥善保管。");
   }}><Download size={16}/>完整备份</button></div></div>}
 </section>;
}
