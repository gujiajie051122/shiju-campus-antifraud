import {ChevronDown,FileSearch} from 'lucide-react';
import {catalog,fieldName,type ToolTrace} from '@/lib/workshop-catalog';

type Props={
 trace:ToolTrace;
 onDocument?:(kind:'posting'|'attachment')=>void;
 onReceipt?:()=>void;
};
const methods={
 native:'智能核对',
 structured:'智能核对',
 local:'资料核对'
};

export function WorkshopLookup({trace,onDocument,onReceipt}:Props){
 const sources=trace.calls.map(c=>catalog[c.name].label).join('、');
 return <details className="workshop-lookup">
  <summary><FileSearch size={15} aria-hidden="true"/><span>查询记录 · {sources}</span><ChevronDown size={14} aria-hidden="true"/></summary>
  <div className="workshop-lookup-body">
   <small>{methods[trace.method]} · 本轮模拟资料</small>
   {trace.calls.map(({name,fields})=>{
    const open=name==='read_job_posting'&&onDocument?()=>onDocument('posting')
     :name==='read_job_notice'&&onDocument?()=>onDocument('attachment')
     :name==='read_buyer_receipt'||name==='read_refund_case'&&fields.includes('attachment')?onReceipt:undefined;
    return <div key={name}>
     <span>{fields.map(f=>fieldName(name,f)).join('、')}</span>
     {open&&<button type="button" onClick={open}>查看{name==='read_refund_case'?'收款信息':catalog[name].label}</button>}
    </div>;
   })}
   <small>只记录查询，不会替你完成核验或作出决定。</small>
  </div>
 </details>;
}
