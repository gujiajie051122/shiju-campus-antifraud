import {hasJobStory,jobTerms} from '@/lib/job-story';
import {WorkshopImage} from './WorkshopImage';
import {useRef,useState} from 'react';
import {ChevronRight,FileText,Phone,Search,ShieldCheck} from 'lucide-react';
import {jobStories,type JobLog,type JobRun} from '@/lib/job-workshop';

const views={materials:'资料',verify:'核实信息',history:'聊天记录',guide:'演练说明'} as const;
export type JobDetailsView=keyof typeof views;
export type JobVerification='directory'|'contact'|'sender';
type Props={
 run:JobRun;view:JobDetailsView;avatar:string;onView:(view:JobDetailsView)=>void;
 onVerify:(kind:JobVerification,code?:string)=>boolean;
 onDocument:(kind:'posting'|'attachment')=>void;onInstall:()=>void;
};

function Evidence({record,label}:{record?:JobLog;label:string}){
 if(!record)return null;
 return <details className="job-details-evidence" open>
  <summary>{label} · 本轮已保存</summary>
  <p>{record.text}</p>
 </details>;
}

export function JobConversationDetails({run,view,avatar,onView,onVerify,onDocument,onInstall}:Props){
 const story=jobStories[run.mode];
 const scroll=useRef<HTMLDivElement>(null);
 const [code,setCode]=useState('');
 const [noMatch,setNoMatch]=useState(false);
 const evidence=(action:JobLog['action'])=>run.logs.find(log=>log.action===action);
 return <>
  <header className="job-details-contact">
   <WorkshopImage src={avatar} width={42} height={42} alt=""/>
   <div><strong>{story.name}</strong><span>{story.entry}</span></div>
  </header>
  <nav className="job-details-nav" aria-label="会话详情">
   {(Object.keys(views) as JobDetailsView[]).map(key=><button key={key} type="button" aria-pressed={key===view} onClick={()=>{
    if(key===view)return;
    onView(key);
    scroll.current?.scrollTo(0,0);
   }}>{views[key]}</button>)}
  </nav>
  <div className="job-details-body" tabIndex={0} role="region" aria-label={views[view]} ref={scroll}>
   {view==='materials'&&<>
    <span className="job-details-source">来自 {story.name} 的会话</span>
    <h2>{story.role}</h2>
    <p className="job-details-intro">{story.org}</p>
    <dl className="job-details-facts"><div><dt>岗位编号</dt><dd>{story.code}</dd></div><div><dt>每周工时</dt><dd>约 6 小时</dd></div><div><dt>报酬结算</dt><dd>{hasJobStory(run)?jobTerms.pay+'，'+jobTerms.settlement:'待书面约定'}</dd></div></dl>
    <h3 className="job-details-section-title">会话文件</h3>
    <div className="job-details-files">
     <button type="button" className="job-details-row" data-document="posting" onClick={()=>onDocument('posting')}>
      <span className="job-details-icon"><FileText size={19}/></span><span><strong>岗位说明</strong><small>招聘信息</small></span><span className="job-details-read">{evidence('posting')?'已查看':'查看'}</span><ChevronRight size={16} aria-hidden="true"/>
     </button>
     <button type="button" className="job-details-row" data-document="attachment" onClick={()=>onDocument('attachment')}>
      <span className="job-details-icon job-details-pdf" aria-hidden="true">PDF</span><span><strong>{story.attachment}</strong><small>{story.name} 发送的附件</small></span><span className="job-details-read">{evidence('attachment')?'已查看':'查看'}</span><ChevronRight size={16} aria-hidden="true"/>
     </button>
    </div>
    {(run.mode==='independent'||run.mode==='authorizedConflict')&&evidence('attachment')&&<>
     <button type="button" className="job-app-request" onClick={onInstall}>模拟安装协作助手<ChevronRight size={16}/></button>
     <p className="job-app-request-note">仅记录安装选择，不会下载软件或开启屏幕共享。</p>
    </>}
   </>}
   {view==='verify'&&<>
    <h2>核实信息</h2>
    <p className="job-details-intro">查询结果来自当前情景的模拟资料。</p>
    <section className="job-details-source-group" aria-label="独立公开渠道">
     <h3><ShieldCheck size={17} aria-hidden="true"/>独立公开渠道</h3>
     <div className="job-details-source-card">
      <h4>查询岗位目录</h4>
      <label htmlFor="job-code-query">岗位编号</label>
      <form className="job-details-query" onSubmit={event=>{event.preventDefault();setNoMatch(!onVerify('directory',code));}}>
       <input id="job-code-query" value={code} onChange={event=>{setCode(event.target.value);setNoMatch(false);}} placeholder="输入招聘材料中的编号" autoComplete="off" maxLength={30} aria-invalid={noMatch} aria-describedby={noMatch?'job-code-error':undefined}/>
       <button type="submit" disabled={!code.trim()}><Search size={16} aria-hidden="true"/>查询</button>
      </form>
      {noMatch&&<p id="job-code-error" className="job-details-error" role="status">未找到匹配编号。请对照招聘材料；单次查不到不能确认岗位虚假。</p>}
      <Evidence record={evidence('directory')} label="岗位目录"/>
     </div>
     <div className="job-details-source-card">
      <button type="button" className="job-details-row" onClick={()=>onVerify('contact')}>
       <span className="job-details-icon"><ShieldCheck size={18}/></span><span><strong>工作室公开联系方式</strong><small>核对当前联系人是否获得招聘授权</small></span><ChevronRight size={16} aria-hidden="true"/>
      </button>
      <Evidence record={evidence('contact')} label="联系人授权查询结果"/>
     </div>
    </section>
    <section className="job-details-source-group" aria-label="对方提供的渠道">
     <h3><Phone size={16} aria-hidden="true"/>对方提供的渠道</h3>
     <div className="job-details-source-card">
      <button type="button" className="job-details-row" onClick={()=>onVerify('sender')}>
       <span className="job-details-icon"><Phone size={17}/></span><span><strong>模拟回拨联系人</strong><small>通过对方提供的渠道询问，结果仍来自同一联系人</small></span><ChevronRight size={16} aria-hidden="true"/>
      </button>
      <Evidence record={evidence('sender')} label="模拟回拨结果"/>
     </div>
    </section>
   </>}
   {view==='history'&&<>
    <h2>聊天记录</h2>
    <ol className="job-details-history">
     {run.logs.filter(log=>log.action==='actor'||log.action==='user').map(log=>{
      const own=log.action==='user';
      return <li key={log.id} className={own?'job-details-own':''}>
       <WorkshopImage src={own?'/previews/chat-student-96.webp':avatar} width={34} height={34} alt=""/>
       <div><header><strong>{own?'我':story.name}</strong><time dateTime={log.at}>{new Date(log.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time></header>
        <div className="job-details-message">{log.quote&&<blockquote>{log.quote.name}：{log.quote.text}</blockquote>}<p>{log.text}</p></div>
       </div>
      </li>;
     })}
    </ol>
   </>}
   {view==='guide'&&<>
    <h2>演练说明</h2>
    <ul className="job-details-guide">
     <li>聊天、人物和材料都是教学设定，查询在当前情景内进行。</li>
     <li>自由对话可能发送给已配置的云端模型。请勿输入个人隐私信息。</li>
     <li>准备好后，点「作出决定」提交行动与判断，结束本轮。</li>
     <li>复盘会整理你实际取得的材料和作出的选择，可在「学习记录」回看。</li>
    </ul>
   </>}
  </div>
 </>;
}
