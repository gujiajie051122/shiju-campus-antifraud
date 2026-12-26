"use client";

import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {BookOpen,MessageCircle,ClipboardList} from "lucide-react";
import {LearningCatalog} from "./LearningCatalog";
import {SiteNav} from "./SiteNav";
import {lessons,learningKey,readLearning,type LearningProgress} from "@/lib/learning";
import {learningPath,learningSnapshot,readReviewOrigin,returnToReview,validQuizScope,type LearningTab as Tab} from "@/lib/learning-return";
import styles from "./LearningReturn.module.css";

// Keep panels mounted after their first visit so drafts survive a tab switch.
// Import only the active feature. An unavailable chunk leaves the other tabs usable.
const loadQuiz=()=>import("./QuestionBank").then(module=>module.QuestionBank);
const loadReading=()=>import("./IllustratedLesson").then(module=>module.IllustratedLesson);
const loadAsk=()=>import("./KnowledgeChat").then(module=>module.KnowledgeChat);

function usePanel<T>(active:boolean,load:()=>Promise<T>,label:string){
  const [panel,setPanel]=useState<T|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!active||panel||failed)return;
    let mounted=true;
    load().then(view=>{if(mounted)setPanel(()=>view);},()=>{if(mounted)setFailed(true);});
    return ()=>{mounted=false;};
  },[active,panel,failed,load]);
  const notice=active&&!panel&&<div className="learn-status" role="status">
    {failed?<>{label}暂时无法加载，请检查网络。 <button type="button" className="learn-primary" onClick={()=>setFailed(false)}>重新加载</button></>:"正在打开"+label+"…"}
  </div>;
  return [panel,notice] as const;
}

