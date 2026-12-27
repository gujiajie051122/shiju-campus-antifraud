"use client";

import {useEffect,useSyncExternalStore,type ReactNode} from 'react';
import {JobWorkshop} from './JobWorkshop';
import {SampleReview} from './SampleReview';
import {useCompletedReviews} from './ReviewRunPicker';
import {SiteNav} from './SiteNav';

const subscribe=(notify:()=>void)=>{
 window.addEventListener('popstate',notify);
 return ()=>window.removeEventListener('popstate',notify);
};

export function ReviewEntry({fallback}:{fallback:ReactNode}){
 const href=useSyncExternalStore(subscribe,()=>window.location.href,()=>null);
 const location=href?new URL(href):null;
 const onReviewPage=Boolean(location&&/^\/review\/?$/.test(location.pathname));
 const requested=location?.searchParams.get('run');
 const sample=onReviewPage&&location?.searchParams.get('sample');
 const {reviews,loaded,error}=useCompletedReviews();
 const latest=loaded&&!error&&onReviewPage&&!requested&&!sample?reviews[0]?.href:undefined;

 useEffect(()=>{
  if(latest)window.location.replace(latest);
 },[latest]);

 if(sample)return <SampleReview key={sample} id={sample} example={location?.searchParams.get("example")==="1"}/>;
 if(requested||(location&&!onReviewPage))return <JobWorkshop reviewOnly={onReviewPage} fallback={fallback}/>;
 if(!loaded||!location||latest)return <ReviewLoading/>;
 if(error)return <div className="job-module"><SiteNav active="/review"/><main className="job-report">
  <h1>暂时无法读取完整复盘记录</h1>
  {reviews[0]&&<p><a href={reviews[0].href}>查看可读取的复盘 · {reviews[0].title}</a></p>}
  <p>可以在学习记录中查看当前浏览器还能读取的记录。</p><a href="/records">打开学习记录</a>
 </main></div>;
 return <>{fallback}</>;
}

function ReviewLoading(){
 return <div className="job-module"><SiteNav active="/review"/><main className="job-report"><p role="status">正在读取演练复盘…</p></main></div>;
}
