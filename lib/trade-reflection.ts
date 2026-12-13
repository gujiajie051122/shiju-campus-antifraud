import {validTradeNextEvents} from './story-events.ts';
import {tradeStorySteps,tradeStoryReview,type TradeStoryStep} from './trade-story.ts';
import {validateContextSelection,type Evidence,type Focus,type ReasonFocus,type ReflectionContext} from './reflection-context.ts';
import {isReflectionRecord,type ReflectionRecord} from './reflection-types.ts';
import {getRefundStatus,paymentLabels,readTradeHistory,refundActions,refundLabels,refundRecords,tradeActions,tradeBasisFeedback,tradeBasisLabels,tradeHistoryKey,tradeOutcome,validTradeBasis,validTradeDecision,type TradeDecision,type TradeEvidence,type TradePayment,type TradeRefundStatus,type TradeRun} from './trade-simulation.ts';

export type TradeReviewInput={
 scenario:'delivery'|'refund';
 storySteps?:TradeStoryStep[];
 actions:TradeEvidence[];
 orderStatus?:TradePayment;
 refundStatus?:TradeRefundStatus;
 decision:Pick<TradeDecision,'action'|'finding'|'basis'>;
 selfReport?:{id:'trade-reason';text:string};
};

const evidenceKinds:TradeEvidence[]=['screenshot','order','afterSale'];
const actionLabels={...tradeActions,...refundActions};
const findingLabels={...paymentLabels,...refundLabels};

export function tradeReviewInput(run:TradeRun):TradeReviewInput|null{
 if(!run.decision)return null;
 const {action,finding,basis,reason}=run.decision;
 return {
  scenario:run.scenario??'delivery',
  ...(run.storySteps?.length?{storySteps:run.storySteps}:{}),
  actions:evidenceKinds.filter(kind=>kind==='screenshot'?run.screenshotViewed:kind==='order'?run.orderViewed:run.afterSaleViewed),
  ...(!run.scenario&&run.orderViewed?{orderStatus:run.payment}:{}),
  ...(run.scenario==='refund'&&run.afterSaleViewed&&run.refundStatus?{refundStatus:run.refundStatus}:{}),
  decision:{action,finding,...(basis?{basis}:{})},
  ...(reason.trim()?{selfReport:{id:'trade-reason',text:reason.trim()}}:{}),
 };
}

