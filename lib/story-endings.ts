import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
function jobChapterStop(run:JobRun){
 const s=new Set(run.storySteps??[]);
 if(run.mode==='learning')return;
 if(s.has('taskPaused'))return '整份资料已暂缓，原来的排班和书面条件保留。实际工时还要另行确认。';
 if(s.has('taskPartial'))return '只整理能核实的部分，缺项单列。还没有提交整份资料，也没有确认工时。';
 if(s.has('workPackage'))return s.has('taskIssueExplained')?'本轮沟通停在「缺项已提出，原始记录待核对」。可以提交本轮决定并查看复盘；本轮不模拟实际出勤和工资到账。':'本轮沟通停在「条件确认，收到首份任务」。可以继续追问任务细节，或提交本轮决定并查看复盘。';
 if(s.has('availabilitySent'))return run.mode==='authorizedConflict'?'本轮沟通停在「原流程退回核查，公开申请已补充时段」。新申请审核是后续事项，可以提交本轮决定并查看复盘。':'本轮沟通停在「原联系人授权未获支持，公开重新申请待审核」。已提交时段不代表录用，可以提交本轮决定并查看复盘。';
 if(s.has('scheduleChanged')&&!s.has('schedule'))return '本轮沟通停在「原排班已撤回，安排暂停」。可以重新协商，也可以提交本轮决定并查看复盘。';
}
function tradeChapterStop(run:TradeRun){
 const s=new Set(run.storySteps??[]);
 if(run.scenario==='refund'&&s.has('supportFollowup'))return run.refundStatus==='notRequested'?'本轮沟通停在「未生成退款单，售后查询已登记」。平台后续处理不在本轮自动推进，可以提交决定并查看复盘。':'本轮沟通停在「原路退款处理中，买家尚未确认到账」。本轮不模拟支付渠道到账，可以提交决定并查看复盘。';
 if(s.has('handoverReady'))return '本轮沟通停在「已约定当面验书，尚未交书」。可以提交交付、暂缓或结束交易的决定，再查看复盘。';
 if(s.has('meetingWithdrawn'))return '本轮沟通停在「交接已暂停」。可以重新协商，也可以提交决定并查看复盘；付款状态另行保留。';
 if(s.has('supportFollowup'))return run.payment==='unpaid'?'本轮沟通停在「付款记录待核对，交付尚未发生」。可以提交本轮决定并查看复盘。':'本轮沟通停在「付款已核对，尚未交接」。可以协商验书，或提交本轮决定并查看复盘。';
}

// Completed reviews describe the stopping point without asking the student to submit again.
function closedCopy(text:string|undefined,closed:boolean){return closed?text?.replace(/(，)?可以[^。；]*提交[^。；]*(?:。|；)/g,(_,comma)=>comma?'。':''):text;}
export function jobChapterEnding(run:JobRun){return closedCopy(jobChapterStop(run),Boolean(run.decision));}
export function tradeChapterEnding(run:TradeRun){
 const last=closedCopy(tradeChapterStop(run),Boolean(run.decision));
 const steps=run.storySteps??[];
 const trace=steps.includes('paymentTraceOpen')?'同额流水还没对上具体订单。':
  steps.includes('paymentTraceMatched')?'你已说明流水属于本单，对方仍不能据此确认到账。':undefined;
 return [last,trace].filter(Boolean).join('')||undefined;
}
