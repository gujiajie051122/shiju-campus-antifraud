import {SiteNav} from "./components/SiteNav";
import {ArrowRight,BookOpen,Compass,Home} from "lucide-react";

export default function NotFound(){
 return <div className="status-page">
  <SiteNav active=""/>
  <main className="status-page-main">
   <section className="status-card" aria-labelledby="not-found-heading">
    <span className="status-code">404</span>
    <h1 id="not-found-heading">这个页面暂时找不到了</h1>
    <p>你访问的地址可能已调整或输入有误。可以直接返回识局首页，或继续进入情境模拟与反诈学习中心。</p>
    <div className="status-actions">
     {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Use document navigation because Vinext's Link handler fails in the production build. */}
     <a className="primary" href="/"><Home size={16}/>返回首页</a>
     <a className="secondary" href="/simulation"><Compass size={16}/>进入情境模拟<ArrowRight size={15}/></a>
     <a className="secondary" href="/learn"><BookOpen size={16}/>打开学习中心</a>
    </div>
   </section>
  </main>
 </div>;
}
