"use client";
import Image from "next/image";
import {useEffect,useRef,useState} from "react";
import useEmblaCarousel from "embla-carousel-react";
import {ArrowRight,ArrowLeft,ArrowUpRight,X,BookOpen,Pause,Play,Loader2} from "lucide-react";
import {caseLesson,newsCases as cases} from "@/lib/case-library";
import {sections} from "./SiteNav";
import {BrandLogo} from "./BrandLogo";
import {CaseArticle} from "./CaseArticle";

import {CaseVideo,type VideoState} from "./CaseVideo";

export function CaseHome(){
 const [viewport,carousel]=useEmblaCarousel({loop:true}),[thumbViewport,thumbCarousel]=useEmblaCarousel({loop:true,align:"center",duration:24}),[active,setActive]=useState(0),[auto,setAuto]=useState(true),[hover,setHover]=useState(false),[hidden,setHidden]=useState(false),[reduced,setReduced]=useState(false),[railHover,setRailHover]=useState(false),[dragging,setDragging]=useState(false);
 const [preview,setPreview]=useState(false),[videoState,setVideoState]=useState<VideoState>("loading"),[keyboardFocus,setKeyboardFocus]=useState(false);
 const [panel,setPanel]=useState<"case"|"video"|null>(null);
 const [report,setReport]=useState(cases[0]),[reportState,setReportState]=useState<VideoState>("loading");
 const root=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDialogElement>(null);
 const item=cases[active],playing=preview&&videoState==="playing";
 useEffect(()=>{if(!carousel)return;const select=()=>{setActive(carousel.selectedScrollSnap());setPreview(false);setVideoState("loading");setHover(false);};select();carousel.on("select",select);carousel.on("reInit",select);return()=>{carousel.off("select",select);carousel.off("reInit",select);};},[carousel]);
 useEffect(()=>{if(thumbCarousel)thumbCarousel.scrollTo(active,reduced);},[active,thumbCarousel,reduced]);
 useEffect(()=>{
  if(!carousel||!thumbCarousel)return;
  const sync=()=>{const index=thumbCarousel.selectedScrollSnap();if(index!==carousel.selectedScrollSnap())carousel.scrollTo(index);};
  const down=()=>{setAuto(false);setDragging(true);},up=()=>setDragging(false);
  thumbCarousel.on("select",sync);thumbCarousel.on("pointerDown",down);thumbCarousel.on("pointerUp",up);
  carousel.on("pointerDown",down);carousel.on("pointerUp",up);
  return()=>{thumbCarousel.off("select",sync);thumbCarousel.off("pointerDown",down);thumbCarousel.off("pointerUp",up);carousel.off("pointerDown",down);carousel.off("pointerUp",up);};
 },[carousel,thumbCarousel]);
 useEffect(()=>{window.scrollTo({top:0,left:0,behavior:"instant"});},[]);
 useEffect(()=>{const media=window.matchMedia("(prefers-reduced-motion: reduce)");const motion=()=>{setReduced(media.matches);if(media.matches)setAuto(false);};motion();media.addEventListener("change",motion);const visibility=()=>{setHidden(document.hidden);if(document.hidden){setPreview(false);setHover(false);}};document.addEventListener("visibilitychange",visibility);return()=>{media.removeEventListener("change",motion);document.removeEventListener("visibilitychange",visibility);};},[]);
 useEffect(()=>{if(!carousel||!auto||hover||hidden||panel||preview||keyboardFocus||railHover||dragging)return;const timer=setTimeout(()=>carousel.scrollNext(),8500);return()=>clearTimeout(timer);},[carousel,auto,hover,hidden,panel,preview,keyboardFocus,railHover,dragging,active]);
 useEffect(()=>{if(!preview)return;
  if(playing)root.current?.querySelector<HTMLButtonElement>(".case-return")?.focus({preventScroll:true});
 },[playing,preview]);
 useEffect(()=>{
  const modal=dialog.current;
  if(!modal)return;
  if(!panel){modal.close();return;}
  if(!modal.open)modal.showModal();
  modal.querySelector<HTMLButtonElement>(".case-document-close,.case-close")?.focus({preventScroll:true});
 },[panel]);
 useEffect(()=>{if(!panel)return;const html=document.documentElement,body=document.body,previousHtml=html.style.overflow,previousBody=body.style.overflow;html.style.overflow="hidden";body.style.overflow="hidden";return()=>{html.style.overflow=previousHtml;body.style.overflow=previousBody;};},[panel]);
 function trackHover(event:React.PointerEvent<HTMLElement>){
  if(event.pointerType==="mouse")setHover(Boolean((event.target as HTMLElement).closest(".case-copy")));
 }
 function pauseMedia(){root.current?.querySelectorAll("video").forEach(video=>video.pause());}
 function openPanel(value:typeof panel){pauseMedia();setHover(false);setPreview(false);setVideoState("loading");setPanel(value);}
 function closePanel(){pauseMedia();setHover(false);setPreview(false);setPanel(null);}
 function choose(index:number){setAuto(false);pauseMedia();setHover(false);setPreview(false);setVideoState("loading");carousel?.scrollTo(index,reduced);}
 function stopPreview(){
  if(!panel)pauseMedia();
  setPreview(false);setHover(false);
  if(preview)requestAnimationFrame(()=>root.current?.querySelector<HTMLButtonElement>(".case-muted")?.focus({preventScroll:true}));
 }
 function playReport(){setReport(item);setReportState(navigator.onLine?"loading":"error");openPanel("video");}
 return <div ref={root} className="case-home" onClickCapture={e=>{if((e.target as HTMLElement).closest("a[href]")){pauseMedia();setHover(false);setPreview(false);if(panel==="video")setPanel(null);}}}>
  <a className="case-skip" href="#case-heading">跳到案例内容</a>
  <main className={"case-stage"+(playing?" is-playing":"")} aria-label="诈骗案例轮播" aria-roledescription="轮播图" onPointerMove={trackHover} onPointerLeave={()=>setHover(false)} onPointerDownCapture={()=>setKeyboardFocus(false)} onKeyDown={e=>{if(e.key==="Escape"&&preview)stopPreview();}} onFocusCapture={e=>{const target=e.target as HTMLElement;setKeyboardFocus(!target.closest("[data-auto-control]")&&target.matches(":focus-visible"));}} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setKeyboardFocus(false);}}>
   {/* Reuse the thumbnail strip for off-screen neighbours until a case is selected. */}
   <div className="case-viewport" ref={viewport}><div className="case-track">{cases.map((c,i)=><div className={"case-slide"+(c.id==="tutor"?" case-slide-evidence":"")} key={c.id} aria-hidden={i!==active}>{(i===active||Math.abs(i-active)===1||Math.abs(i-active)===cases.length-1)&&<Image unoptimized src={i===active?c.poster:"/previews/case-"+c.id+".webp"} alt={c.alt} width="1280" height="720" fetchPriority={i===active?"high":"low"} loading={i===active?"eager":"lazy"} referrerPolicy="no-referrer"/>}</div>)}</div></div>
   {preview&&videoState!=="error"&&<CaseVideo key={item.id} src={item.video} preview onState={state=>{setVideoState(state);if(state==="paused")setPreview(false);}} onEnd={stopPreview}/>}
   <div className="case-shade"/>
   <header className="case-header" onPointerEnter={()=>setHover(false)}><a className="case-brand" href={sections[0].href} aria-label="识局首页"><BrandLogo inverse/><span>看见套路，练习判断</span></a><nav aria-label="项目功能">{sections.map(s=><a href={s.href} key={s.href} aria-current={s.href==="/"?"page":undefined}>{s.label}</a>)}</nav></header>
   <section className="case-copy" aria-live={auto?"off":"polite"} aria-atomic="true"><span className="case-kicker"><b>{String(active+1).padStart(2,"0")} / {String(cases.length).padStart(2,"0")}</b>{item.type}<span>/</span>{item.name}</span><h1 id="case-heading" tabIndex={-1}><span>{item.line}</span>{item.title}</h1><p>{item.intro}</p><a className="case-source" href={item.url} target="_blank" rel="noreferrer">{item.source} · {item.date}<ArrowUpRight size={13}/></a><div className="case-actions"><button className="case-watch" onClick={playReport}><Play size={18}/>观看案例视频</button><button className="case-read" onClick={()=>openPanel("case")}>查看详情<ArrowUpRight size={17}/></button></div><div className="case-next"><a href="/simulation" className="case-start">进入情境演练<ArrowRight size={18}/></a><a href={caseLesson(item.id)} className="case-study"><BookOpen size={16}/>学习核实方法</a></div></section>
   <div className="case-video-toolbar" onPointerEnter={()=>setHover(false)}>

    {preview&&videoState==="loading"&&<span role="status"><Loader2 size={14} className="spin"/>正在载入原报道…</span>}
    {preview&&videoState==="error"&&<a href={item.url} target="_blank" rel="noreferrer" role="status">视频暂不可用，前往原报道<ArrowUpRight size={14}/></a>}
    {playing&&<><span>静音预览中</span><button onClick={playReport}><Play size={16}/>观看完整视频</button><button className="case-return" onClick={stopPreview} aria-label="返回案例照片"><X size={16}/>返回照片</button></>}
   </div>
   <div className="case-bottom" onPointerEnter={()=>{setHover(false);setRailHover(true);}} onPointerLeave={()=>setRailHover(false)} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();const index=(active+(e.key==="ArrowRight"?1:cases.length-1))%cases.length;choose(index);if((e.target as HTMLElement).closest(".case-thumb-slide"))e.currentTarget.querySelectorAll<HTMLButtonElement>(".case-thumb-slide button")[index]?.focus({preventScroll:true});}}}>
    <div className="case-rail-tools">
     <span>更多案例</span>
     <button className="case-muted" type="button" onClick={()=>{if(preview){stopPreview();return;}setVideoState("loading");setPreview(true);}}><Play size={14}/>{preview?"结束预览":"静音预览"}</button>
     <button className="case-auto" data-auto-control aria-label={auto?"暂停自动轮播":"开始自动轮播"} aria-pressed={auto} onClick={()=>{stopPreview();setAuto(a=>!a);}}>{auto?<Pause size={14}/>:<Play size={14}/>}<span>{auto?"暂停轮播":"开始轮播"}</span></button>
    </div>
    <div className="case-carousel-row"><button className="case-carousel-arrow" aria-label="上一个案例" onClick={()=>choose((active+cases.length-1)%cases.length)}><ArrowLeft size={18}/></button><div className="case-thumbnails" ref={thumbViewport} role="group" aria-label="案例预览，可左右滑动"><div className="case-thumb-track">{cases.map((c,i)=><div className="case-thumb-slide" key={c.id}><button tabIndex={active===i?0:-1} aria-label={"查看"+c.name} aria-pressed={active===i} className={i===active?"selected":""} onClick={()=>choose(i)}><Image unoptimized src={"/previews/case-"+c.id+".webp"} alt="" width="160" height="100" loading="lazy" referrerPolicy="no-referrer"/><span>{c.name}</span></button></div>)}</div></div><button className="case-carousel-arrow" aria-label="下一个案例" onClick={()=>choose((active+1)%cases.length)}><ArrowRight size={18}/></button></div>
   </div>
  </main>
  <footer className="case-footer"><span>识局 · 校园反诈学习与演练</span><span>公开报道供浏览 · 原创情境供练习</span><button onClick={()=>{openPanel("case");requestAnimationFrame(()=>dialog.current?.querySelector<HTMLElement>(".case-original")?.focus());}}>素材来源<ArrowUpRight size={12}/></button></footer>
  <dialog ref={dialog} className={"case-dialog"+(panel==="video"?" case-player-dialog":panel==="case"?" case-article-dialog":"")} aria-labelledby={panel==="case"?"case-article-title":undefined} aria-label={panel==="video"?"观看案例视频":"案例详情"} onCancel={e=>{e.preventDefault();closePanel();}} onClick={e=>{if(e.target===e.currentTarget)closePanel();}}>{panel!=="case"&&<button className="case-close" aria-label="关闭窗口" onClick={closePanel}><X size={21}/></button>}
   {panel==="video"&&<section className="case-player"><header><span>{report.source} · {report.date}</span><h2>{report.line} · {report.title}</h2></header><div className="case-player-screen">{reportState!=="error"&&<CaseVideo key={report.id} src={report.video} poster={report.poster} onState={setReportState} onEnd={()=>setReportState("paused")}/>}{reportState==="error"&&<Image unoptimized src={report.poster} width={1280} height={720} alt="" className="case-player-video"/>}{reportState==="loading"&&<p className="case-player-status" role="status"><Loader2 size={18} className="spin"/>正在载入视频…</p>}{reportState==="error"&&<div className="case-player-error" role="alert"><p>视频暂时无法加载</p><button type="button" onClick={()=>openPanel("case")}>阅读本地案例解读<ArrowRight size={16}/></button></div>}</div><footer><span>{reportState==="error"?"图文解读无需外网":"可使用进度条拖动、调节音量或全屏观看"}</span><a href={report.url} target="_blank" rel="noreferrer">查看原报道<ArrowUpRight size={14}/></a></footer></section>}
   {panel==="case"&&<CaseArticle item={item} onClose={closePanel}/>}
  </dialog>
 </div>;
}
