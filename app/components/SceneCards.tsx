'use client';

import {WorkshopImage} from './WorkshopImage';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertCircle,ArrowUpRight,Bell,FileText,MessageSquareQuote,Scissors,Table2,X} from 'lucide-react';
import {titles,visibleCards,photoFiles,attendance,present,signed,type Material} from '@/lib/scene-materials';
import {jobStoryContract,jobTerms} from '@/lib/job-story';
import {briefFacts,briefTask} from '@/lib/job-materials';
import type {JobRun} from '@/lib/job-workshop';
import type {TradeRun} from '@/lib/trade-simulation';
import './scene-cards.css';

type Run=JobRun|TradeRun;
type Props={
 run:Run;
 message?:{text:string;materials?:Material[]};
 include?:Material[];
 onDocument?:(key:'posting'|'attachment')=>void;
 onReceipt?:()=>void;
};

const url=(name:string)=>'/documents/'+name+'.webp';
const previewUrl=(name:string,width:360|720)=>'/previews/'+name+'-'+width+'.webp';
const imageKeys=(item:Material)=>item==='closing'||item==='pack'?photoFiles.map(p=>p.file):item==='rehearsal'?['rehearsal']:[];
const tables=['sign','dates','hours','spending','credit','other'];

export function SceneCards({run,message,include,onDocument,onReceipt}:Props){
 const [item,select]=useState<Material>();
 const keys=include??(message?visibleCards(run,message):[]);
 if(!keys.length)return null;
 return <div className="scene-cards">
  {keys.map(key=>{
   const images=imageKeys(key);
   const Icon=tables.includes(key)?Table2:FileText;
   function show(){
    if(key==='posting'||key==='attachment')return onDocument?.(key);
    if(key==='code'||key==='receipt')return onReceipt?.();
    select(key);
   }
   return <button className="scene-file" type="button" key={key} onClick={show} aria-haspopup="dialog" aria-label={'查看'+titles[key]}>
    {images.length?<span className="scene-thumbs">{images.map(file=><WorkshopImage key={file} src={previewUrl(file,images.length===1?720:360)} width={144} height={96} alt=""/>)}</span>:<Icon size={20} aria-hidden/>}
    <span>{titles[key]}</span><ArrowUpRight size={16} aria-hidden/>
   </button>;
  })}
  {item&&keys.includes(item)&&createPortal(<Viewer item={item} run={run} close={()=>select(undefined)}/>,document.body)}
 </div>;
}

export function MaterialArchive({run}:{run:Run}){
 const actors='logs' in run?run.logs.filter(m=>m.action==='actor'):run.messages.filter(m=>m.role==='buyer');
 const delivered=actors.flatMap(m=>visibleCards(run,m)).filter(k=>!['posting','attachment','receipt','code'].includes(k));
 if('logs' in run){
  if(run.logs.some(l=>l.action==='actor'&&l.text.includes(titles.brief)))delivered.push('brief');
  if(run.mode==='authorized'&&run.storySteps?.includes('workPackage')){
   delivered.push('pack');
   if(run.storySteps.includes('taskUpdate'))delivered.push('dates');
  }
 }
 if(!delivered.length)return null;
 return <details className="scene-archive"><summary>回看本轮材料 · {new Set(delivered).size} 份</summary>
  <SceneCards run={run} include={[...new Set(delivered)]}/>
 </details>;
}

