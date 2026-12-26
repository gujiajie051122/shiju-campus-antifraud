import {ChevronDown,FileSearch} from 'lucide-react';
import {catalog,fieldName,type ToolTrace} from '@/lib/workshop-catalog';

// Confine scrolling to the conversation, including when opening an earlier record.
function reveal(event:{currentTarget:HTMLDetailsElement}){
 const detail=event.currentTarget;
 const panel=detail.closest<HTMLElement>('.job-chat-scroll,.trade-messages');
 if(!panel||!detail.open)return;
 const card=detail.getBoundingClientRect(),frame=panel.getBoundingClientRect();
 if(card.bottom>frame.bottom-10){
  panel.scrollTop+=Math.min(card.top-frame.top-10,card.bottom-frame.bottom+10);
 }else if(card.top<frame.top)panel.scrollTop+=card.top-frame.top-10;
}

type Props={
 result:string;
 trace:ToolTrace;
 onDocument?:(kind:'posting'|'attachment')=>void;
 onReceipt?:()=>void;
};
export function WorkshopLookup({trace,result,onDocument,onReceipt}:Props){
 const sources=trace.calls.map(c=>catalog[c.name].label).join('、');
 return <details onToggle={reveal} className="workshop-lookup">
  <summary><FileSearch size={15} aria-hidden="true"/><span>查询记录 · {sources}</span><ChevronDown size={14} aria-hidden="true"/></summary>
  <div className="workshop-lookup-body">
   <small>{trace.method==='local'?'本地查阅':'AI 辅助查阅'} · 本轮模拟资料</small>
   {trace.calls.map(({name,fields})=>{
    const open=name==='read_job_posting'&&onDocument?()=>onDocument('posting')
     :name==='read_job_notice'&&onDocument?()=>onDocument('attachment')
     :name==='read_buyer_receipt'||name==='read_refund_case'&&fields.includes('attachment')?onReceipt:undefined;
    return <div key={name}>
     <span>{fields.map(f=>fieldName(name,f)).join('、')}</span>
     {open&&<button type="button" onClick={open}>查看{name==='read_refund_case'?'收款信息':catalog[name].label}</button>}
    </div>;
   })}
   <div className="lookup-snapshot"><strong>当时的答复</strong><span>{result}</span></div>
   <small>查询仅限模拟材料，独立核实和最终判断由你完成。</small>
  </div>
 </details>;
}
