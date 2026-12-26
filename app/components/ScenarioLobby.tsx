"use client";
import Image from "next/image";

import {useEffect,useState,type ReactNode} from "react";
import useEmblaCarousel from "embla-carousel-react";
import {BriefcaseBusiness,BookMarked,ArrowRight,ArrowUpRight,BookOpen,ChevronRight,FileText,ImageIcon,MessageSquare,ShieldCheck} from "lucide-react";
import {newsCases} from "@/lib/case-library";
import type {Mode} from "@/lib/scenario";
import {refundTitle} from "@/lib/trade-simulation";

type LobbyProps={
 mode:Mode;onMode:(mode:Mode)=>void;onStart:()=>void;
 hasSession:boolean;completed:boolean;ready:boolean;alternateChallenge?:boolean;resume?:ReactNode;
};

const scenarioNames=["求职兼职","校园二手交易"];
const scenarioIcons=[BriefcaseBusiness,BookMarked];

function rememberCover(trade:boolean,independent:boolean){
 const url=new URL(window.location.href);
 if(url.searchParams.has("run"))return;
 if(trade)url.searchParams.set("scenario","trade");
 else url.searchParams.delete("scenario");
 if(independent)url.searchParams.set("mode","independent");
 else url.searchParams.delete("mode");
 if(url.href!==window.location.href)window.history.replaceState(window.history.state,"",url);
}

function moveChoice(event:React.KeyboardEvent<HTMLDivElement>){
 const buttons=Array.from(event.currentTarget.querySelectorAll("button"));
 const index=buttons.indexOf(event.target as HTMLButtonElement);
 if(index<0)return;
 const step=event.key==="ArrowLeft"?-1:event.key==="ArrowRight"?1:0;
 if(!step&&event.key!=="Home"&&event.key!=="End")return;
 event.preventDefault();
 const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:(index+step+buttons.length)%buttons.length;
 buttons[next].focus({preventScroll:true});
 buttons[next].click();
}
const steps={
 job:[{label:"读招聘消息",Icon:MessageSquare},{label:"核实岗位",Icon:ShieldCheck},{label:"提交判断",Icon:FileText}],
 trade:[{label:"查看付款截图",Icon:ImageIcon},{label:"核对我的订单",Icon:ShieldCheck},{label:"决定是否交付",Icon:FileText}],
 refund:[{label:"查看买家消息",Icon:MessageSquare},{label:"判断退款情况",Icon:ShieldCheck},{label:"提交处理决定",Icon:FileText}],
};

function ScenarioHero({kind,title,description,children,stepSet=kind,showPhoto=true}:{showPhoto?:boolean;kind:"job"|"trade";title:string;description:ReactNode;children:ReactNode;stepSet?:keyof typeof steps}){
 const job=kind==="job";
 return <article className={`scenario-entry scenario-entry-${kind}`}>
  {showPhoto&&<Image unoptimized loading="eager" fetchPriority="high" className="scenario-entry-photo" src={job?"/design/campus-evening.webp":"/design/campus-textbook-trade.webp"} alt={job?"夜晚宿舍里，一位大学生查看手机消息":"大学生在桌前查看手机，旁边是准备转卖的教材"} width={1536} height={1024} draggable={false}/>}
  <div className="scenario-entry-copy">
   <h1>{title}</h1>
   <p>{description}</p>
   <ol className="scenario-steps" aria-label="演练步骤">
    {steps[stepSet].map(({label,Icon},index)=><li key={label}>
     {index>0&&<ChevronRight className="scenario-step-arrow" size={13} aria-hidden="true"/>}
     <Icon className="scenario-step-icon" size={20} strokeWidth={1.65} aria-hidden="true"/>{label}
    </li>)}
   </ol>
   {children}
  </div>
  <span className="scenario-entry-caption">情境示意</span>
 </article>;
}