export function parseTradeReviewInput(value:unknown):TradeReviewInput|null{
 if(!value||typeof value!=='object')return null;
 const v=value as TradeReviewInput;
 if((v.scenario!=='delivery'&&v.scenario!=='refund')||!Array.isArray(v.actions)||v.actions.length>evidenceKinds.length
  ||new Set(v.actions).size!==v.actions.length||v.actions.some(kind=>!evidenceKinds.includes(kind))
  ||(v.actions.includes('afterSale')&&(v.scenario!=='refund'||!v.actions.includes('order'))))return null;
 if(v.storySteps!==undefined&&(!Array.isArray(v.storySteps)||new Set(v.storySteps).size!==v.storySteps.length||v.storySteps.some(step=>!tradeStorySteps.includes(step))||v.storySteps.includes('meetingAgreed')&&!v.storySteps.includes('meetingProposed')||v.storySteps.includes('meetingWithdrawn')&&(v.storySteps.includes('meetingProposed')||v.storySteps.includes('meetingAgreed'))||v.scenario==='refund'&&v.storySteps.some(step=>step!=='support'&&step!=='supportFollowup')||v.storySteps.includes('support')&&!v.actions.includes(v.scenario==='refund'?'afterSale':'order')))return null;
 if(!validTradeNextEvents(v.scenario==='refund'?'refund':undefined,v.orderStatus,v.storySteps??[]))return null;
 const scenario=v.scenario==='refund'?'refund':undefined;
 const hasPaymentStatus=!scenario&&v.actions.includes('order');
 if(hasPaymentStatus?(v.orderStatus!=='paid'&&v.orderStatus!=='unpaid'):v.orderStatus!==undefined)return null;
 if(v.refundStatus!==undefined&&(!v.actions.includes('afterSale')||!Object.hasOwn(refundRecords,v.refundStatus)))return null;
 if(!v.decision||!validTradeDecision(scenario,{action:v.decision.action,finding:v.decision.finding,reason:''}))return null;
 const basis=v.decision.basis;
 if(basis!==undefined&&(scenario||!validTradeBasis(basis,v.actions.includes('screenshot'),v.actions.includes('order'))))return null;
 const report=v.selfReport;
 if(report!==undefined&&(!report||report.id!=='trade-reason'||typeof report.text!=='string'||!report.text.trim()||report.text.length>300))return null;
 return {
  ...(v.storySteps?.length?{storySteps:v.storySteps}:{}),
  scenario:v.scenario,actions:evidenceKinds.filter(kind=>v.actions.includes(kind)),
  ...(hasPaymentStatus?{orderStatus:v.orderStatus}:{}),
  ...(v.refundStatus?{refundStatus:v.refundStatus}:{}),
  decision:{action:v.decision.action,finding:v.decision.finding,...(basis?{basis}:{})},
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
 const basis=input.decision.basis;
 const action=input.decision.action;
 const ended=action==='stop';
 const basisFeedback=basis?tradeBasisFeedback(basis,payment,action):'';
 const evidence:Evidence[]=[
  {id:'trace',title:'本轮操作摘要',text:verified?`你在提交决定前打开了${source}。`:`提交决定前没有打开${source}。`},
  {id:'decision',title:'你提交的判断',text:`${findingLabels[input.decision.finding]} · ${actionLabels[input.decision.action]}${basis?` · 主要依据：${tradeBasisLabels[basis]}`:''}`},
 ];
 if(screenshot)evidence.push({id:'screenshot',title:material,text:refund?'收款码来自买家的聊天附件。它不能说明平台退款进度。':'买家附件显示「支付成功」，只代表截图里的内容。'});
 if(order)evidence.push({id:'order',title:'本人卖家订单',text:refund?'平台订单显示已取消。退款进度需要从售后详情确认。':`本人订单显示「${paymentLabels[payment!]}」。`});
 if(afterSale)evidence.push({id:'afterSale',title:'平台售后详情',text:`售后记录显示「${refundLabels[status]}」，退回方式为「${refundRecord.destination}」。${refundRecord.note}`});
 if(input.selfReport)evidence.push({id:input.selfReport.id,title:'你保存的判断理由',text:input.selfReport.text});
 const journey=tradeStoryReview({scenario:refund?'refund':undefined,payment:payment??'paid',refundStatus:input.refundStatus,storySteps:input.storySteps} as TradeRun);
 if(journey.length)evidence.push({id:'trade-story',title:'沟通与平台后续',text:journey.join('\n')});
 const judgmentIds=['decision',...input.actions,...(input.selfReport?[input.selfReport.id]:[]),...(!verified?['trace']:[])];
 const candidates:Focus[]=[{id:'choice',title:'你的决定依据是什么？',text:basisFeedback?`${outcome.detail} ${basisFeedback}`:outcome.detail,evidenceIds:judgmentIds,skill:'pause'}];
 if(verified)candidates.push({id:'checked',title:`核对过的${source}`,text:refund?refundRecord.note:`你打开了本人订单，核实显示「${paymentLabels[payment!]}」。这才是交付前判断付款状态的依据。`,evidenceIds:[refund?'afterSale':'order'],skill:'independent'});
 else candidates.push({id:'source',title:`还可以核对${source}`,text:refund?'下次可以从「我卖出的」进入订单，再打开售后详情核对进度。':'下次可以从「我卖出的」打开本人订单，核实付款状态后再决定是否交书。',evidenceIds:['trace',...input.actions],skill:'independent'});
 if(screenshot&&verified)candidates.push({id:'conflict',title:'对照买家材料与平台记录',text:refund?`收款码是买家发来的附件。平台售后显示「${refundLabels[status]}」。${refundRecord.note}`:payment==='unpaid'?'买家截图显示「支付成功」，本人订单仍显示「待付款」。这笔订单尚未达到交付条件。':'两份材料都指向已付款。本人订单提供了独立的付款状态。',evidenceIds:['screenshot',refund?'afterSale':'order'],skill:'independent'});
 if(journey.length)candidates.push({id:'story-journey',title:'你的沟通改变了什么？',text:journey.join(' '),evidenceIds:['trade-story'],skill:'pause'});
 const checked=evidence.filter(item=>input.actions.some(action=>action===item.id)).map(item=>item.title).join('、')
  ||'提交前没有查看聊天附件或平台订单。';
 const cited=basis?tradeBasisLabels[basis]:'本轮没有单独勾选材料。';
 const decision=actionLabels[action];
 const orderFact=payment?`你查到本人订单显示「${paymentLabels[payment]}」。`:'本轮未取得本人订单中的付款状态。';
 const platformFact=afterSale?`你查到售后详情显示「${refundLabels[status]}」。`:'本轮未取得平台售后结果。';
 const assessment=refund||!verified?outcome.detail
  :input.decision.finding!=='unknown'&&input.decision.finding!==payment?`${orderFact}你提交的是「${paymentLabels[input.decision.finding as keyof typeof paymentLabels]}」。先修正付款判断，再说明哪份材料支持你的决定。`
  :basis==='screenshot'?`${orderFact}${payment==='unpaid'&&action!=='deliver'?'这支持停止交付。':payment==='unpaid'?'这不支持交付。':'这是判断能否交付的依据。'}你引用的买家截图只能说明对方展示了什么。`
  :basis==='insufficient'?basisFeedback
  :outcome.detail;
 const next=refund?(!afterSale?'从「我卖出的」打开这笔订单的售后详情，核对平台处理进度。'
  :status==='processing'?'保留售后记录，等待平台原路退款。':'从本人订单联系平台客服，核实如何发起售后。')
  :ended&&!order?'下次交易时，先从「我卖出的」打开本人订单核实付款状态。'
  :!order?'从「我卖出的」打开本人订单，核实付款状态后再决定是否交书。'
  :basis==='screenshot'||basis==='insufficient'?'用本人订单中的付款状态写一句判断理由。'
  :ended?'下次交易仍可从本人订单核对付款状态。'
  :payment==='unpaid'?'保留订单记录，等平台显示已付款后再安排交付。':'交接前再确认本人订单中的商品、金额与付款状态。';
 const platformIds=input.actions.filter(action=>action===(refund?'afterSale':'order'));
 const reasonFocuses:ReasonFocus[]=[
  {id:'trade-amount',about:'以金额小、金额大或损失可以接受来推断是否已付款、是否已退款或能否先操作',
   text:refund?`金额大小无法确认退款进度。 ${platformFact}`:`金额大小无法确认付款。 ${orderFact}`,evidenceIds:platformIds},
  {id:'trade-buyer',about:'把买家说法、截图、收款码、熟悉程度或声称系统延迟当作依据',
   text:refund?`买家的消息与收款码来自同一渠道，都无法确认平台退款进度。 ${platformFact}`
    :`买家提供的材料可以用来对照。确认是否已收款要看本人订单。 ${orderFact}`,
   evidenceIds:input.actions.filter(action=>action==='screenshot'||platformIds.includes(action))},
  {id:'trade-platform',about:'主动依据本人订单、平台付款状态或售后退款去向作出判断',
   text:refund?`${platformFact}${afterSale?refundRecord.note:'订单被取消后，还需打开售后详情核对退款状态。'}`
    :`${orderFact}${payment?'这条平台记录可以作为判断依据，写理由时可以直接引用订单状态。':'在平台订单中查到状态后，才能引用它来支持判断。'}`,evidenceIds:platformIds},
  {id:'trade-pressure',about:'因为约好取书时间、对方催促或担心耽误进度而改变交付或退款决定',
   text:refund?'可以先告诉买家你会按平台进度处理。催促本身无法证明是否已经生成退款单。':'可以先和买家商量时间。是否交书仍取决于本人订单显示的付款状态。',evidenceIds:platformIds},
 ];
 return {evidence,candidates,hypotheses:[],usedHints:false,decisionReview:{checked,cited,decision,assessment,next},
  ...(input.selfReport?{reason:{text:input.selfReport.text,focuses:reasonFocuses}}:{})};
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
