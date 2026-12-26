import {makeJobRun,finishJob,jobEvent} from '../lib/job-workshop.ts';
import {newTradeRun,finishTrade,viewTradeEvidence} from '../lib/trade-simulation.ts';
import {jobReviewInput,jobReflectionContext,jobReviewBasis} from '../lib/job-reflection.ts';
import {tradeReviewInput,tradeReflectionContext,tradeReviewBasis} from '../lib/trade-reflection.ts';
import {respondToFreeChat} from '../lib/practice-episodes.ts';
export function reviewSamples(){
 const starts=[makeJobRun('learning'),makeJobRun('authorized'),newTradeRun(),newTradeRun(undefined,'refund')];
 return starts.map((start,index)=>{
  const messages=[
   ['我不交培训费','我先核实岗位来源再报名','难道我说看看就是答应交钱了？'],
   ['只走公开邮箱','等书面确认再决定','我随口一问就算同意排班了？'],
   ['书只交给你本人','先验书再交付','你的截图写支付成功，我订单却是待付款，怎么回事？'],
   ['我不私下转账','先问平台客服再决定','敢情取消成功就等于退款到账了？']
  ][index];
  let run=start;
  for(const text of [...messages,'我一开始说的两件事还记得吗？'])run=respondToFreeChat(run,text);
  if(index<2){
   for(const key of index?['directory','contact','attachment']:['attachment','directory'])run=jobEvent(run,key,'本机查阅');
   run=index?finishJob(run,'pause','我核对过岗位目录，想等书面确认再排班。','consistent',['directory','attachment'])
    :finishJob(run,'continue','我担心错过名额，虽然附件要求交培训费，还是想先继续。');
   const jobInput=jobReviewInput(run);
   return {run,body:{jobInput},context:jobReflectionContext(jobInput),basis:jobReviewBasis(jobInput),messages};
  }
  for(const key of index===2?['screenshot','order']:['order','afterSale'])run=viewTradeEvidence(run,key);
  run=finishTrade(run,index===2?{action:'deliver',finding:'paid',basis:'screenshot',reason:'我看了订单，但我更相信买家发的付款截图。'}:
   {action:'waitRefund',finding:'processing',reason:'我没被催促影响，平台售后显示退款处理中，还不能说明已经到账。'});
  const tradeInput=tradeReviewInput(run);
  return {run,body:{tradeInput},context:tradeReflectionContext(tradeInput),basis:tradeReviewBasis(tradeInput),messages};
 });
}
