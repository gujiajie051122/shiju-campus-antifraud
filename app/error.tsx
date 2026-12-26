"use client";
import {useEffect} from "react";
import {SiteNav} from "./components/SiteNav";
import {Home,RefreshCw,ShieldAlert} from "lucide-react";

export default function ErrorPage({error,reset}:{error:Error&{digest?:string};reset:()=>void}){
 useEffect(()=>{
  console.error("Shiju runtime error:",error.message);
 },[error]);
 return <div className="status-page">
  <SiteNav active=""/>
  <main className="status-page-main">
   <section className="status-card" role="alert" aria-labelledby="error-page-heading">
    <span className="status-code"><ShieldAlert size={18}/>页面加载异常</span>
    <h1 id="error-page-heading">刚才的页面遇到了临时问题</h1>
    <p>你的本地学习与演练记录仍然保存在当前浏览器中，不会被清空。可以点击下方重试，或直接返回首页继续浏览。</p>
    <div className="status-actions">
     <button type="button" className="primary" onClick={reset}><RefreshCw size={16}/>重新加载此页</button>
     {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Use document navigation because Vinext's Link handler fails in the production build. */}
     <a className="secondary" href="/"><Home size={16}/>返回首页</a>
    </div>
   </section>
  </main>
 </div>;
}
