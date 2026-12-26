import {practiceId} from './practice-id.ts';
import {isJobRun,jobBasisLabels,jobFindingLabels,type JobRun} from './job-workshop.ts';
import {tradeBasisLabels,validTradeRun,tradeOutcome,tradeActions,refundActions,paymentLabels,refundLabels,type TradeRun} from './trade-simulation.ts';
import {feeCondition,conditionNames} from './job-questions.ts';
import {jobOutcome} from './job-outcome.ts';
import {activeConditions,promiseMemory} from './dialogue-promises.ts';
import {episodeResult,pathFor} from './practice-episodes.ts';
import {scheduleLabel} from './job-schedule.ts';
import {meetingLabel} from './story-negotiation.ts';

export type StoryRun=JobRun|TradeRun;
type JobState=Pick<JobRun,'promises'|'episode'|'storySteps'|'schedulePlan'|'scheduleProposal'>;
type TradeState=Pick<TradeRun,'promises'|'episode'|'storySteps'|'activity'|'afterSaleViewed'|'orderViewed'|'screenshotViewed'|'meetingPlan'|'meetingProposal'>;
type Point={length:number;label:string;state:JobState|TradeState};
export type Branch={seed:string;parent?:string;from?:string;points:Point[]};
export const jobActions={pause:'暂缓办理',continue:'继续办理',exit:'结束沟通',report:'标记并报告'};
const evidenceLabels={attachment:'查看附件',directory:'核对岗位目录',contact:'核实联系人',sender:'核对来源',install:'模拟安装',posting:'查看岗位说明',hint:'查看提示'};

// Only keep the mutable scene state. The transcript is already stored once.
// Never checkpoint an in-flight reply, image bytes, reflection or decision.
function stateOf(r:StoryRun){
 const {promises,episode}=r;
 if('logs' in r)return {promises,episode,storySteps:r.storySteps,schedulePlan:r.schedulePlan,scheduleProposal:r.scheduleProposal};
 const {activity,afterSaleViewed,orderViewed,screenshotViewed,meetingPlan,meetingProposal}=r;
 return {promises,episode,storySteps:r.storySteps,activity,afterSaleViewed,orderViewed,screenshotViewed,meetingPlan,meetingProposal};
}
const lengthOf=(r:StoryRun)=>'logs' in r?r.logs.length:r.messages.length;
function transition(old:StoryRun,next:StoryRun){
 const n=lengthOf(old);
 if('logs' in old&&'logs' in next){
  const line=next.logs[n];
  if(line&&line.action!=='actor'&&line.action!=='user'&&line.action!=='decision'&&!old.logs.some(l=>l.action===line.action))return evidenceLabels[line.action];
  if(old.logs.findLast(l=>l.action==='user'||l.action==='actor')?.action==='user')return;
  if(line?.action==='user')return '回复「'+line.text.slice(0,25)+(line.text.length>25?'…':'')+'」';
 }else if('messages' in old&&'messages' in next){
  if(!old.afterSaleViewed&&next.afterSaleViewed)return '查看售后详情';
  if(!old.orderViewed&&next.orderViewed)return '查看本人订单';
  if(!old.screenshotViewed&&next.screenshotViewed)return old.scenario?'查看收款码':'查看付款截图';
  if(old.messages.at(-1)?.role==='seller')return;
  const line=next.messages[n];
  if(line?.role==='seller')return line.hasImage?'发送图片':'回复「'+line.text.slice(0,25)+(line.text.length>25?'…':'')+'」';
 }else return;
 if(next.episode&&!old.episode)return '开启支线对话';
 if(next.episode?.followup&&!old.episode?.followup)return '继续支线对话';
 if(JSON.stringify(old.storySteps)!==JSON.stringify(next.storySteps))return '推进剧情';
}
export function recordPoint<T extends StoryRun>(old:T|null,next:T):T{
 if(!old||next.id!==old.id||old.decision||next.decision)return next;
 const label=transition(old,next);
 if(!label)return next;
 const point={length:lengthOf(old),label,state:stateOf(old)};
 const prior=Array.isArray(old.branch?.points)?old.branch.points:[];
 // Keep opening turns and recent turns. Prefer a point that changed the
 // story, an agreement or a verification over a routine chat exchange.
 const points=[...prior.filter(p=>p&&typeof p.label==='string'&&!!p.state).slice(-12),point];
 if(points.length>12){
  const drop=points.findIndex((p,i)=>i>=2&&i<10&&p.label.startsWith('回复')&&
    JSON.stringify(p.state)===JSON.stringify(points[i+1].state));
  points.splice(drop<0?3:drop,1);
 }
 return {...next,branch:{...old.branch,seed:old.branch?.seed??old.id,points}};
}

