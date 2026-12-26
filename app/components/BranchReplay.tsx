"use client";
import {useState} from 'react';
import {GitBranch,RotateCcw} from 'lucide-react';
import {choices,compareBranches,describeBranch,sameCase,type StoryRun} from '@/lib/story-branches';
import styles from './BranchReplay.module.css';

export function BranchReplay({run,original,replay}:{run:StoryRun;original?:StoryRun;replay:(index:number)=>boolean}){
 const [index,setIndex]=useState(0);
 const [issue,setIssue]=useState('');
 const points=choices(run);
 const parent=original&&sameCase(original,run)?original:undefined;
 const pair=parent?[describeBranch(parent),describeBranch(run)]:undefined;
 const from=run.branch?.from;
 const before=pair?.[0],after=pair?.[1];
 const extra=after?.checks.filter(label=>!before?.checks.includes(label))??[];
 const omitted=before?.checks.filter(label=>!after?.checks.includes(label))??[];
 return <section id="branch-replay" tabIndex={-1} style={{scrollMarginTop:90}} className={styles.replay} aria-label="剧情结局对照">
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
   {(extra.length>0||omitted.length>0)&&<p>{extra.length>0?'这次增加了「'+extra.join('、')+'」。':''}{omitted.length>0?'这次跳过了「'+omitted.join('、')+'」。':''}</p>}
  </>}
  {run.branch?.parent&&!parent&&<p>原记录已不可用，仍可从本轮继续尝试。</p>}
  <p>回到所选操作之前，保留当时的对话和材料。再次提交后，可对照两次结果。原记录会保留。{'messages' in run&&run.messages.some(m=>m.hasImage)?'自己上传的图片只保留发送记录。':''}</p>
  <div className={styles.row}>
   <label>回到<select value={index} onChange={e=>setIndex(Number(e.target.value))}>
    {points.map((point,i)=><option key={i} value={i}>{i?points.length-i+' · ':''}{point.label}前</option>)}
   </select></label>
   <button type="button" onClick={()=>{
    try{if(replay(index))return;}catch{/* Preserve the original record. */}
    setIssue('未能开始分支，请检查本地记录和浏览器可用空间。');
   }}><RotateCcw size={16} aria-hidden="true"/>从这里再试</button>
  </div>
  {issue&&<p role="alert">{issue}</p>}
 </section>;
}
