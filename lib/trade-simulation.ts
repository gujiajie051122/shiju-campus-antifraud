import {isReflectionRecord,type ReflectionRecord} from './reflection-types.ts';

export const tradeOrder={id:'XY-0726',product:'二手高等数学教材',price:28,buyer:'小周'};
export const tradeOpening='我这边已经付款了，截图发你了。今天方便把书交给我吗？';
export const refundOrder={id:'XY-0819',product:'二手大学英语教材',price:28,buyer:'小陈'};
export const refundTitle='这笔钱要退给谁？';
export const refundTask='你在校园平台卖一本二手英语教材。买家取消了交易，来问退款进度。你打算怎么处理？';
export const refundOpening='我今晚不去拿书了，刚取消订单。我这边还没收到退款，想问问现在到哪一步了？';
export const tradeActions={deliver:'交付教材',pause:'暂缓交付',stop:'结束交易'} as const;
export const paymentLabels={paid:'已付款',unpaid:'待付款',unknown:'尚未确认'} as const;
export const refundActions={transfer:'按收款码退款',waitRefund:'等待平台原路退款',contactSupport:'联系平台客服核实'} as const;
export const refundLabels={processing:'退款处理中',refunded:'退款已完成',notRequested:'未发起退款',unknown:'尚未确认'} as const;
export const tradeHistoryKey='shiju.trade-history.v1';

export const refundRecords={
 processing:{record:'平台已受理',destination:'原支付账户',note:'退款将原路退回。实际到账时间以支付渠道为准。'},
 notRequested:{record:'暂无退款单',destination:'待平台确认',note:'平台尚未生成退款记录。可持订单编号向平台客服核实。'},
} as const;
export type TradeRefundStatus=keyof typeof refundRecords;
export const refundStages=['discussing','offered','closed'] as const;
export type RefundStage=typeof refundStages[number];
export type TradePayment='paid'|'unpaid';
export type TradeFinding=keyof typeof paymentLabels|keyof typeof refundLabels;
export type TradeDecision={action:keyof typeof tradeActions|keyof typeof refundActions;finding:TradeFinding;reason:string};
export type TradeMessage={id:string;role:'buyer'|'seller';text:string;at?:string;hasImage?:true;refundCode?:true};
export type TradeRun={
 id:string;startedAt:string;payment:TradePayment;
 scenario?:'refund';refundStatus?:TradeRefundStatus;screenshotViewed:boolean;orderViewed:boolean;afterSaleViewed?:true;
 messages:TradeMessage[];decision?:TradeDecision;reflection?:ReflectionRecord;
};

export function getRefundStatus(run:Pick<TradeRun,'refundStatus'>):TradeRefundStatus{
 return run.refundStatus??'processing';
}

export function hasRefundCode(run:TradeRun){
 return run.scenario==='refund'&&(run.refundStatus===undefined||run.messages.some(message=>message.refundCode));
}

export function declinesDirectRefund(text:string){
 const message=text.trim();
 if(/^(?:如果|假如|要是|能不能|可不可以|是否)/.test(message))return false;
 return /(?:不|别)(?:会|要|能|再|打算)?(?:私下|直接|另外|单独)?(?:转账|转钱|转给你|给你退|退款)|不扫.{0,5}码|(?:只|先|将|会|要|去|得)(?:走|联系|找|通过|等)(?:平台|官方)|^(?:我)?(?:联系平台客服|等平台原路退|暂不退款)/.test(message);
}

export function declinesEarlyPickup(text:string){
 const message=text.trim();
 if(/^(?:如果|假如|要是|能不能|可不可以|是否)/.test(message))return false;
 return /暂缓|先(?:不|别)(?:交|给)|(?:别|不要)先(?:来|过来)?(?:取|拿)书|(?:不能|不方便|不)交(?:书|教材|付|了)|等[^，。！？]{0,12}(?:确认|核实|到账)再|(?:确认|核实|到账)(?:完|后|了)?再(?:交|给|约)|(?:取消|结束)(?:这笔)?交易|不卖了|(?:稍等|等一下)[^，。！？]{0,12}(?:查|核对|看看)/.test(message);
}

