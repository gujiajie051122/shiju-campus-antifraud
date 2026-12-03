import {validateContextSelection,type Evidence,type Focus,type ReflectionContext} from './reflection-context.ts';
import {isReflectionRecord,type ReflectionRecord} from './reflection-types.ts';
import {getRefundStatus,paymentLabels,readTradeHistory,refundActions,refundLabels,refundRecords,tradeActions,tradeHistoryKey,tradeOutcome,validTradeDecision,type TradeDecision,type TradeEvidence,type TradePayment,type TradeRefundStatus,type TradeRun} from './trade-simulation.ts';

export type TradeReviewInput={
 scenario:'delivery'|'refund';
 actions:TradeEvidence[];
 orderStatus?:TradePayment;
 refundStatus?:TradeRefundStatus;
 decision:Pick<TradeDecision,'action'|'finding'>;
 selfReport?:{id:'trade-reason';text:string};
};

const evidenceKinds:TradeEvidence[]=['screenshot','order','afterSale'];
const actionLabels={...tradeActions,...refundActions};
const findingLabels={...paymentLabels,...refundLabels};

export function tradeReviewInput(run:TradeRun):TradeReviewInput|null{
 if(!run.decision)return null;
 const {action,finding,reason}=run.decision;
 return {
  scenario:run.scenario??'delivery',
  actions:evidenceKinds.filter(kind=>kind==='screenshot'?run.screenshotViewed:kind==='order'?run.orderViewed:run.afterSaleViewed),
  ...(!run.scenario&&run.orderViewed?{orderStatus:run.payment}:{}),
  ...(run.scenario==='refund'&&run.afterSaleViewed&&run.refundStatus?{refundStatus:run.refundStatus}:{}),
  decision:{action,finding},
  ...(reason.trim()?{selfReport:{id:'trade-reason',text:reason.trim()}}:{}),
 };
}

export function parseTradeReviewInput(value:unknown):TradeReviewInput|null{
 if(!value||typeof value!=='object')return null;
 const v=value as TradeReviewInput;
 if((v.scenario!=='delivery'&&v.scenario!=='refund')||!Array.isArray(v.actions)||v.actions.length>evidenceKinds.length
  ||new Set(v.actions).size!==v.actions.length||v.actions.some(kind=>!evidenceKinds.includes(kind))
  ||(v.actions.includes('afterSale')&&(v.scenario!=='refund'||!v.actions.includes('order'))))return null;
 const scenario=v.scenario==='refund'?'refund':undefined;
 const hasPaymentStatus=!scenario&&v.actions.includes('order');
 if(hasPaymentStatus?(v.orderStatus!=='paid'&&v.orderStatus!=='unpaid'):v.orderStatus!==undefined)return null;
 if(v.refundStatus!==undefined&&(!v.actions.includes('afterSale')||!Object.hasOwn(refundRecords,v.refundStatus)))return null;
 if(!v.decision||!validTradeDecision(scenario,{action:v.decision.action,finding:v.decision.finding,reason:''}))return null;
 const report=v.selfReport;
 if(report!==undefined&&(!report||report.id!=='trade-reason'||typeof report.text!=='string'||!report.text.trim()||report.text.length>300))return null;
 return {
  scenario:v.scenario,actions:evidenceKinds.filter(kind=>v.actions.includes(kind)),
  ...(hasPaymentStatus?{orderStatus:v.orderStatus}:{}),
  ...(v.refundStatus?{refundStatus:v.refundStatus}:{}),
  decision:{action:v.decision.action,finding:v.decision.finding},
  ...(report?{selfReport:{id:'trade-reason',text:report.text.trim()}}:{}),
 };
}

export const tradeReviewBasis=(input:TradeReviewInput)=>JSON.stringify(input);

