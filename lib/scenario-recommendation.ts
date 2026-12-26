import {jobOutcome} from './job-outcome.ts';
import {jobBasisFeedback,jobEvidence,jobReviewPlan,type JobRun} from './job-workshop.ts';
import {isDemoId} from './demo-records.ts';
import {reviewFeedback} from './review-feedback.ts';
import {completedScenarioRecords} from './scenario-records.ts';
import {tradeOutcome,type TradeRun} from './trade-simulation.ts';

type Recommendation={title:string;why:string;href:string;action:string};
const jobChallenge='/simulation?mode=independent';
const tradeChallenge='/simulation/trade?mode=independent';

function course(lesson:string,title:string,why:string):Recommendation{
 return {title,why,href:'/learn?lesson='+lesson,action:'阅读相关课程'};
}

function recommendJob(run:JobRun):Recommendation{
 const evidence=jobEvidence(run);
 const outcome=jobOutcome(run);
 const missedBasis=jobBasisFeedback(run);
 if(evidence.complete&&!missedBasis.length&&!outcome.install
  &&(outcome.state==='verified'||outcome.state==='confirmed'||(outcome.state==='stopped'&&run.finding==='consistent'))){
  return run.mode==='learning'
   ?{title:'试一轮求职独立挑战',why:'你已用独立材料核实了招聘信息。下一轮可以自己决定查什么、如何处理。',href:jobChallenge,action:'前往独立挑战'}
   :{title:'换到二手交易练习核实',why:'这轮求职判断已有材料支持，可以把核实方法用到平台订单和退款记录上。',href:tradeChallenge,action:'前往二手交易'};
 }
 if(outcome.install)return course('job-app','复习陌生软件与资料用途','你点开了模拟安装请求。先复习如何核实软件来源和用途。');
 if(evidence.directory&&!evidence.contact)return course('job-channel','复习联系人授权核实','你查过岗位目录，联系人授权还要从工作室公开渠道单独核对。');
 if(missedBasis.length)return course('jobs','把判断对应到具体材料',missedBasis[0]);
 const [practice]=jobReviewPlan(run).practice;
 return course(practice.lesson,practice.title,practice.why);
}

function recommendTrade(run:TradeRun):Recommendation{
 const decision=run.decision!;
 const outcome=tradeOutcome(run);
 if(run.scenario==='refund'){
  if(outcome.code==='refund-verified')return {
   title:'换到求职兼职练习核实',why:'你已根据平台售后记录处理退款。可以再练习岗位、联系人和办理要求的独立核实。',
   href:jobChallenge,action:'前往求职挑战',
  };
  return course('trade-platform','复习平台退款的核实路径',outcome.detail);
 }
 if(run.orderViewed&&decision.finding===run.payment&&(decision.basis===undefined||decision.basis==='order')
  &&(run.payment==='paid'||decision.action!=='deliver')){
  return {
   title:'试一轮二手交易独立挑战',why:'你已能用本人订单判断付款状态。下一轮可以练习从售后详情核实退款进度。',
   href:tradeChallenge,action:'前往独立挑战',
  };
 }
 const why=run.orderViewed&&decision.basis==='screenshot'
  ?'你已经打开本人订单，但提交时引用的是买家截图。再练一次如何辨别付款依据。'
  :run.orderViewed&&decision.basis==='insufficient'
   ?'你已查看本人订单，可以练习把订单状态作为判断依据。'
   :outcome.detail;
 return {title:'练习辨别付款依据',why,href:'/learn?tab=quiz&scope=bank-trade-link-4-2',action:'练这道题'};
}

export function latestScenarioRecommendation(jobs:JobRun[],trades:TradeRun[]):Recommendation|undefined{
 const latest=completedScenarioRecords(jobs,trades).find(row=>!row.run.branch?.parent&&!isDemoId(row.run.id));
 if(!latest)return undefined;
 const gap=reviewFeedback(latest.run,[])?.goal;
 if(gap&&['meeting','extra-payment','hold'].includes(gap.id)){
  return {title:gap.skill,why:gap.observed,href:latest.href+'&topic='+gap.track+'#review-practice',action:'进入针对性练习'};
 }
 return latest.scenario==='job'?recommendJob(latest.run):recommendTrade(latest.run);
}