const subscribeHydration=()=>()=>{};
function readLocation() {
  const params=new URLSearchParams(window.location.search);
  const requestedTab=params.get("tab"),requestedLesson=params.get("lesson"),requestedScope=params.get("scope");
  const tab:Tab=requestedTab==="ask"||requestedTab==="quiz"?requestedTab:"courses";
  const origin=readReviewOrigin(params);
  const lesson=lessons.find(item=>item.id===requestedLesson);
  const quizScope=tab==="quiz"||origin?validQuizScope(requestedScope):"";
  return {origin,tab,reading:tab==="courses"&&Boolean(lesson),lessonId:lesson?.id??"jobs",quizScope};
}
function readSavedLearning():{progress:LearningProgress;error:string} {
  try{return {progress:readLearning(typeof window==="undefined"?null:JSON.parse(localStorage.getItem(learningKey)||"null")),error:""};}
  catch{return {progress:readLearning(null),error:"未能读取学习记录，本次仍可学习。"};}
}
export function LearningCenter(){
  const ready=useSyncExternalStore(subscribeHydration,()=>true,()=>false);
  if(!ready)return <div className="learning-page"><SiteNav active="/learn"/><main className="learning-main"><p className="learn-status" role="status">正在打开学习内容…</p></main></div>;
  // Mount the stateful view only after hydration: its initializers can then
  // read the real query string and saved browser progress without a reset effect.
  return <LearningCenterContent/>;
}
function LearningCenterContent(){
  const [location,setLocation]=useState(readLocation),[quizRun,setQuizRun]=useState({id:0,landing:false}),[question,setQuestion]=useState({text:"",id:0});
  const lastCard=useRef<HTMLButtonElement|null>(null);
  const focusTarget=useRef<"reading"|"practice"|null>(null);
  const [saved,setSaved]=useState(readSavedLearning);
  const {origin,reading,quizScope,tab,lessonId}=location,{progress,error:storageError}=saved;

  useEffect(()=>{
    const handleLocation=()=>setLocation(readLocation());
    window.addEventListener("popstate",handleLocation);
    return ()=>window.removeEventListener("popstate",handleLocation);
  },[]);
  function updateProgress(next:LearningProgress){
    let error="";
    try{localStorage.setItem(learningKey,JSON.stringify(next));}
    catch{error="浏览器未能保存记录，本次进度仅在当前页面保留。";}
    setSaved({progress:next,error});
    return !error;
  }

  const target=origin?.topic?learningSnapshot(origin.topic,progress,origin.reviewLesson):undefined;
  function chooseTab(t:Tab,scope=(t==="quiz"||origin)?quizScope:""){
    const url=learningPath({tab:t,scope},origin);
    if(url===window.location.pathname+window.location.search)return;
    window.history.pushState({},"",url);
    const next=readLocation();
    // A detour to ask about a question should keep its in-memory quiz intact.
    setLocation(t==="quiz"?next:{...next,quizScope});
  }
  const lessonUrl=(lesson:string)=>learningPath({tab:"courses",lesson,scope:quizScope},origin);
  function openLesson(id:string,card?:HTMLButtonElement){
    if(card)lastCard.current=card;
    window.history.pushState({},"",lessonUrl(id));
    setLocation(readLocation());
    window.scrollTo({top:0,behavior:"instant"});
    focusTarget.current="reading";
  }
  function returnToCatalog(){
    chooseTab("courses");
    requestAnimationFrame(()=>{
      const card=lastCard.current;
      if(card?.isConnected){
        card.focus({preventScroll:true});
        card.scrollIntoView({block:"center",behavior:"instant"});
      }else{
        document.querySelector<HTMLElement>(".learning-toolbar-label")?.focus({preventScroll:true});
        window.scrollTo({top:0,behavior:"instant"});
      }
    });
  }
  function practice(value:string){
    setQuizRun(previous=>({id:previous.id+1,landing:false}));
    chooseTab("quiz",value);
    window.scrollTo({top:0});
    focusTarget.current="practice";
  }
  function exitScope(){
    setQuizRun(previous=>({id:previous.id+1,landing:true}));
    chooseTab("quiz","");
  }
  function ask(value:string){
    setQuestion(previous=>({text:value.slice(0,300),id:previous.id+1}));
    chooseTab("ask");
  }
  const lesson=lessons.find(l=>l.id===lessonId)!;
  const inLesson=tab==="courses"&&reading;
  const showCatalog=tab==="courses"&&!reading;
  const [visitedCatalog,setVisitedCatalog]=useState(showCatalog);
  if(showCatalog&&!visitedCatalog)setVisitedCatalog(true);
  const [IllustratedLesson,readingStatus]=usePanel(inLesson,loadReading,"图文微课");
  const [QuestionBank,quizStatus]=usePanel(tab==="quiz",loadQuiz,"题库练习");
  const [KnowledgeChat,askStatus]=usePanel(tab==="ask",loadAsk,"知识问答");
  useEffect(()=>{
    const target=focusTarget.current;
    if(!target)return;
    if(target==="reading" ? !inLesson : tab!=="quiz"){focusTarget.current=null;return;}
    if(target==="reading" ? !IllustratedLesson : !QuestionBank)return;
    const frame=requestAnimationFrame(()=>{
      const selector=target==="reading"?'.reading-chapters [aria-selected="true"]':"#practice-material-title, .pb-summary h1";
      document.querySelector<HTMLElement>(selector)?.focus({preventScroll:true});
      focusTarget.current=null;
    });
    return ()=>cancelAnimationFrame(frame);
  },[inLesson,tab,lessonId,quizRun,IllustratedLesson,QuestionBank]);

  return <div className={`learning-page${tab==="quiz"?" is-practice":""}${inLesson?" is-micro-reading":""}`}>
    <SiteNav active="/learn"/>
    <main className="learning-main">

      {origin&&<aside className={styles.bridge} aria-label="本轮复盘与学习进度">
        <div className={styles.links}>
          <a href={returnToReview(origin)}>← 返回本轮针对性练习</a>
          {target&&<>
            {(!inLesson||lessonId!==target.lesson)&&<button onClick={()=>openLesson(target.lesson)}>对应课程</button>}
            {target.total>0&&(tab!=="quiz"||quizScope!==target.lesson)&&<button onClick={()=>practice(target.lesson)}>专题题库</button>}
          </>}
        </div>
        {target&&<div className={styles.progress}>
          <strong>复盘方向 · {target.title}</strong>
          <span aria-live="polite">{storageError?"当前页　":"本机累计　"}{target.complete?"课程已完成":"课程未完成"}{target.total>0&&" · 专题已交 "+target.submitted+" / "+target.total+" 题"}{target.revisit>0&&" · 待复习 "+target.revisit+" 题"}</span>
        </div>}
      </aside>}
      {!inLesson&&<nav className="learn-tabs" aria-label="学习方式">{([{id:"courses",label:"课程学习",Icon:BookOpen},{id:"quiz",label:"题库练习",Icon:ClipboardList},{id:"ask",label:"知识问答",Icon:MessageCircle}] as const).map(t=><button key={t.id} aria-pressed={tab===t.id} onClick={()=>chooseTab(t.id)}><t.Icon size={18}/>{t.label}</button>)}</nav>}
      {storageError&&<p className="learn-status" role="status">{storageError}</p>}
      <div hidden={!showCatalog}>{visitedCatalog&&<LearningCatalog progress={progress} onOpen={openLesson}/>}</div>
      {inLesson&&!IllustratedLesson&&<><button type="button" className="learn-primary" onClick={returnToCatalog}>返回课程目录</button>{readingStatus}</>}
      {inLesson&&IllustratedLesson&&<IllustratedLesson key={lessonId} lesson={lesson} progress={progress} ready={true} onBack={returnToCatalog} onChoose={openLesson} onProgress={updateProgress} onAsk={ask} onPractice={practice}/>}
      <div hidden={tab!=="quiz"}>{QuestionBank?<QuestionBank key={quizRun.id+":"+quizScope} startAtHome={quizRun.landing&&!quizScope} progress={progress} onProgress={updateProgress} onAsk={ask} initialScope={quizScope} lessonUrl={lessonUrl} onExitScope={quizScope?exitScope:undefined}/>:quizStatus}</div>
      <div hidden={tab!=="ask"}>{KnowledgeChat?<KnowledgeChat initialQuestion={question.text} requestId={question.id}/>:askStatus}</div>
    </main>
  </div>;
}
