import type {Track} from './coaching-plan.ts';
import {knowledgeChunks,retrieveKnowledge} from './knowledge.ts';

// Model-selected topics are allowlisted. The search uses review categories,
// never the user's words, and is evaluated against the local course library.
export function referenceFor(track:Track,independent:boolean,official:boolean){
 const spec={
  identity:independent?['independent-callback','回拨号码是否来自官方渠道']:['job-identity','如何核对招聘主体和岗位来源'],
  fee:['job-fees','兼职要求培训费和保证金'],
  process:official?['job-identity','正规招聘渠道核查岗位信息']:['unknown-app','兼职要求安装陌生应用'],
  receipt:['trade-receipt','二手交易买家付款截图卖家核实到账'],
  handover:['trade-receipt','二手教材确认收款再交书'],
  channel:['trade-refund','取消订单后收款码私下退款'],
  refund:['trade-refund','取消订单与退款到账售后进度']
 }[track];
 const [id,query]=spec;
 const entry=retrieveKnowledge(query).find(r=>r.chunk.id===id)?.chunk??knowledgeChunks.find(c=>c.id===id);
 return entry&&entry.source.url.startsWith('https://')?entry:undefined;
}