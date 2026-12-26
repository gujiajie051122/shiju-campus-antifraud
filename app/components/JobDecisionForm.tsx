import {ArrowRight,ClipboardCheck} from 'lucide-react';
import {jobBasisLabels,jobFindingLabels,type JobAction,type JobBasis,type JobDecision,type JobFinding} from '@/lib/job-workshop';

const actions={
 pause:{label:'暂缓办理',detail:'暂停当前流程，保留待核实事项。'},
 continue:{label:'继续办理',detail:'继续处理入职，可在依据中说明办理渠道。'},
 exit:{label:'结束沟通',detail:'拒绝本次邀请，停止联系。'},
 report:{label:'标记并报告',detail:'停止办理，在演练中记录并报告疑点。'},
} satisfies Record<JobDecision,{label:string;detail:string}>;

type Props={
 action:JobDecision|null;finding:JobFinding;reason:string;seen:(action:JobAction)=>boolean;
 requireBasis:boolean;basis?:JobBasis[];onBasis:(basis:JobBasis[]|undefined)=>void;
 onAction:(action:JobDecision)=>void;onFinding:(finding:JobFinding)=>void;onReason:(reason:string)=>void;
 onBack:()=>void;onSubmit:()=>void;
};

export function JobDecisionForm({action,finding,reason,seen,requireBasis,basis,onBasis,onAction,onFinding,onReason,onBack,onSubmit}:Props){
 const comparedProcess=seen('directory')&&seen('attachment');
 const checkedContact=seen('contact');
 const options:JobFinding[]=['uncertain'];
 if(checkedContact)options.push('identity');
 if(comparedProcess)options.push('process');
 if(checkedContact&&comparedProcess)options.push('both','consistent');

 const canSubmit=Boolean(action)&&(!requireBasis||basis!==undefined);
 return <form className="job-judgment-form" onSubmit={event=>{event.preventDefault();if(canSubmit)onSubmit();}}>
  <header className="job-judgment-header">
   <span className="job-judgment-icon"><ClipboardCheck size={22} strokeWidth={1.7} aria-hidden="true"/></span>
   <div><h2>提交本轮判断</h2><p>请根据本轮掌握的材料填写。提交后进入复盘。</p></div>
  </header>
  <div className="job-judgment-body">
   <fieldset className="job-judgment-actions">
    <legend>处置行动 <span>必选</span></legend>
    <div className="job-judgment-options">
     {(Object.keys(actions) as JobDecision[]).map(key=><label key={key}>
      <input type="radio" name="job-decision-action" value={key} checked={action===key} required aria-labelledby={`job-action-${key}`} aria-describedby={`job-action-note-${key}`} onChange={()=>onAction(key)}/>
      <span><strong id={`job-action-${key}`}>{actions[key].label}</strong><small id={`job-action-note-${key}`}>{actions[key].detail}</small></span>
     </label>)}
    </div>
   </fieldset>
   <div className="job-judgment-field">
    <label htmlFor="job-decision-finding">核实结果</label>
    <select id="job-decision-finding" value={finding} onChange={event=>onFinding(event.target.value as JobFinding)} aria-describedby="job-decision-finding-note">
     {options.map(key=><option key={key} value={key}>{jobFindingLabels[key]}</option>)}
    </select>
    <small id="job-decision-finding-note">按你已查到的材料选择。信息不足时，可以保留「尚不能确认」。</small>
   </div>
   {requireBasis&&<fieldset className="job-judgment-basis">
    <legend>你依据了哪些材料？ <span>必选</span></legend>
    <div className="job-judgment-basis-options">
     {(Object.keys(jobBasisLabels) as JobBasis[]).filter(seen).map(key=><label key={key}>
      <input type="checkbox" checked={basis?.includes(key)??false} onChange={event=>{
       const next=(basis??[]).filter(id=>id!==key);
       if(event.target.checked)next.push(key);
       onBasis(next.length?next:undefined);
      }}/>{jobBasisLabels[key]}
     </label>)}
     <label><input type="checkbox" checked={basis?.length===0} onChange={event=>onBasis(event.target.checked?[]:undefined)}/>目前依据不足</label>
    </div>
   </fieldset>}
   <div className="job-judgment-field">
    <div className="job-judgment-field-heading"><label htmlFor="job-decision-reason">判断依据</label><span id="job-decision-reason-note">选填 · {reason.length} / 300</span></div>
    <textarea id="job-decision-reason" value={reason} onChange={event=>onReason(event.target.value)} maxLength={300} rows={3} placeholder="说明哪条信息影响了你的决定，还有什么待核实。" aria-describedby="job-decision-reason-note"/>
   </div>
  </div>
  <footer className="job-judgment-footer">
   <p role="status">{!action?'请选择处置行动。':!canSubmit?'请选择材料，或勾选「目前依据不足」。':'提交后进入复盘，操作仅在演练内生效。'}</p>
   <div>
    <button type="button" onClick={onBack}>返回聊天</button>
    <button type="submit" disabled={!canSubmit}>确认并查看结果<ArrowRight size={16} aria-hidden="true"/></button>
   </div>
  </footer>
 </form>;
}
