import {ChevronDown,FileSearch} from 'lucide-react';
import {catalog,fieldName,type ToolTrace} from '@/lib/workshop-catalog';

import {providerLabel} from '@/lib/provider-labels';
import type {FlowStage} from '@/lib/flow-stream';
import type {TurnReceipt} from './useTurnFlow';

const labels:Partial<Record<FlowStage,string>>={
 planning:'核对上下文',selecting:'选择工具',reading:'查阅材料',image:'识别图片',
 generating:'生成回复',switching:'切换模型',validating:'检查返回内容',local:'本地处理'
};
function TurnPath({receipt}:{receipt?:TurnReceipt}){
 if(!receipt)return null;
 const {events,meta}=receipt;
 const route=meta.attempts?.map(providerLabel).join(' → ')||providerLabel(meta.provider);
 const steps=events.map(step=>labels[step]).filter(Boolean);
 if(meta.engine==='rules'&&!steps.includes('本地处理'))steps.push('本地处理');
 return <>
  {steps.length>0&&<small className="turn-steps">{steps.join(' → ')}</small>}
  {route&&<small>调用顺序　{route}</small>}
  <small>本轮采用{meta.engine==='rules'?'本地结果':'模型结果'}{meta.ms?' · '+(meta.ms<1000?meta.ms+' 毫秒':(meta.ms/1000).toFixed(1)+' 秒'):''}</small>
 </>;
}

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

export function ReplyDetails({receipt}:{receipt?:TurnReceipt}){
 if(!receipt||(!receipt.meta.attempts?.length&&!receipt.events.includes('image')&&receipt.meta.engine==='rules'))return null;
 return <details onToggle={reveal} className="workshop-lookup turn-detail">
  <summary><span>本轮处理记录</span><ChevronDown size={13} aria-hidden="true"/></summary>
  <div className="workshop-lookup-body"><TurnPath receipt={receipt}/>
   {receipt.events.includes('image')&&<small>图片仅用于本轮对话，没有修改平台记录。</small>}
  </div>
 </details>;
}

type Props={
 result:string;
 receipt?:TurnReceipt;
 trace:ToolTrace;
 onDocument?:(kind:'posting'|'attachment')=>void;
 onReceipt?:()=>void;
};
const methods={
 native:'模型工具调用 · Function Calling',
 structured:'模型选择字段 · 结构化查询',
 local:'本地只读查询'
};

export function WorkshopLookup({trace,result,receipt,onDocument,onReceipt}:Props){
 const sources=trace.calls.map(c=>catalog[c.name].label).join('、');
 return <details onToggle={reveal} className="workshop-lookup">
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
   <div className="lookup-snapshot"><strong>当时的答复</strong><span>{result}</span></div>
   <TurnPath receipt={receipt}/>
   <small>查询仅限模拟材料，独立核实和最终判断由你完成。</small>
  </div>
 </details>;
}