export function tradeReflectionContext(input:TradeReviewInput):ReflectionContext{
 const refund=input.scenario==='refund';
 const screenshot=input.actions.includes('screenshot');
 const order=input.actions.includes('order');
 const afterSale=input.actions.includes('afterSale');
 const verified=refund?afterSale:order;
 const source=refund?'售后详情':'本人订单';
 const material=refund?'买家收款码':'买家付款截图';
 const payment=input.orderStatus;
 const status=getRefundStatus(input);
 const refundRecord=refundRecords[status];
 const outcome=tradeOutcome({
  scenario:refund?'refund':undefined,decision:{...input.decision,reason:''},
  screenshotViewed:screenshot,orderViewed:order,afterSaleViewed:afterSale||undefined,
  // Delivery feedback uses payment only when the seller's order was viewed.
  payment:payment??(refund?'paid':'unpaid'),
  refundStatus:input.refundStatus,
 });
 const evidence:Evidence[]=[
  {id:'trace',title:'本轮操作摘要',text:verified?`你在提交决定前打开了${source}。`:`提交决定前没有打开${source}。`},
  {id:'decision',title:'你提交的判断',text:`${findingLabels[input.decision.finding]} · ${actionLabels[input.decision.action]}`},
 ];
 if(screenshot)evidence.push({id:'screenshot',title:material,text:refund?'收款码来自买家的聊天附件。它不能说明平台退款进度。':'买家附件显示「支付成功」，只代表截图里的内容。'});
 if(order)evidence.push({id:'order',title:'本人卖家订单',text:refund?'平台订单显示已取消。退款进度需要从售后详情确认。':`本人订单显示「${paymentLabels[payment!]}」。`});
 if(afterSale)evidence.push({id:'afterSale',title:'平台售后详情',text:`售后记录显示「${refundLabels[status]}」，退回方式为「${refundRecord.destination}」。${refundRecord.note}`});
 if(input.selfReport)evidence.push({id:input.selfReport.id,title:'你保存的判断理由',text:input.selfReport.text});
 const judgmentIds=['decision',...input.actions,...(input.selfReport?[input.selfReport.id]:[]),...(!verified?['trace']:[])];
 const candidates:Focus[]=[{id:'choice',title:'你的决定依据是什么？',text:outcome.detail,evidenceIds:judgmentIds,skill:'pause'}];
 if(verified)candidates.push({id:'checked',title:`核对过的${source}`,text:refund?refundRecord.note:`你打开了本人订单，核实显示「${paymentLabels[payment!]}」。这才是交付前判断付款状态的依据。`,evidenceIds:[refund?'afterSale':'order'],skill:'independent'});
 else candidates.push({id:'source',title:`还可以核对${source}`,text:refund?'下次可以从「我卖出的」进入订单，再打开售后详情核对进度。':'下次可以从「我卖出的」打开本人订单，核实付款状态后再决定是否交书。',evidenceIds:['trace',...input.actions],skill:'independent'});
 if(screenshot&&verified)candidates.push({id:'conflict',title:'对照买家材料与平台记录',text:refund?`收款码是买家发来的附件。平台售后显示「${refundLabels[status]}」。${refundRecord.note}`:payment==='unpaid'?'买家截图显示「支付成功」，本人订单仍显示「待付款」。暂缓交付有明确的订单依据。':'两份材料都指向已付款。本人订单提供了独立的付款状态。',evidenceIds:['screenshot',refund?'afterSale':'order'],skill:'independent'});
 return {evidence,candidates,hypotheses:[],usedHints:false};
}

export function persistTradeReflection(storage:Pick<Storage,'getItem'|'setItem'>,id:string,record:ReflectionRecord){
 const runs=readTradeHistory(storage.getItem(tradeHistoryKey));
 const run=runs.find(item=>item.id===id);
 const input=run&&tradeReviewInput(run);
 if(!input||!isReflectionRecord(record)||record.basis!==tradeReviewBasis(input)
  ||!validateContextSelection(record.selection,tradeReflectionContext(input)))throw Error('无效的交易复盘');
 if(run.reflection?.basis===record.basis&&run.reflection.selection.engine==='model'&&record.selection.engine==='rules')return runs;
 const updated=runs.map(item=>item.id===id?{...item,reflection:record}:item);
 storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:updated}));
 return updated;
}
