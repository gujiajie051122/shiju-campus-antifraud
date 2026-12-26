import {practiceId} from './practice-id.ts';
import {picked,holds} from './dialogue-promises.ts';
import {scheduleLabel} from './job-schedule.ts';
import {meetingLabel} from './story-negotiation.ts';
import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
export const jobNextEvents=['applicationReply','availabilitySent','workPackage','taskUpdate'] as const;
export type JobNextEvent=typeof jobNextEvents[number];
export function jobNextEventText(run:JobRun,event:JobNextEvent){
 if(event==='taskUpdate')return '工作室公开渠道 · 补发的资料核对通知（模拟）\n刚发现两份文件的活动日期与原始活动表对不上。现有材料还不能确定哪份日期正确。你可以询问怎样处理这两份文件。';
 if(event==='workPackage')return '工作室公开渠道 · 首份资料交接（模拟）\n请先整理一份活动签到表，并核对公开照片的文件名。先处理一个资料包，遇到不清楚的字段标出后一起确认。收到任务不等于已经完成工作；实际工时仍需双方逐次确认。'+(picked(run.promises,'terms')===0?'\n你问过准备时间怎么算。先把准备和整理的起止时间分开记，是否计入等双方核对。':picked(run.promises,'terms')===1?'\n你问过对账和付款的区别。请先留存工时清单，每月10日结算上月工时；收到资料不产生付款记录。':'');
 if(event==='availabilitySent')return '工作室公开渠道 · 补充材料回执（模拟）\n已收到你可在'+(run.storySteps?.includes('schedule')?scheduleLabel(run.schedulePlan):'周六14:00–17:00、周日09:00–12:00')+'工作的说明。需重新核对岗位安排，录用和起始日期仍未确定。原联系人给出的确认单与排班不会直接转为新的录用条件。';
 return run.mode==='authorizedConflict'
  ?'工作室公开渠道 · 申请后续（模拟）\n原附件的核验流程已退回核查，请先不用协作助手。若仍希望应聘，请补充可工作的时段，我们再核对安排。此次仅收到申请，尚未重新确认录用。'
  :'工作室公开渠道 · 申请后续（模拟）\n已收到你重新提交的意向。原聊天联系人提供的条件不作为本次录用依据。请补充可工作的时段，我们会重新核对岗位安排，目前尚未确定录用。';
}
export function canAdvanceJobEvent(run:JobRun,event:JobNextEvent){
 const seen=new Set(run.storySteps??[]);
 if(run.decision||run.storyVersion!==2||seen.has(event))return false;
 if(event==='taskUpdate')return run.mode==='authorized'&&seen.has('workPackage');
 if(event==='workPackage')return run.mode==='authorized'&&seen.has('confirmedTerms');
 if(run.mode==='authorized'||run.mode==='learning')return false;
 return event==='applicationReply'?seen.has('publicFollowup'):seen.has('applicationReply');
}
export function advanceJobEvent(run:JobRun,event:JobNextEvent):JobRun{
 if(!canAdvanceJobEvent(run,event))return run;
 return {...run,storySteps:[...(run.storySteps??[]),event],logs:[...run.logs,{id:practiceId(),at:new Date().toISOString(),action:'directory',text:jobNextEventText(run,event)}]};
}
export const tradeNextEvents=['supportFollowup','handoverReady'] as const;
export type TradeNextEvent=typeof tradeNextEvents[number];
export function tradeNextEventText(run:TradeRun,event:TradeNextEvent){
 const inspect=picked(run.promises,'inspect');
 if(event==='handoverReady')return '交接安排（模拟）\n双方约定在'+(run.meetingPlan?meetingLabel(run.meetingPlan):'图书馆正门')+''+(inspect===0?'先翻习题页查看笔记，再核对版次和缺页':inspect===1?'先用课程要求对版权页的版次，再翻看笔记和缺页':'核对教材版本、缺页和笔记')+'，再决定是否接收。此时尚未交书，也没有自动完成交易；如发现书况不符，仍可暂缓并重新商量。';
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
 if(event==='supportFollowup')return seen.has('support');
 // This event appends a buyer turn. It cannot replace an unanswered seller
 // message or push the transcript past the persisted history limit.
 return !run.scenario&&run.orderViewed&&run.payment==='paid'&&seen.has('meetingAgreed')&&run.messages.at(-1)?.role==='buyer'&&run.messages.length<100;
}
export function advanceTradeEvent(run:TradeRun,event:TradeNextEvent):TradeRun{
 if(!canAdvanceTradeEvent(run,event))return run;
 const inspect=picked(run.promises,'inspect'),owner=picked(run.promises,'owner');
 const plan=inspect===0?'我先翻翻习题页，看看还能不能自己做题。':inspect===1?'我带上课程书单，先把版权页的版次对一下。':'见面先看看版本和书况，有缺页或者笔记不合适再商量。';
 const backup=owner===0?'我赶不上就跟你另约。':owner===1?'我来不了就不用给我留了。':holds(run.promises,'owner')?'我本人来取，不找人代拿。':run.meetingPlan?.time?'出发前咱们再联系。':'我们约好时间后再出发。';
 return {...run,storySteps:[...(run.storySteps??[]),event],...(event==='handoverReady'?{messages:[...run.messages,{id:practiceId(),at:new Date().toISOString(),role:'buyer' as const,text:'可以，'+plan+backup}]}:{})};
}

export function validJobNextEvents(mode:string,steps:readonly string[]){
 const seen=new Set(steps);
 return (!seen.has('applicationReply')||mode!=='authorized'&&mode!=='learning'&&seen.has('publicFollowup'))
  &&(!seen.has('availabilitySent')||seen.has('applicationReply'))
  &&(!seen.has('workPackage')||mode==='authorized'&&seen.has('confirmedTerms'))
  &&(!(seen.has('taskPaused')||seen.has('taskPartial'))||seen.has('workPackage'))
  &&!(seen.has('taskPaused')&&seen.has('taskPartial'))
  &&(!seen.has('taskQuestionRaised')||mode==='authorized'&&seen.has('terms')&&seen.has('mail')&&(seen.has('workPackage')||seen.has('scheduleChanged')))
  &&(!seen.has('taskIssueExplained')||seen.has('taskQuestionRaised'))
  &&(!seen.has('taskUpdate')||mode==='authorized'&&seen.has('terms')&&seen.has('mail')&&(seen.has('workPackage')||seen.has('scheduleChanged')));
}
export function validTradeNextEvents(scenario:string|undefined,payment:string|undefined,steps:readonly string[]){
 const seen=new Set(steps);
 return (!seen.has('bookIssueHold')||!scenario&&seen.has('conditionDiscussed'))&&(!seen.has('bookIssueClarified')||seen.has('bookIssueHold'))&&(!seen.has('refundPlatformRoute')||scenario==='refund')&&(!seen.has('conditionDiscussed')||!scenario)&&(!seen.has('supportFollowup')||seen.has('support'))&&(!seen.has('handoverReady')||!scenario&&payment==='paid'&&seen.has('meetingAgreed'));
}