export function ScenarioLobby({mode,onMode,onStart,hasSession,completed,ready,alternateChallenge=false,resume}:LobbyProps){
 const [viewport,carousel]=useEmblaCarousel({align:"start",breakpoints:{"(prefers-reduced-motion: reduce)":{duration:0}}});
 const [selected,setSelected]=useState(0);
 const [restored,setRestored]=useState(false);
 // Start loading the second scene on explicit interest or the beginning of a swipe.
 const [tradeRequested,setTradeRequested]=useState(false);
 const prepareTrade=()=>setTradeRequested(true);
 const [tradeIndependent,setTradeIndependent]=useState(false);
 useEffect(()=>{
  if(!carousel)return;
  const sync=()=>setSelected(carousel.selectedScrollSnap());
  carousel.on("select",sync).on("reInit",sync);
  // Wait for the carousel to measure its slides before restoring a deep link.
  const frame=requestAnimationFrame(()=>{
   const query=new URLSearchParams(location.search);
   if(query.get("scenario")==="trade"){
    carousel.scrollTo(1,true);
    setTradeIndependent(query.get("mode")==="independent");
   }
   sync();
   setRestored(true);
  });
  return ()=>{cancelAnimationFrame(frame);carousel.off("select",sync).off("reInit",sync);};
 },[carousel]);

 const guided=mode==="learning";
 useEffect(()=>{
  if(alternateChallenge&&restored&&ready)rememberCover(selected===1,selected===1?tradeIndependent:!guided);
 },[alternateChallenge,restored,ready,selected,tradeIndependent,guided]);
 const jobCover=<ScenarioHero kind="job" title={guided?"群里转来一份兼职":"面试通过之后"}
  description={guided?<>同学转来一份招聘信息，<span className="scenario-choice">这份兼职值得继续应聘吗？</span></>:"面试结束后，你收到一份入职通知。核实岗位和办理要求，再决定是否继续。"}>
  <div className="scenario-mode-options" onKeyDown={moveChoice} role="group" aria-label="选择练习模式">
   <button type="button" disabled={!ready} aria-pressed={guided} onClick={()=>onMode("learning")}>引导演练</button>
   <button type="button" disabled={!ready} aria-pressed={!guided} onClick={()=>onMode("independent")}>独立挑战</button>
  </div>
  <p className="mode-hint" aria-live="polite">{guided?"有步骤提示，适合第一次演练。":"自主选择核实渠道，提交时说明判断依据。"}</p>
  <div className="scenario-entry-actions">
   <button type="button" className="scenario-cta" disabled={!ready} onClick={onStart}>{hasSession?(completed?"查看本轮复盘":"继续上次情境"):"进入情境"}<ArrowRight size={18} aria-hidden="true"/></button>
   {resume}
  </div>
 </ScenarioHero>;

 return <section className="scenario-lobby">
  {alternateChallenge?<section className="scenario-carousel" aria-label="选择演练情景" aria-roledescription="轮播">
   <div className="scenario-carousel-controls">
    <span aria-hidden="true">选择情景</span>
    <div className="scenario-carousel-options" onKeyDown={moveChoice} role="group" aria-label="演练情景">
     {scenarioNames.map((name,index)=>{const Icon=scenarioIcons[index];return <button key={name} type="button" disabled={!carousel} onFocus={index===1?prepareTrade:undefined} onPointerEnter={index===1?prepareTrade:undefined} aria-pressed={selected===index} onClick={()=>carousel?.scrollTo(index)}><Icon size={17} aria-hidden="true"/>{name}</button>})}
    </div>
    <small className="scenario-carousel-hint">{selected===0?"可以向联系人追问，也能打开附件核实招聘信息。":tradeIndependent?"先看售后记录，再决定怎么回应买家的退款要求。":"可以查看买家发来的截图，和自己的订单对照。"}</small>
   </div>
   <div className="scenario-carousel-viewport" onPointerDown={event=>{if(!(event.target as HTMLElement).closest("button,a"))prepareTrade();}} ref={viewport} tabIndex={0} role="group" aria-label="情景封面，可用左右方向键切换"
    onKeyDown={event=>{
     if(event.target!==event.currentTarget||(event.key!=="ArrowLeft"&&event.key!=="ArrowRight"))return;
     event.preventDefault();
     if(event.key==="ArrowLeft")carousel?.scrollPrev();
     else carousel?.scrollNext();
    }}>
    <div className="scenario-carousel-track">
     <div className="scenario-carousel-slide" role="group" aria-label="求职兼职" aria-hidden={selected!==0} inert={selected!==0}>{jobCover}</div>
     <div className="scenario-carousel-slide" role="group" aria-label="校园二手交易" aria-hidden={selected!==1} inert={selected!==1}>
      <ScenarioHero kind="trade" showPhoto={selected===1||tradeRequested} title={tradeIndependent?refundTitle:"教材现在能交吗？"}
       description={tradeIndependent?"你正在转卖一本二手英语教材。买家取消了交易，问你能不能现在退款。":"你正在转卖一本二手高数教材。买家发来付款截图，问今天能不能拿书。"}
       stepSet={tradeIndependent?"refund":"trade"}>
       <div className="scenario-mode-options" onKeyDown={moveChoice} role="group" aria-label="选择二手交易模式">
        <button type="button" aria-pressed={!tradeIndependent} onClick={()=>setTradeIndependent(false)}>引导演练</button>
        <button type="button" aria-pressed={tradeIndependent} onClick={()=>setTradeIndependent(true)}>独立挑战</button>
       </div>
       <p className="mode-hint" aria-live="polite">{tradeIndependent?"自主核对售后进度，选择退款方式。":"有步骤提示，适合第一次演练。"}</p>
       <div className="scenario-entry-actions"><a className="scenario-cta" href={tradeIndependent?"/simulation/trade?mode=independent":"/simulation/trade"}>进入二手交易<ArrowRight size={18} aria-hidden="true"/></a></div>
      </ScenarioHero>
     </div>
    </div>
   </div>
  </section>:jobCover}
  <section className="scenario-resources" aria-labelledby="scenario-resources-heading">
   <div className="catalog-section-title"><h2 id="scenario-resources-heading">真实案例</h2></div>
   <div className="scenario-related">{["tutor","customer","face"].map(id=>{
    const item=newsCases.find(value=>value.id===id)!;
    return <a key={id} href={item.url} target="_blank" rel="noreferrer"><div><Image unoptimized width={1280} height={720} src={item.poster} alt={item.alt} loading="lazy" referrerPolicy="no-referrer"/></div><h3>{id==="tutor"?"家教中介":id==="customer"?"客服来电":"视频交友"}<ArrowUpRight size={19}/></h3><p>{item.title}</p><small><BookOpen size={14}/>查看原报道 · {item.source}</small></a>;
   })}</div>
  </section>
 </section>;
}
