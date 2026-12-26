import {practiceLesson,practiceRows,tracks,type Track} from './coaching-plan.ts';
import {goalsFor,verifiedChange,type Goal} from './review-feedback.ts';
import {isDemoId} from './demo-records.ts';
import {getRefundStatus,hasRefundCode,type TradeRun} from './trade-simulation.ts';
import type {StoryRun} from './story-branches.ts';

type Route='learning'|'interview'|'delivery'|'refund';
const labels:Record<Route,string>={learning:'群内招聘',interview:'入职面试',delivery:'教材交付',refund:'订单退款'};
const route=(r:StoryRun):Route=>'logs' in r?(r.mode==='learning'?'learning':'interview'):(r.scenario??'delivery');
const start=(r:StoryRun)=>Date.parse(('logs' in r?r.logs[0]?.at:r.startedAt)??'');
const end=(r:StoryRun)=>Date.parse(('logs' in r?r.logs.findLast(l=>l.action==='decision')?.at:r.completedAt)??'');
const independent=(r:StoryRun)=>!!r.decision&&!r.branch?.parent&&!isDemoId(r.id)&&end(r)>=start(r);
const firstGap=(r:StoryRun)=>goalsFor(r).find(g=>!g.met);

// A lookup can be repeated on a new case. Judging a result, by contrast,
// requires comparable visible facts. Never infer a change from a hidden status.
function comparable(before:StoryRun,now:StoryRun,goal:Goal){
 if('logs' in before){
  if(!('logs' in now))return false;
  if(before.mode!==now.mode)return false;
  if(goal.id==='install')return now.logs.some(l=>l.action==='attachment');
  return true;
 }
 if('logs' in now)return false;
 if(goal.id==='open')return true;
 if(goal.id==='channel')return hasRefundCode(now);
 if(now.scenario){
  if(!before.afterSaleViewed||!now.afterSaleViewed||getRefundStatus(before)!==getRefundStatus(now))return false;
  if(goal.id==='extra-payment')return !!now.storySteps?.some(s=>s==='paymentTraceOpen'||s==='paymentTraceMatched');
 }else{
  if(!before.orderViewed||!now.orderViewed||before.payment!==now.payment)return false;
  if(goal.id==='meeting'){
   const held=(run:TradeRun)=>run.storySteps?.includes('bookIssueHold')?'book':run.storySteps?.includes('meetingWithdrawn')?'withdrawn':run.meetingProposal?'pending':'';
   return !!held(before)&&held(before)===held(now);
  }
 }
 return true;
}

function answers(r:StoryRun,track:Track,until=Infinity){
 const rows=practiceRows(track,r.reflection?.practice??[]);
 const valid=rows.filter(row=>row.answer&&Date.parse(row.answer.at)>=end(r)&&Date.parse(row.answer.at)<until);
 return {practiced:valid.length,correct:valid.filter(r=>r.correct).length,total:rows.length};
}

export function skillFollowup(run:StoryRun,history:StoryRun[]){
 if(!independent(run))return;
 const previous=history.filter(p=>independent(p)&&p.id!==run.id&&route(p)===route(run)&&end(p)<start(run))
  .sort((a,b)=>end(b)-end(a))[0];
 if(!previous)return;
 const prior=firstGap(previous);
 if(!prior)return;
 const {skill,track}=prior;
 const current=goalsFor(run).find(g=>g.id===prior.id&&g.track===track);
 const status=!current||!comparable(previous,run,prior)?'unverified' as const:
  !current.met?'missed' as const:verifiedChange(run,prior.id)?'verified' as const:'unverified' as const;
 const {correct,practiced}=answers(previous,track,start(run));
 const change=status==='verified'?'这次记录能证实你做到了这一步。':
  status==='missed'?'这次仍需练习这一步。':'本轮条件或依据不足以对照，暂时无法验证。';
 const practice=practiced?'两轮之间你做了本方向 '+practiced+' 道复盘题，答对 '+correct+' 道。':'';
 return {track,skill,status,practiced,correct,previousId:previous.id,note:'上轮目标「'+skill+'」。'+practice+change};
}

function lessonFor(run:StoryRun,track:Track){
 const focus='logs' in run?
  (run.storySteps?.some(s=>s==='taskPaused'||s==='taskPartial')?'task-scope':undefined):
  run.storySteps?.some(s=>s.startsWith('paymentTrace'))?'payment-trace':undefined;
 return practiceLesson(track,focus);
}
function links(run:StoryRun,track:Track){
 const job='logs' in run;
 const query=new URLSearchParams({run:run.id,topic:track});
 const review=(job?'/review?':'/simulation/trade?')+query;
 const lesson=new URLSearchParams({lesson:lessonFor(run,track),fromReview:job?'job':'trade',run:run.id,topic:track});
 if(lessonFor(run,track)!==tracks[track].lesson)lesson.set('reviewLesson',lessonFor(run,track));
 const mode=(job?run.mode!=='learning':!!run.scenario)?'independent':'learning';
 return {review,practice:review+'#review-practice',lesson:'/learn?'+lesson,again:(job?'/simulation':'/simulation/trade')+'?mode='+mode};
}

// Local, read-only projection. A repeated miss is counted once per completed
// case; answering a quiz or replaying a branch never replaces that evidence.
export function skillProfiles(history:StoryRun[]){
 const roots=history.filter(independent).sort((a,b)=>end(b)-end(a));
 return [...new Set(roots.map(route))].flatMap(id=>{
  const recent=roots.filter(r=>route(r)===id).slice(0,5);
  const run=recent[0];
  const follow=skillFollowup(run,recent);
  const gap=firstGap(run);
  const target=gap??follow??goalsFor(run).find(g=>g.id==='compare'||g.id==='read');
  if(!target)return [];
  const track=target.track;
  const repeated=gap?recent.filter(r=>goalsFor(r).some(g=>!g.met&&g.id===gap.id&&g.track===gap.track)).length:0;
  // A goal from the previous review keeps that review's exercises and answers.
  const from=!gap&&follow?recent.find(r=>r.id===follow.previousId)??run:run;
  const result=answers(from,track);
  return [{id,label:labels[id],title:tracks[track].title,lessonId:lessonFor(from,track),skill:target.skill,
   count:recent.length,repeated,follow,gap,...result,links:links(from,track)}];
 });
}
