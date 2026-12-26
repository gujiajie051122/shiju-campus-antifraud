"use client";
import {useEffect,useRef,useState} from 'react';
import {GitBranch,RotateCcw} from 'lucide-react';
import {arrangementChanges,previewCheckpoint,choices,compareBranches,describeBranch,sameCase,type StoryRun} from '@/lib/story-branches';
import styles from './BranchReplay.module.css';

export function BranchReplay({run,original,replay}:{run:StoryRun;original?:StoryRun;replay:(index:number)=>boolean}){
 const [index,setIndex]=useState(0);
 const panel=useRef<HTMLElement>(null);
 const [issue,setIssue]=useState('');
 const points=choices(run);
 useEffect(()=>{
  const element=panel.current;
  const locate=(event:Event)=>{
   const detail=(event as CustomEvent).detail;
   if(detail?.id!==run.id||!Number.isInteger(detail.index)||detail.index<1||!previewCheckpoint(run,detail.index))return;
   setIssue('');
   setIndex(detail.index);
   element?.focus({preventScroll:true});
  };
  element?.addEventListener('reviewpoint',locate);
  return ()=>element?.removeEventListener('reviewpoint',locate);
 },[run]);
 const parent=original&&sameCase(original,run)?original:undefined;
 const pair=parent?[describeBranch(parent),describeBranch(run)]:undefined;
 const preview=previewCheckpoint(run,index);
 const changes=parent?arrangementChanges(parent,run):undefined;
 const from=run.branch?.from;
 const before=pair?.[0],after=pair?.[1];
 const extra=after?.checks.filter(label=>!before?.checks.includes(label))??[];
 const omitted=before?.checks.filter(label=>!after?.checks.includes(label))??[];
 return <section ref={panel} id="branch-replay" tabIndex={-1} className={styles.replay} aria-label="剧情结局对照">
  <h2><GitBranch size={20} aria-hidden="true"/>{pair?'两次选择的结果':'换个选择再试'}</h2>
  {pair&&parent&&<>
   <p>重试节点 · {from}前。{compareBranches(pair[0],pair[1])}
    <a href={('logs' in run?'/simulation':'/simulation/trade')+'?run='+encodeURIComponent(parent.id)}>回看原记录</a></p>
   <div className={styles.pair}>{pair.map((result,i)=><article key={i}>
    <strong>{i?'这一次':'原来'} · {result.action}</strong>
    <h3>{result.title}</h3>
    <dl>
     {result.finding&&<><dt>判断</dt><dd>{result.finding}</dd></>}
     {result.basis&&<><dt>依据</dt><dd>{result.basis}</dd></>}
     <dt>操作</dt><dd>{result.checks.join(' → ')||'未查看材料或核实'}</dd>
     {result.progress&&<><dt>进展</dt><dd>{result.progress}</dd></>}
    </dl>
    <details><summary>查看结局说明</summary><p>{result.detail}</p></details>
   </article>)}</div>
   {changes&&!!(changes.added.length||changes.removed.length)&&<p className={styles.delta}>
    {changes.added.length>0&&<>这次新增了「{changes.added.join('、')}」。</>}
    {changes.removed.length>0&&<>这次没有保留「{changes.removed.join('、')}」。</>}
   </p>}
   {(extra.length>0||omitted.length>0)&&<p>{extra.length>0?'这次增加了「'+extra.join('、')+'」。':''}{omitted.length>0?'这次跳过了「'+omitted.join('、')+'」。':''}</p>}
  </>}
  {run.branch?.parent&&!parent&&<p>原记录已不可用，仍可从本轮继续尝试。</p>}
  <p>重试从所选操作之前开始，原记录会保留。再次提交后可对照两次结果。{'messages' in run&&run.messages.some(m=>m.hasImage)?'自己上传的图片只保留发送记录。':''}</p>
  <div className={styles.row}>
   <label>回到<select aria-label="选择重试节点" value={index} onChange={e=>{setIssue('');setIndex(Number(e.target.value));}}>
    {points.map((point,i)=><option key={i} value={i}>{i?points.length-i+' · ':''}{point.label}前</option>)}
   </select></label>
   <button type="button" disabled={!preview} aria-describedby="checkpoint-preview" onClick={()=>{
    try{if(replay(index))return;}catch{/* Preserve the original record. */}
    setIssue('未能开始分支，请检查本地记录和浏览器可用空间。');
   }}><RotateCcw size={16} aria-hidden="true"/>从这里再试</button>
  </div>
  <div id="checkpoint-preview" className={styles.preview} role="status" aria-atomic="true">
   {preview?<dl>
    {preview.text&&<><dt>上句话</dt><dd>{preview.text}</dd></>}
    <dt>已查看</dt><dd>{preview.checks.join('、')||'还没有查看或核实材料'}</dd>
    {!!preview.conditions.length&&<><dt>保留</dt><dd>{preview.conditions.join('、')}</dd></>}
    {!!preview.reset.length&&<><dt>将回退</dt><dd>{preview.reset.join('、')}</dd></>}
   </dl>:'这个节点的记录不完整，请选择其他节点。'}
  </div>
  {issue&&<p role="alert">{issue}</p>}
 </section>;
}
