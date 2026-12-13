import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
export const jobNextEvents=['applicationReply','availabilitySent','workPackage'] as const;
export type JobNextEvent=typeof jobNextEvents[number];
export function jobNextEventText(run:JobRun,event:JobNextEvent){
 if(event==='workPackage')return '工作室公开渠道 · 首份资料交接（模拟）\n请先整理一份活动签到表，并核对公开照片的文件名。先处理一个资料包，遇到不清楚的字段标出后一起确认。收到任务不等于已经完成工作；实际工时仍需双方逐次确认。';
 if(event==='availabilitySent')return '工作室公开渠道 · 补充材料回执（模拟）\n已收到你可在'+(run.storySteps?.includes('schedule')?'周二18:00–21:00、周六14:00–17:00':'周六14:00–17:00、周日09:00–12:00')+'工作的说明。需重新核对岗位安排，录用和起始日期仍未确定。原联系人给出的确认单与排班不会直接转为新的录用条件。';
 return run.mode==='authorizedConflict'
  ?'工作室公开渠道 · 申请后续（模拟）\n原附件的核验流程已退回核查，请先不用协作助手。若仍希望应聘，请补充可工作的时段，我们再核对安排。此次仅收到申请，尚未重新确认录用。'
  :'工作室公开渠道 · 申请后续（模拟）\n已收到你重新提交的意向。原聊天联系人提供的条件不作为本次录用依据。请补充可工作的时段，我们会重新核对岗位安排，目前尚未确定录用。';
}
export function canAdvanceJobEvent(run:JobRun,event:JobNextEvent){
 const seen=new Set(run.storySteps??[]);
 if(run.decision||run.storyVersion!==2||seen.has(event))return false;
 if(event==='workPackage')return run.mode==='authorized'&&seen.has('confirmedTerms');
 if(run.mode==='authorized'||run.mode==='learning')return false;
 return event==='applicationReply'?seen.has('publicFollowup'):seen.has('applicationReply');
}
export function advanceJobEvent(run:JobRun,event:JobNextEvent):JobRun{
 if(!canAdvanceJobEvent(run,event))return run;
 return {...run,storySteps:[...(run.storySteps??[]),event],logs:[...run.logs,{id:crypto.randomUUID(),at:new Date().toISOString(),action:'directory',text:jobNextEventText(run,event)}]};
}
export const tradeNextEvents=['supportFollowup','handoverReady'] as const;
export type TradeNextEvent=typeof tradeNextEvents[number];
export function tradeNextEventText(run:TradeRun,event:TradeNextEvent){
 if(event==='handoverReady')return '交接安排（模拟）\n双方约定在图书馆正门核对教材版本、缺页和笔记，再决定是否接收。此时尚未交书，也没有自动完成交易；如发现书况不符，仍可暂缓并重新商量。';
 if(run.scenario==='refund')return run.refundStatus==='notRequested'
  ?'平台售后 · 查询后续（模拟）\n售后查询已转交核对原支付记录。当前仍没有退款单，需要等平台确认后续处理。此次登记没有退回钱款，也不等于买家已到账。'
  :'平台售后 · 查询后续（模拟）\n当前退款仍由原支付渠道处理。本次查询已关联原售后单，不另发起一笔退款。处理结果尚未更新，到账情况仍待支付渠道确认。';
 return run.payment==='paid'
  ?'平台客服 · 查询后续（模拟）\n本单仍显示已付款，交付情况尚未确认。双方可继续商量验书和交接；此次查询没有替任何一方确认收货。'
  :'平台客服 · 查询后续（模拟）\n已记录截图与订单状态不一致的查询，待核对本笔支付。当前订单仍待付款，尚不能确定原因。本次查询没有确认买家未支付其他订单，也没有认定对方故意造假。';
}
export function canAdvanceTradeEvent(run:TradeRun,event:TradeNextEvent){
 const seen=new Set(run.storySteps??[]);
 if(run.decision||seen.has(event))return false;
 return event==='supportFollowup'?seen.has('support'):!run.scenario&&run.orderViewed&&run.payment==='paid'&&seen.has('meetingAgreed');
}
export function advanceTradeEvent(run:TradeRun,event:TradeNextEvent):TradeRun{
 if(!canAdvanceTradeEvent(run,event))return run;
 return {...run,storySteps:[...(run.storySteps??[]),event],...(event==='handoverReady'?{messages:[...run.messages,{id:crypto.randomUUID(),at:new Date().toISOString(),role:'buyer' as const,text:'可以，见面先看看版本和书况，有缺页或者笔记不合适再商量。我们约好时间后再出发。'}]}:{})};
}

export function validJobNextEvents(mode:string,steps:readonly string[]){
 const seen=new Set(steps);
 return (!seen.has('applicationReply')||mode!=='authorized'&&mode!=='learning'&&seen.has('publicFollowup'))
  &&(!seen.has('availabilitySent')||seen.has('applicationReply'))
  &&(!seen.has('workPackage')||mode==='authorized'&&seen.has('confirmedTerms'));
}
export function validTradeNextEvents(scenario:string|undefined,payment:string|undefined,steps:readonly string[]){
 const seen=new Set(steps);
 return (!seen.has('supportFollowup')||seen.has('support'))&&(!seen.has('handoverReady')||!scenario&&payment==='paid'&&seen.has('meetingAgreed'));
}