function Viewer({item,run,close}:{item:Material;run:Run;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const title=useId();
 useEffect(()=>{
  const node=ref.current;
  node?.showModal();
  return ()=>node?.close();
 },[]);
 const source=item==='pack'||item==='dates'?'公开渠道 · 本轮工作资料':'logs' in run?'招聘联系人提供':'买家提供 · 非平台记录';
 return <dialog className="scene-viewer" ref={ref} aria-labelledby={title} onCancel={event=>{event.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
  <header>
   <div className="scene-viewer-title">
    <span className="scene-source-tag">演练材料 · {source}</span>
    <h2 id={title}>{titles[item]}</h2>
   </div>
   <button type="button" onClick={close} aria-label="关闭材料预览"><X size={20}/></button>
  </header>
  <div className="scene-paper"><Content item={item} run={run}/></div>
  <footer className="scene-viewer-foot">
   <span>教学模拟材料 · 仅作本轮信息核对参考</span>
   <button type="button" className="scene-close-btn" onClick={close}>返回聊天</button>
  </footer>
 </dialog>;
}

function Sheet({name,columns,rows}:{name:string;columns:string[];rows:string[][]}){
 return <div className="scene-sheet">
  <div className="scene-sheet-head"><Table2 size={15} aria-hidden/><span>{name}</span></div>
  <div className="scene-sheet-scroll"><table>
   <caption className="scene-sr-only">{name}</caption>
   <thead><tr>{columns.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
   <tbody>{rows.map((row,i)=><tr key={i}>{row.map((value,j)=><td key={j}>{value}</td>)}</tr>)}</tbody>
  </table></div>
 </div>;
}

function Attendance({blank=false}:{blank?:boolean}){
 return <>
  {blank&&<Sheet name="空白模板" columns={['编号','到场','签到','签到时间']} rows={attendance.map(([n])=>[n,'','',''])}/>}
  <Sheet name={blank?'往期填写示例 · 已隐去姓名':'活动签到记录'} columns={['编号','到场','签到','签到时间']} rows={attendance}/>
  <p className="scene-callout"><AlertCircle size={15} aria-hidden/><span>到场 {present} 人 · 签到 {signed} 人。空白时间待核对。</span></p>
 </>;
}

function Pictures(){
 const [focus,setFocus]=useState<number>();
 return <>
  <p className="scene-lead">两份原片保存在不同拍摄人的文件夹里。点照片可以放大或恢复对照。</p>
  <div className="scene-pair">{photoFiles.map((p,i)=><figure className="scene-photo-card" key={p.file} hidden={focus!==undefined&&i!==focus}>
   <button type="button" aria-pressed={focus===i} onClick={()=>setFocus(focus===i?undefined:i)} aria-label={(focus===i?'恢复对照':'放大')+p.view}>
    <WorkshopImage src={focus===i?url(p.file):previewUrl(p.file,720)} loading="eager" width={1536} height={1024} alt={p.alt}/>
   </button>
   <figcaption><b>闭幕式.jpg</b><span>拍摄人 · {p.author}　{p.time}</span><span>{p.view}</span></figcaption>
  </figure>)}</div>
  <small className="scene-footnote">AI 生成的教学照片，拍摄人和时间均为虚构。</small>
 </>;
}

function PosterCard({channel}:{channel:string}){
 return <figure className="scene-poster-frame">
  <figcaption className="scene-poster-channel"><span>{channel}</span><small>群聊转发截图</small></figcaption>
  <div className="scene-poster">
   <div className="scene-poster-inner">
    <span className="scene-poster-badge">校园活动 · 兼职招募</span>
    <strong>活动稿整理</strong>
    <div className="scene-poster-grid">
     <div><span>每周时长</span><b>约 6 小时</b></div>
     <div><span>主要工作</span><b>整理资料 · 协助撰稿</b></div>
    </div>
   </div>
   <div className="scene-poster-cut" aria-hidden="true">
    <span><Scissors size={12}/>底部画面已截断 · 缺少发布主体与核实方式</span>
   </div>
  </div>
 </figure>;
}

function Content({item,run}:{item:Material;run:Run}){
 switch(item){
  case 'sign':return <Attendance blank/>;
  case 'closing':return <Pictures/>;
  case 'rehearsal':return <figure className="scene-photo-card"><WorkshopImage src={url('rehearsal')} loading="eager" width={1536} height={1024} alt="队员持旗排练，指导人员在场边记录"/><figcaption><b>开幕式.jpg</b><span>交接备注 · 彩排，场次待拍摄人确认</span></figcaption><small className="scene-footnote">AI 生成的教学照片</small></figure>;
  case 'pack':return <><Attendance/><h3 className="scene-section-title">公开照片目录</h3><Pictures/></>;
  case 'dates':return <><Sheet name="活动日期核对记录" columns={['文件','文件标注','原始活动表']} rows={[[ '签到汇总表','05 月 16 日','05 月 17 日'],['闭幕式照片目录','05 月 18 日','05 月 17 日']]}/><p className="scene-callout is-warn"><AlertCircle size={15} aria-hidden/><span>两处记录有出入，档案尚未核定。暂时保留原值。</span></p></>;
  case 'terms':{
   if(!('logs' in run))return null;
   const doc=jobStoryContract(run);
   return <article className="scene-memo">
    <header className="scene-memo-head"><span>书面条件说明</span><h3>{doc.title}</h3><p>出具方：{doc.issuer}</p></header>
    <div className="scene-memo-body"><p>{doc.text}</p></div>
    <footer>初始条件说明，排班变更以双方后续确认为准。</footer>
   </article>;
  }
  case 'hours':return <Sheet name="沟通记录 · 未产生实际工时" columns={['项目','约定或待确认事项']} rows={[[ '准备时间','单独登记起止，是否计入待确认'],['工时核对','每次完成后双方核对实际时间'],['报酬',jobTerms.pay],['付款安排',jobTerms.settlement]]}/>;
  case 'agenda':return <Sheet name="资料组碰头会 · 拟议议程" columns={['环节','内容']} rows={[[ '分工','一组整理签到记录，二组核对照片'],['交接','标记缺项，按活动整理文件'],['工时','碰头会未单列计时，不代表已安排值班']]}/>;
  case 'poster':case 'copies':return <>
   <div className="scene-pair">{(item==='copies'?['同学群转发','另一个班群转发']:['同学群转发']).map(s=><PosterCard key={s} channel={s}/>)}</div>
   <p className="scene-callout is-warn"><AlertCircle size={15} aria-hidden/><span>转发图片下方缺失，原帖及首发人不明。</span></p>
  </>;
  case 'draft':return <article className="scene-quote-card">
   <header><span><FileText size={14} aria-hidden/>校运会活动稿 · 待核标题</span></header>
   <blockquote>周五开始</blockquote>
   <p>报名和正式比赛分两天。原稿未写明“开始”指的是哪件事。</p>
  </article>;
  case 'brief':return <article className="scene-memo">
   <header className="scene-memo-head"><span>练习样例 · 无需缴费</span><h3>校运会接力赛 · 标题练习</h3></header>
   <div className="scene-memo-body"><p>{briefFacts}</p><p>{briefTask}</p></div>
  </article>;
  case 'syllabus':return <><Sheet name="上学期课程书单 · 摘记" columns={['课程','教材','学习内容']} rows={[[ '高等数学','高等数学','极限、例题、课后习题']]}/><p className="scene-callout"><AlertCircle size={15} aria-hidden/><span>旧书单没有可核实的版次信息。本学期新版尚未收到。</span></p></>;
  case 'roommate':return <article className="scene-quote-card">
   <header><span><MessageSquareQuote size={14} aria-hidden/>室友托问 · 买家转述</span></header>
   <blockquote>例题旁边有没有写答案？我那本旧习题册能带来对照吗？</blockquote>
   <p>买家转述，未约定室友代领。</p>
  </article>;
  case 'practice':return <><Sheet name="验书时想看的习题页" columns={['检查位置','待确认']} rows={[[ '每章末尾','有没有独立的习题页？'],['答题区','能找到两页没填过的题吗？'],['例题旁','有没有直接写好的答案？']]}/><small className="scene-footnote">买家的验书要求，书况尚未核实。</small></>;
  case 'contents':return <><Sheet name="买家想当面确认的内容" columns={['位置','要核对的问题']} rows={[[ '目录','极限这一章在哪？'],['例题','旁边有没有写答案？'],['练习','习题是否单独分页？答题处还有空白吗？'],['版权页','教材版次是否适用？']]}/><small className="scene-footnote">这是验书清单，实际书况还需看实物。</small></>;
  case 'spending':return <Sheet name="买家个人摘记 · 同额支出" columns={['用途','支出金额']} rows={[[ '大学英语教材','28 元'],['另一笔消费','28 元']]}/>;
  case 'credit':case 'other':return <Sheet name="买家转述 · 消息摘录" columns={['入账提示','来源']} rows={[[ '28 元',item==='credit'?'待核对，无法归到书款':'其他消费，与英语教材无关']]}/>;
  case 'cancel':return <article className="scene-notice-card">
   <header><span><Bell size={14} aria-hidden/>平台订单状态提醒 · 买家转述</span><b>已取消</b></header>
   <div className="scene-notice-body"><strong>大学英语教材</strong><p>订单已取消 · 取消完成</p></div>
   <footer><AlertCircle size={14} aria-hidden/><span>消息只涉及订单取消，没有显示退款金额或到账时间。</span></footer>
  </article>;
 }
}