function finalPoint(r:StoryRun):Point{
 return {length:'logs' in r?r.logs.filter(l=>l.action!=='decision').length:r.messages.length,label:'提交最终决定',state:stateOf(r)};
}
export function choices(r:StoryRun){
 if(!r.decision)return [];
 return [finalPoint(r),...(Array.isArray(r.branch?.points)?r.branch.points.slice(-12).reverse().filter(p=>p&&typeof p.label==='string'&&p.label.length<64):[])];
}
export function forkRun(r:JobRun,index:number):JobRun;
export function forkRun(r:TradeRun,index:number):TradeRun;
export function forkRun(r:StoryRun,index:number):StoryRun{
 return restoreRun(r,index,practiceId());
}
function restoreRun(r:StoryRun,index:number,id:string):StoryRun{
 const point=choices(r)[index];
 if(!point||!Number.isInteger(point.length)||point.length<1||point.length>finalPoint(r).length||!point.state)throw Error('Invalid checkpoint');
 const prior=Array.isArray(r.branch?.points)?r.branch.points.slice(-12):[];
 const branch={parent:r.id,from:point.label,seed:r.branch?.seed??r.id,points:index?prior.slice(0,prior.indexOf(point)):prior};
 if('logs' in r){
  const {promises,episode,storySteps,schedulePlan,scheduleProposal}=point.state as JobState;
  const run:JobRun={id,branch,version:1,mode:r.mode,storyVersion:r.storyVersion,logs:r.logs.slice(0,point.length),promises,episode,storySteps,schedulePlan,scheduleProposal};
  if(run.logs.some(l=>l.action==='decision')||!isJobRun(run))throw Error('Invalid job checkpoint');
  return run;
 }
 const {promises,episode,storySteps,activity,afterSaleViewed,orderViewed,screenshotViewed,meetingPlan,meetingProposal}=point.state as TradeState;
 const run:TradeRun={id,branch,payment:r.payment,scenario:r.scenario,refundStatus:r.refundStatus,startedAt:r.startedAt,messages:r.messages.slice(0,point.length),
  promises,episode,storySteps,activity,afterSaleViewed,orderViewed,screenshotViewed,meetingPlan,meetingProposal};
 if(!validTradeRun(run))throw Error('Invalid trade checkpoint');
 return run;
}

