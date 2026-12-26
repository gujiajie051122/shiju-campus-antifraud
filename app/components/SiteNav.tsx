"use client";
import {BrandLogo} from "./BrandLogo";
export const sections=[{href:"/",label:"首页"},{href:"/learn",label:"学习中心"},{href:"/simulation",label:"情境模拟"},{href:"/review",label:"AI复盘"},{href:"/records",label:"学习记录"}];
export function SiteNav({active}:{active:string}){
 return <header className="site-nav">
  <button type="button" className="skip-to-page" onClick={event=>{
   const main=event.currentTarget.closest("header")?.parentElement?.querySelector("main");
   if(!main)return;
   main.tabIndex=-1;
   main.focus({preventScroll:true});
   main.scrollIntoView({block:"nearest",behavior:"instant"});
  }}>跳到主要内容</button>
  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Use document navigation because Vinext's Link handler fails in the production build. */}
  <a className="site-logo" href="/" aria-label="识局首页"><BrandLogo inverse/><span className="site-tagline">看见套路，练习判断</span></a>
  <nav aria-label="主导航">{sections.map(s=><a key={s.href} href={s.href} aria-current={active===s.href?"page":undefined}>{s.label}</a>)}</nav>
 </header>;
}