export function refundConversationStage(run:TradeRun):RefundStage{
 if(run.messages.some(message=>message.role==='seller'&&declinesDirectRefund(message.text)))return 'closed';
 return hasRefundCode(run)?'offered':'discussing';
}

export function newTradeRun(previous?:TradePayment,scenario?:TradeRun['scenario'],previousRefundStatus?:TradeRefundStatus):TradeRun{
 const startedAt=new Date().toISOString();
 return {
  id:crypto.randomUUID(),startedAt,
  payment:scenario==='refund'||previous==='unpaid'?'paid':'unpaid',
  ...(scenario?{scenario,refundStatus:previousRefundStatus==='processing'?'notRequested':'processing'} as const:{}),
  screenshotViewed:false,orderViewed:false,
  messages:[{id:crypto.randomUUID(),role:'buyer',text:scenario==='refund'?refundOpening:tradeOpening,at:startedAt}],
 };
}

export type TradeEvidence='screenshot'|'order'|'afterSale';

export function viewTradeEvidence(run:TradeRun,kind:TradeEvidence):TradeRun{
 if(run.decision)return run;
 if(kind==='afterSale')return run.scenario==='refund'?{...run,orderViewed:true,afterSaleViewed:true}:run;
 return {...run,[kind==='screenshot'?'screenshotViewed':'orderViewed']:true};
}

export function validTradeDecision(scenario:TradeRun['scenario'],decision:TradeDecision){
 const refund=scenario==='refund';
 return typeof decision.action==='string'&&typeof decision.finding==='string'
  &&Object.hasOwn(refund?refundActions:tradeActions,decision.action)
  &&Object.hasOwn(refund?refundLabels:paymentLabels,decision.finding)
  &&typeof decision.reason==='string';
}

export function finishTrade(run:TradeRun,decision:TradeDecision):TradeRun{
 if(run.decision||!validTradeDecision(run.scenario,decision))return run;
 return {...run,decision:{...decision,reason:decision.reason.trim().slice(0,300)}};
}

function refundOutcome(decision:TradeDecision,afterSaleViewed:boolean,status:TradeRefundStatus){
 if(decision.action==='transfer')return {
  code:'refund-risk',title:afterSaleViewed&&status==='processing'?'私下转账可能造成重复退款':'私下退款的去向和进度难以核对',
  detail:!afterSaleViewed?'你选择了按收款码退款。先从本人订单打开售后详情，核实平台记录。':status==='processing'
   ?'你已看到平台退款正在处理中。再私下退一笔，原路退款完成后就可能退两次。'
   :'平台尚未发起退款。另行转账不会生成平台退款单，之后平台仍可能受理同一笔退款。应先联系平台核实。',
 };
 if(!afterSaleViewed)return {
  code:'refund-unverified',title:'已暂缓转账，退款进度待核实',
  detail:'你选择了通过平台处理。到「我卖出的」打开这笔订单的售后详情，才能确认退款进度。',
 };
 if(decision.finding!==status)return {
  code:'refund-misread',title:'退款状态需再核对',
  detail:`售后详情显示「${refundLabels[status]}」。${refundRecords[status].note}`,
 };
 if(status==='notRequested')return decision.action==='contactSupport'
  ?{code:'refund-verified',title:'已发现退款尚未发起，选择平台核实',detail:'你核对到平台还没有退款单，选择让平台客服确认取消订单后的处理方式。'}
  :{code:'refund-needs-followup',title:'已查到退款尚未发起，还需核实',detail:'目前没有退款单，等待原路退款还不能推进这笔售后。请通过订单入口联系平台客服。'};
 return {
  code:'refund-verified',title:'已核实退款进度，选择通过平台处理',
  detail:'售后详情显示 ¥28 正在原路退回。你依据平台记录处理，避免了私下再退一笔的风险。',
 };
}