function branchChecks(r:StoryRun){
 if('logs' in r){
  const checks=r.logs.flatMap(l=>l.action==='actor'||l.action==='user'||l.action==='decision'?[]:[evidenceLabels[l.action]]);
  return [...new Set(checks)];
 }
 const steps=new Set<string>(r.storySteps??[]);
 return [r.screenshotViewed&&(r.scenario?'查看收款码':'查看付款截图'),r.orderViewed&&'查看本人订单',r.afterSaleViewed&&'查看售后详情',steps.has('support')&&'咨询平台客服',steps.has('supportFollowup')&&'查看后续回信'].filter((s):s is string=>!!s);
}
function unresolvedChoices(r:StoryRun){
 const seen=new Set<string>(r.storySteps??[]);
 const notes:string[]=[];
 const fee='logs' in r?feeCondition(r):undefined;
 if(fee)notes.push(conditionNames[fee]);
 if(seen.has('taskPaused'))notes.push('整份资料暂缓');
 if(seen.has('taskPartial'))notes.push('仅整理可核实部分');
 if(seen.has('paymentTraceOpen'))notes.push('同额流水待辨认');
 if(seen.has('paymentTraceOther'))notes.push('自述该流水与本单无关');
 if(seen.has('paymentTraceMatched'))notes.push('自述流水对应本单，未获买家确认');
 return notes;
}
function arrangements(r:StoryRun){
 const steps=new Set<string>(r.storySteps??[]);
 const retained=[...activeConditions(r.promises),...unresolvedChoices(r)];
 const event=episodeResult(pathFor(r),r.episode);
 if(event)retained.push(event.replace(/。$/,''));
 if('logs' in r){
  if(steps.has('schedule'))retained.push('排班 · '+scheduleLabel(r.schedulePlan));
  if(steps.has('confirmedTerms'))retained.push('书面条件已确认');
  if(steps.has('workPackage'))retained.push('已收到首份任务');
  if(r.scheduleProposal)retained.push('改班待确认');
 }else{
  if(steps.has('meetingAgreed'))retained.push('见面 · '+(r.meetingPlan?meetingLabel(r.meetingPlan):'图书馆正门'));
  if(r.meetingProposal)retained.push('改约待确认');
  if(steps.has('bookIssueHold'))retained.push(steps.has('bookIssueClarified')?'已补充书况':'书况待核对');
 }
 return retained;
}
export function arrangementChanges(a:StoryRun,b:StoryRun){
 const left=arrangements(a),right=arrangements(b);
 return {added:right.filter(s=>!left.includes(s)),removed:left.filter(s=>!right.includes(s))};
}
// Use the same validation and prefix as replay. Selecting an option never
// starts a run or reads the hidden payment or recruitment result.
// Verify a preview without creating a branch, changing history or allocating an id.
export function readCheckpoint(r:StoryRun,index:number){
 try{return restoreRun(r,index,r.id);}catch{return undefined;}
}
export function previewCheckpoint(r:StoryRun,index:number){
 try{
  const at=restoreRun(r,index,r.id);
  const message='logs' in at?at.logs.findLast(l=>l.action==='user'||l.action==='actor'):at.messages.at(-1);
  const checks=branchChecks(at);
  const text=message?.text.trim()||'';
  const change=arrangementChanges(at,r);
  return {
   text:text.length>92?text.slice(0,91)+'…':text,
   checks,conditions:arrangements(at),
   reset:[...branchChecks(r).filter(label=>!checks.includes(label)),...change.added]
  };
 }catch{return null;}
}
export function sameCase(a:StoryRun,b:StoryRun){
 if(!a.decision||!b.decision||b.branch?.parent!==a.id||a.id===b.id||(a.branch?.seed??a.id)!==b.branch?.seed)return false;
 return 'logs' in a?'logs' in b&&a.mode===b.mode:'messages' in b&&a.payment===b.payment&&a.scenario===b.scenario&&a.refundStatus===b.refundStatus;
}
export function compareBranches(before:ReturnType<typeof describeBranch>,after:ReturnType<typeof describeBranch>){
 if(before.title!==after.title)return '这次的结局发生了变化。';
 if(before.action!==after.action)return '两次行动不同，最终结论相同。';
 if(before.finding!==after.finding||before.basis!==after.basis)return '判断或依据有变化，最终结论相同。';
 if(before.progress!==after.progress||before.detail!==after.detail||before.checks.join()!==after.checks.join())
  return '处理过程有变化，最终结论相同。';
 return '两次走到了相同的结局。';
}
export function describeBranch(r:StoryRun){
 if(!r.decision)throw Error('Unfinished run');
 const steps=new Set<string>(r.storySteps??[]);
 const details=[promiseMemory(r.promises),episodeResult(pathFor(r),r.episode),...unresolvedChoices(r)];
 if('logs' in r){
  const outcome=jobOutcome(r);
  const checks=branchChecks(r);
  if(steps.has('schedule'))details.push((steps.has('confirmedTerms')?'书面确认':'排班意向')+' · '+scheduleLabel(r.schedulePlan));
  else if(steps.has('scheduleChanged'))details.push('原排班已撤回');
  if(steps.has('workPackage'))details.push('已收到首份任务');
  if(steps.has('publicFollowup'))details.push('已通过公开渠道重新申请');
  return {basis:r.basis?.map(key=>jobBasisLabels[key]).join('、')||(r.basis?'目前依据不足':''),action:jobActions[r.decision],finding:r.mode==='learning'?'':jobFindingLabels[r.finding??'uncertain'],checks,progress:details.filter(Boolean).join(' '),title:outcome.title,detail:outcome.description};
 }
 const outcome=tradeOutcome(r);
 const checks=branchChecks(r);
 if(steps.has('meetingAgreed'))details.push('约定见面 · '+(r.meetingPlan?meetingLabel(r.meetingPlan):'图书馆正门'));
 if(steps.has('meetingWithdrawn'))details.push('交接已暂停');
 if(steps.has('bookIssueHold'))details.push(steps.has('bookIssueClarified')?'已补充书况，仍待验书':'书况待核对');
 return {basis:r.decision.basis?tradeBasisLabels[r.decision.basis]:'',action:{...tradeActions,...refundActions}[r.decision.action],finding:{...paymentLabels,...refundLabels}[r.decision.finding],checks,progress:details.filter(Boolean).join(' '),title:outcome.title,detail:outcome.detail};
}
