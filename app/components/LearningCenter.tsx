"use client";

import {useEffect,useState,useSyncExternalStore} from "react";
import {BookOpen,MessageCircle,ClipboardList} from "lucide-react";
import {QuestionBank} from "./QuestionBank";
import {LearningCatalog} from "./LearningCatalog";
import {IllustratedLesson} from "./IllustratedLesson";
import {SiteNav} from "./SiteNav";
import {KnowledgeChat} from "./KnowledgeChat";
import {lessons,learningKey,readLearning,type LearningProgress} from "@/lib/learning";
import {practiceBank} from "@/lib/practice-bank";

type Tab="courses"|"quiz"|"ask";
type LearningLocation={back?:string;reading:boolean;quizScope:string;tab:Tab;lessonId:string};
const subscribeHydration=()=>()=>{};
function readLocation():LearningLocation {
  const params=new URLSearchParams(window.location.search);
  const requestedTab=params.get("tab"),requestedLesson=params.get("lesson"),requestedScope=params.get("scope");
  const tab=requestedTab==="ask"||requestedTab==="quiz"?requestedTab:"courses";
  const lesson=lessons.find(item=>item.id===requestedLesson);
  const quizScope=tab==="quiz"&&requestedScope&&(requestedScope==="wrong"||lessons.some(item=>item.id===requestedScope)||practiceBank.some(item=>item.id===requestedScope))?requestedScope:"";
  const from=params.get("fromReview"),id=params.get("run"),topic=params.get("topic")??"";
  const back=id&&/^[\w-]{1,80}$/.test(id)&&(from==="job"||from==="trade")?
    (from==="job"?"/review":"/simulation/trade")+"?run="+id+(/^[a-z]{1,12}$/.test(topic)?"&topic="+topic:"")+"#review-practice":undefined;
  return {back,tab,reading:tab==="courses"&&Boolean(lesson),lessonId:lesson?.id??"jobs",quizScope};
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
  const [location,setLocation]=useState(readLocation),[quizRun,setQuizRun]=useState(0),[question,setQuestion]=useState("");
  const [saved,setSaved]=useState(readSavedLearning);
  const {reading,quizScope,tab,lessonId}=location,{progress,error:storageError}=saved;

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

  function chooseTab(t:Tab,scope=t==="quiz"?quizScope:""){
    const params=new URLSearchParams();
    if(t!=="courses")params.set("tab",t);
    if(scope)params.set("scope",scope);
    setLocation(old=>({...old,tab:t,reading:false,quizScope:scope}));
    window.history.pushState({},"",params.size?"/learn?"+params:"/learn");
  }
  function openLesson(id:string){
    setLocation(old=>({...old,lessonId:id,reading:true,tab:"courses"}));
    window.history.pushState({},"","/learn?lesson="+id);
    window.scrollTo({top:0,behavior:"instant"});
  }
  function practice(value:string){setQuizRun(n=>n+1);chooseTab("quiz",value);window.scrollTo({top:0});}
  function ask(value:string){setQuestion(value);chooseTab("ask");window.scrollTo({top:0});}
  const lesson=lessons.find(l=>l.id===lessonId)!;
  const inLesson=tab==="courses"&&reading;

  return <div className={`learning-page${tab==="quiz"?" is-practice":""}${inLesson?" is-micro-reading":""}`}>
    <SiteNav active="/learn"/>
    <main className="learning-main">

      {location.back&&<a href={location.back} style={{display:"inline-flex",padding:"12px 0",color:"#20533e",fontWeight:600}}>← 返回本轮针对性练习</a>}
      {!inLesson&&<nav className="learn-tabs" aria-label="学习方式">{([{id:"courses",label:"课程学习",Icon:BookOpen},{id:"quiz",label:"题库练习",Icon:ClipboardList},{id:"ask",label:"知识问答",Icon:MessageCircle}] as const).map(t=><button key={t.id} aria-pressed={tab===t.id} onClick={()=>chooseTab(t.id)}><t.Icon size={18}/>{t.label}</button>)}</nav>}
      {storageError&&<p className="learn-status" role="status">{storageError}</p>}
      <div hidden={tab!=="courses"||reading}><LearningCatalog progress={progress} onOpen={openLesson}/></div>
      {inLesson&&<IllustratedLesson key={lessonId} lesson={lesson} progress={progress} ready={true} onBack={()=>chooseTab("courses")} onChoose={openLesson} onProgress={updateProgress} onAsk={ask} onPractice={practice}/>}
      <div hidden={tab!=="quiz"}><QuestionBank key={quizRun+":"+quizScope} progress={progress} onProgress={updateProgress} onAsk={ask} initialScope={quizScope}/></div>
      <div hidden={tab!=="ask"}><KnowledgeChat initialQuestion={question}/></div>
    </main>
  </div>;
}