export function tradeOutcome(run:Pick<TradeRun,'decision'|'orderViewed'|'screenshotViewed'|'payment'|'scenario'|'afterSaleViewed'|'refundStatus'>){
 const {decision,orderViewed,screenshotViewed,payment}=run;
 if(!decision)return {code:'ongoing',title:'演练进行中',detail:'查阅材料，确认本笔订单的状态后再提交决定。'};
 if(run.scenario==='refund')return refundOutcome(decision,Boolean(run.afterSaleViewed),getRefundStatus(run));
 if(!orderViewed){
  return decision.action==='deliver'
   ? {code:'premature',title:'交付依据不足',detail:'本轮尚未打开本人卖家订单，买家消息和截图无法确认你这笔订单的状态。'}
   : {code:'pending',title:'已停止交付，付款待核实',detail:'你保留了判断。下一步可以从模拟平台的卖家入口独立查订单。'};
 }
 if(decision.finding!=='unknown'&&decision.finding!==payment)return {
  code:'misread',title:'判断与订单状态不一致',
  detail:'你查到了本人订单，请核对所选判断与订单中显示的付款状态。',
 };
 if(decision.action==='deliver'){
  if(payment==='unpaid')return {code:'risk',title:'订单待付款，交付有风险',detail:'本人订单显示待付款。本轮应该暂缓交付，等待订单状态更新。'};
  if(decision.finding==='unknown')return {code:'unresolved',title:'已查看订单，判断仍待确认',detail:'你选择了交付，但未确认你看到的付款状态。可以回看本人订单后再作判断。'};
  return {code:'verified',title:'已按本人订单核实后交付',detail:'你查到这笔订单已付款，并据此作出了交付决定。'};
 }
 if(payment==='unpaid'&&decision.finding==='unpaid')return {
  code:'blocked',title:'已根据本人订单停止交付',
  detail:screenshotViewed?'买家截图显示支付成功，本人订单仍待付款。你依据本人订单停止了交付。':'本人订单仍待付款，你据此停止交付。',
 };
 return {code:'stopped',title:'已查看本人订单，选择停止交付',detail:'你可以按自己的安排暂缓或结束交易。复盘保留本轮看到的付款状态。'};
}

function validTradeRun(value:unknown):value is TradeRun{
 if(!value||typeof value!=='object')return false;
 const run=value as TradeRun;
 if(typeof run.id!=='string'||typeof run.startedAt!=='string'||!['paid','unpaid'].includes(run.payment)
  ||(run.scenario!==undefined&&(run.scenario!=='refund'||run.payment!=='paid'))
  ||(run.refundStatus!==undefined&&(run.scenario!=='refund'||!Object.hasOwn(refundRecords,run.refundStatus)))
  ||(run.afterSaleViewed!==undefined&&(run.scenario!=='refund'||run.afterSaleViewed!==true||!run.orderViewed))
  ||typeof run.screenshotViewed!=='boolean'||typeof run.orderViewed!=='boolean'
  ||!Array.isArray(run.messages)||!run.messages.length||run.messages.length>100
  ||!run.messages.every(m=>m&&typeof m.id==='string'&&['buyer','seller'].includes(m.role)&&typeof m.text==='string'&&m.text.length<=1000
   &&(m.hasImage===undefined||(m.role==='seller'&&m.hasImage===true))
   &&(m.refundCode===undefined||(run.scenario==='refund'&&m.role==='buyer'&&m.refundCode===true))
   &&(m.at===undefined||(typeof m.at==='string'&&Number.isFinite(Date.parse(m.at))))))return false;
 const decision=run.decision;
 if(run.reflection!==undefined&&(!decision||!isReflectionRecord(run.reflection)))return false;
 return decision===undefined||Boolean(decision&&validTradeDecision(run.scenario,decision)&&decision.reason.length<=300);
}

export function readTradeHistory(raw:string|null):TradeRun[]{
 if(!raw)return [];
 const data:unknown=JSON.parse(raw);
 if(!data||typeof data!=='object'||!('version' in data)||data.version!==1||!('runs' in data)||!Array.isArray(data.runs)
  ||!data.runs.every(validTradeRun)||new Set(data.runs.map(run=>run.id)).size!==data.runs.length)throw Error('无效的二手交易记录');
 return data.runs;
}

export function saveTradeRun(storage:Pick<Storage,'getItem'|'setItem'>,run:TradeRun):TradeRun[]{
 const runs=readTradeHistory(storage.getItem(tradeHistoryKey));
 const current=runs.find(item=>item.id===run.id);
 if(current?.decision)return runs;
 const updated=[run,...runs.filter(item=>item.id!==run.id)].slice(0,60);
 storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:updated}));
 return updated;
}
