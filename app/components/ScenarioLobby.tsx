"use client";

import {useEffect,useState,type ReactNode} from "react";
import useEmblaCarousel from "embla-carousel-react";
import {ArrowLeft,ArrowRight,ArrowUpRight,BookOpen,Clock} from "lucide-react";
import {newsCases} from "@/lib/case-library";
import type {Mode} from "@/lib/scenario";

type LobbyProps={
 mode:Mode;onMode:(mode:Mode)=>void;onStart:()=>void;
 hasSession:boolean;completed:boolean;ready:boolean;alternateChallenge?:boolean;resume?:ReactNode;
};

const scenarioNames=["求职兼职","校园二手交易"];

export function ScenarioLobby({mode,onMode,onStart,hasSession,completed,ready,alternateChallenge=false,resume}:LobbyProps){
 const [viewport,carousel]=useEmblaCarousel({align:"start",breakpoints:{"(prefers-reduced-motion: reduce)":{duration:0}}});
 const [selected,setSelected]=useState(0);
 useEffect(()=>{
  if(!carousel)return;
  const sync=()=>setSelected(carousel.selectedScrollSnap());
  sync();
  carousel.on("select",sync).on("reInit",sync);
  return ()=>{carousel.off("select",sync).off("reInit",sync);};
 },[carousel]);

 const jobCover=<div className="scenario-hero">
  <img src="/design/campus-evening.webp" alt="夜晚宿舍里，一位大学生收到手机消息" width={1536} height={1024} draggable={false}/>
  <div className="scenario-hero-copy">
   <span className="feature-kicker">情境模拟 · 求职兼职</span>
   <h1>这一次，<br/>由你来判断。</h1>
   <p>走进熟悉的校园场景，<br/>处理一份兼职邀请。</p>
   <div className="scenario-name"><h2>{mode==="learning"?"群里转来一份兼职":"面试通过之后"}</h2><span>招聘消息 → 查阅材料 → 自主选择</span></div>
   <span className="feature-meta"><Clock size={17}/>约 8 分钟 · 消息互动与材料核实</span>
   <button className="light-cta" disabled={!ready} onClick={onStart}>{hasSession?(completed?"查看本轮复盘":"继续上次情境"):"进入情境"}<ArrowRight size={22}/></button>
  </div>
  <span className="scenario-disclaimer">情境示意 · 人物与岗位均为虚构</span>
 </div>;

 return <section className="scenario-lobby">
  {alternateChallenge?<section className="scenario-carousel" aria-label="选择演练情景" aria-roledescription="轮播">
   <div className="scenario-carousel-viewport" ref={viewport} tabIndex={0}
    onKeyDown={event=>{
     if(event.target!==event.currentTarget||(event.key!=="ArrowLeft"&&event.key!=="ArrowRight"))return;
     event.preventDefault();
     if(event.key==="ArrowLeft")carousel?.scrollPrev();
     else carousel?.scrollNext();
    }}>
    <div className="scenario-carousel-track">
     <div className="scenario-carousel-slide" role="group" aria-label="求职兼职" aria-hidden={selected!==0} inert={selected!==0}>{jobCover}</div>
     <div className="scenario-carousel-slide" role="group" aria-label="校园二手交易" aria-hidden={selected!==1} inert={selected!==1}>
      <div className="scenario-hero scenario-hero-trade">
       <img src="/design/campus-textbook-trade.webp" alt="大学生在桌前查看手机，旁边放着准备转卖的教材" width={1536} height={1024} draggable={false}/>
       <div className="scenario-hero-copy">
        <span className="feature-kicker">情境模拟 · 校园二手交易</span>
        <h1>教材，<br/>现在能交吗？</h1>
        <p>买家发来了付款截图。<br/>你会用哪份材料作决定？</p>
        <div className="scenario-name"><h2>核对这笔订单</h2><span>付款截图 → 本人订单 → 决定是否交付</span></div>
        <span className="feature-meta"><BookOpen size={17}/>材料对照与独立核实</span>
        <a className="light-cta" href="/simulation/trade">进入二手交易<ArrowRight size={22}/></a>
       </div>
       <span className="scenario-disclaimer">情境示意 · 人物与订单均为虚构</span>
      </div>
     </div>
    </div>
   </div>
   <div className="scenario-carousel-controls">
    <div className="scenario-carousel-options" role="group" aria-label="演练情景">
     {scenarioNames.map((name,index)=><button type="button" key={name} aria-pressed={selected===index} onClick={()=>carousel?.scrollTo(index)}>{name}</button>)}
    </div>
    <div className="scenario-carousel-arrows">
     <button type="button" aria-label="上一个情景" disabled={selected===0} onClick={()=>carousel?.scrollPrev()}><ArrowLeft size={18}/></button>
     <button type="button" aria-label="下一个情景" disabled={selected===scenarioNames.length-1} onClick={()=>carousel?.scrollNext()}><ArrowRight size={18}/></button>
    </div>
   </div>
  </section>:jobCover}
  {selected===0?<div className="scenario-mode-row">
   <div><strong>按你的节奏，开始练习</strong><p>{mode==="learning"?"分步了解群聊兼职邀请，练习查看材料与核实。":"面试后收到入职通知，自主核实再决定。"}{alternateChallenge&&mode==="independent"&&"重新开始时会轮换材料。"}</p>{resume}</div>
   <div className="mode-switch" aria-label="选择练习模式"><button aria-pressed={mode==="learning"} className={mode==="learning"?"selected":""} onClick={()=>onMode("learning")}>引导演练</button><button aria-pressed={mode==="independent"} className={mode==="independent"?"selected":""} onClick={()=>onMode("independent")}>独立挑战</button></div>
  </div>:<div className="scenario-mode-row"><div><strong>两轮对照练习</strong><p>完成一轮后可以再练一次，比较同一张截图和不同的订单状态。</p></div></div>}
  <div className="catalog-section-title"><h2>也了解一下这些场景</h2><span>案例学习 · 更多情境持续完善</span></div>
  <div className="scenario-related">{["tutor","customer","face"].map(id=>{
   const item=newsCases.find(value=>value.id===id)!;
   return <a key={id} href={item.url} target="_blank" rel="noreferrer"><div><img src={item.poster} alt={item.alt} loading="lazy" referrerPolicy="no-referrer"/><span>真实案例</span></div><h3>{id==="tutor"?"家教中介":id==="customer"?"客服来电":"视频交友"}<ArrowUpRight size={19}/></h3><p>{item.title}</p><small><BookOpen size={14}/>查看原报道 · {item.source}</small></a>;
  })}</div>
 </section>;
}
