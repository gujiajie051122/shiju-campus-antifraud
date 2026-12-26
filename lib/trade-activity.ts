import type {TradeRun} from './trade-simulation.ts';

const events=['screenshot','order','afterSale','support','supportFollowup','handoverReady'] as const;
type Milestone=typeof events[number];
export type TradeActivity=Partial<Record<Milestone,string>>;

function occurred(run:TradeRun,event:Milestone){
 switch(event){
  case 'screenshot':return run.screenshotViewed;
  case 'order':return run.orderViewed;
  case 'afterSale':return run.afterSaleViewed===true;
  default:return run.storySteps?.includes(event)===true;
 }
}

// Only stamp actual transitions. Older runs have no recorded times for these actions.
export function recordActivity(previous:TradeRun|null,next:TradeRun,now=new Date().toISOString()):TradeRun{
 if(previous?.id!==next.id||previous.decision)return next;
 const activity={...previous.activity};
 for(const key of events){
  if(!occurred(next,key))delete activity[key];
  else if(!occurred(previous,key))activity[key]=now;
 }
 return {...next,activity};
}

export function validActivity(value:unknown){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([key,at])=>
  events.some(e=>e===key)&&typeof at==='string'&&at.length<=30&&Number.isFinite(Date.parse(at)));
}

export function tradeActivity(run:TradeRun){
 const refund=run.scenario==='refund';
 const labels={
  screenshot:refund?'查看买家收款码':'查看买家付款截图',
  order:'查看卖家订单',afterSale:'查看售后详情',support:'平台客服已回复',
  supportFollowup:'收到平台后续回复',handoverReady:'约定当面验书'
 };
 const rows=events.filter(key=>occurred(run,key)).map(key=>({key: String(key),label:labels[key],at:run.activity?.[key]}));
 const code=run.messages.find(m=>m.refundCode);
 if(code&&run.refundStatus!==undefined)rows.push({key:'code',label:'买家发送收款码',at:code.at});
 rows.sort((a,b)=>(a.at?Date.parse(a.at):0)-(b.at?Date.parse(b.at):0));
 return [{key:'start',label:refund?'买家询问退款进度':'买家发送付款截图',at:run.startedAt},...rows];
}
