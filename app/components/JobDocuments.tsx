"use client";
import {WorkshopImage} from './WorkshopImage';
import {useState} from 'react';
import {ArrowLeft,ArrowRight,Building2,CalendarClock,Download,FileText,Minus,Plus,Wallet} from 'lucide-react';
import {jobTerms} from '@/lib/job-story';
import documents from '@/lib/job-documents.json';
import {jobDocumentMode,jobStories,type JobMode} from '@/lib/job-workshop';

export function JobPosting({mode,avatar,onClose,backLabel='返回聊天',enhanced=false}:{mode:JobMode;avatar:string;onClose:()=>void;backLabel?:string;enhanced?:boolean}){
 const story=jobStories[mode];
 const guided=mode==='learning';
 return <div className="job-posting-sheet">
  <header className="job-posting-toolbar">
   <span><FileText size={18} aria-hidden="true"/>招聘信息</span>
   <small>教学模拟</small>
  </header>
  <div className="job-posting-content" tabIndex={0} role="region" aria-label="岗位信息正文">
   <header className="job-posting-heading">
    <h2>{story.role}</h2>
    <div className="job-posting-identity">
     <span className="job-posting-org"><Building2 size={17} aria-hidden="true"/>{story.org}</span>
     <span className="job-posting-code">岗位编号 <strong>{story.code}</strong></span>
    </div>
   </header>
   <section className="job-posting-description">
    <h3>工作内容</h3>
    <p>{enhanced?jobTerms.work:guided?'整理公开活动资料，辅助撰写校园活动文案。':'协助归档活动资料，具体任务另行沟通。'}</p>
   </section>
   <div className="job-posting-terms">
    <section>
     <h3><CalendarClock size={17} aria-hidden="true"/>工作安排</h3>
     <dl><div><dt>每周时长</dt><dd>约 6 小时</dd></div><div><dt>{enhanced?'初始工作时段':'工作时段'}</dt><dd>{enhanced?jobTerms.schedule:guided?'协商确定':'入职后确认'}</dd></div></dl>
    </section>
    <section>
     <h3><Wallet size={17} aria-hidden="true"/>报酬与结算</h3>
     <dl><div><dt>报酬单价</dt><dd><span>{enhanced?jobTerms.pay:'未说明'}</span></dd></div><div><dt>结算周期</dt><dd><span>{enhanced?jobTerms.settlement:'未说明'}</span></dd></div></dl>
    </section>
   </div>
  </div>
  <footer className="job-posting-footer">
   <div className="job-posting-sender">
    <WorkshopImage src={avatar} width={34} height={34} alt=""/>
    <div><strong>由 {story.name} 从会话发送</strong><small>岗位及发布方信息可在「核实信息」中查证</small></div>
   </div>
   <button type="button" onClick={onClose}><ArrowLeft size={16} aria-hidden="true"/>{backLabel}</button>
  </footer>
 </div>;
}

export function JobDocumentReader({mode,onClose,backLabel='返回聊天',enhanced=false}:{mode:JobMode;onClose:()=>void;backLabel?:string;enhanced?:boolean}){
 const documentMode=jobDocumentMode(mode);
 const key=enhanced?('story-'+documentMode) as keyof typeof documents:documentMode;
 const doc=documents[key],[zoom,setZoom]=useState(100);
 return <div className="job-pdf-reader"><header className="job-reader-toolbar"><div><FileText size={25}/><div><strong>{doc.file}</strong><small>联系人发来的附件 · 教学模拟</small></div></div><div className="job-reader-controls"><span>1 / 1</span><i/><button aria-label="缩小文档" disabled={zoom<=75} onClick={()=>setZoom(z=>z-25)}><Minus size={16}/></button><output aria-label="文档缩放比例">{zoom}%</output><button aria-label="放大文档" disabled={zoom>=150} onClick={()=>setZoom(z=>z+25)}><Plus size={16}/></button></div><a className="job-reader-download" href={'/documents/job-'+key+'.pdf'} download={doc.file} aria-label="下载PDF"><Download size={20}/><span>下载</span></a></header><div className="job-reader-canvas" role="region" aria-label="附件正文" tabIndex={0}><article className="job-document-page" style={{width:`min(${zoom}%, ${zoom*6.4}px)`,maxWidth:'none',fontSize:14*zoom/100+'px'}}><header><p>{doc.org}</p><small>{doc.code} · {mode==='learning'?'岗前培训说明':'入职办理通知'}</small><h2>{doc.title}</h2></header><div className="job-document-meta"><span>适用岗位：{doc.role}</span><span>联系人员：{doc.contact}</span></div><div className="job-document-sections">{doc.sections.map(([title,text])=><section key={title}><h3>{title}</h3><p>{text}</p></section>)}</div><div className="job-document-sign"><p>{doc.org}</p><p>情境日期：2026年11月17日</p></div><footer><span>识局 · 教学模拟材料｜机构、岗位与人物均为虚构</span><span>— 1 —</span></footer></article></div><footer className="job-reader-footer"><p>材料由当前联系人提供，内容尚待独立核实。</p><button className="job-solid-button" onClick={onClose}>{backLabel}<ArrowRight size={16}/></button></footer></div>;
}
