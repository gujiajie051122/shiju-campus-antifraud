import {isDemoId} from './demo-records.ts';
import {describeBranch,sameCase,jobActions,type StoryRun} from './story-branches.ts';
import {assessJobFinding} from './job-workshop.ts';
import {hasRefundCode,getRefundStatus} from './trade-simulation.ts';
import {tracks,practiceRows,type Track} from './coaching-plan.ts';
import type {ReflectionRecord} from './reflection-types.ts';
import type {ReflectionContext} from './reflection-context.ts';

export {findMoment as conversationMoment} from './review-moments.ts';

// A projection keeps the same evidence, prior commitments and finding. It never writes a run.
export function alternatives(run:StoryRun){
 if(!run.decision)return [];
 if('logs' in run){
  return (Object.keys(jobActions) as (keyof typeof jobActions)[]).filter(a=>a!==run.decision)
   .map(decision=>describeBranch({...run,decision}));
 }
 const current=run.decision;
 const options=run.scenario==='refund'?['contactSupport','waitRefund',...(hasRefundCode(run)?['transfer' as const]:[])] as const
  :['pause','deliver','stop'] as const;
 return options.filter(action=>action!==current.action)
  .map(action=>describeBranch({...run,decision:{...current,action}}));
}

function checks(r:StoryRun):{label:string;seen:boolean;cited?:boolean}[]{
 if('logs' in r){
  const seen=new Set(r.logs.map(l=>l.action));
  return (['directory','contact','attachment'] as const).map(key=>({
   label:{directory:'岗位目录',contact:'授权名单',attachment:'办理附件'}[key],seen:seen.has(key),cited:r.basis?.includes(key)
  }));
 }
 return r.scenario?[{label:'本人订单',seen:r.orderViewed},{label:'售后详情',seen:!!r.afterSaleViewed}]
  :[{label:'本人订单',seen:r.orderViewed,cited:r.decision?.basis?r.decision.basis==='order':undefined}];
}
const group=(r:StoryRun)=>'logs' in r?(r.mode==='learning'?'guided':'interview'):(r.scenario??'delivery');
const ended=(r:StoryRun)=>Date.parse(('logs' in r?r.logs.at(-1)?.at:r.completedAt)??'');
// Only compare a finding with records the learner actually opened.
function findingCheck(r:StoryRun){
 if('logs' in r){
  const {status}=assessJobFinding(r);
  if(status==='misread')return 'mismatch';
  if(status==='consistent'||status==='conflict')return 'supported';
  return;
 }
 const value=r.decision?.finding;
 if(!value||value==='unknown')return;
 const observed=r.scenario?(r.afterSaleViewed?getRefundStatus(r):undefined):(r.orderViewed?r.payment:undefined);
 if(observed)return observed===value?'supported':'mismatch';
}
function comparisonNote(run:StoryRun,peers:StoryRun[]){
 if(!peers.length)return '';
 const now=findingCheck(run),last=findingCheck(peers[0]);
 const comparable=peers.map(findingCheck).filter(Boolean);
 const misread=comparable.filter(value=>value==='mismatch').length;
 if(now==='supported'&&last==='mismatch')return '上次的判断与查到的材料有出入。这次提交的判断有材料支持，行动是否合适还要另看。';
 if(now==='mismatch'&&last==='supported')return '上次的判断有材料支持，这次却与查到的记录有出入。再对照一次材料里的具体状态。';
 if(now==='mismatch'&&misread&&!run.branch?.parent)return '最近能对照的 '+(comparable.length+1)+' 次判断里，有 '+(misread+1)+' 次和查到的材料有出入。下次先说清记录显示什么，再决定怎么做。';
 if(now==='supported'&&last==='supported')return '连续两次提交的判断都有材料支持。可以继续练习如何把依据用于行动。';
 return '';
}

export function progressFor(run:StoryRun,history:StoryRun[]){
 const retry=!!run.branch?.parent;
 const peers=retry?history.filter(r=>sameCase(r,run)).slice(0,1):history.filter(r=>r.decision&&r.id!==run.id&&!r.branch?.parent&&isDemoId(r.id)===isDemoId(run.id)&&group(r)===group(run)&&ended(r)<ended(run))
   .sort((a,b)=>ended(b)-ended(a)).slice(0,4);
 const prior=peers.map(checks);
 const rows=checks(run).map((c,i)=>{
  const before=prior[0]?.[i];
  const missed=prior.filter(items=>!items[i].seen).length+Number(!c.seen);
  const delta=!before?'':before.seen!==c.seen?(c.seen?'本轮补查':'本轮漏查'):
   c.seen&&before.cited!==undefined&&c.cited!==undefined&&before.cited!==c.cited?(c.cited?'本轮补引':'本轮未引用'):'与上次相同';
  return {...c,delta,missed};
 });
 const repeated=rows.filter(c=>!c.seen&&c.missed>=2&&!retry);
 const priorAnswers=peers[0]?.reflection?.practice??[];
 const start=Date.parse(('logs' in run?run.logs[0]?.at:run.startedAt)??'');
 const previous=peers[0];
 const practiced=!previous||retry?[]:Object.keys(tracks).flatMap(id=>practiceRows(id as Track,priorAnswers)).filter(r=>r.answer&&Date.parse(r.answer.at)>=ended(previous)&&Date.parse(r.answer.at)<start);
 return {rows,retry,count:peers.length,repeated,practiced:practiced.length,note:comparisonNote(run,peers.filter(p=>'logs' in run?'logs' in p&&p.mode===run.mode:'messages' in p&&(run.scenario?run.afterSaleViewed&&p.afterSaleViewed&&getRefundStatus(p)===getRefundStatus(run):run.orderViewed&&p.orderViewed&&p.payment===run.payment)))};
}

export function saveAnswer(saved:ReflectionRecord|undefined,basis:string,context:ReflectionContext,track:Track,id:string,choice:number):ReflectionRecord|undefined{
 const first=context.candidates[0];
 if(!first||!context.training?.some(t=>t.id===track))return;
 const practice=saved?.practice??[];
 const row=practiceRows(track,practice,context.training.find(t=>t.id===track)?.focusId).find(r=>!r.answer);
 if(!row||row.item.id!==id||!Number.isInteger(choice)||!row.item.options[choice])return;
 const at=new Date().toISOString();
 const base=saved??{basis,createdAt:at,selection:{engine:'rules' as const,focusIds:[first.id],factorId:'insufficient' as const}};
 return {...base,practice:[...practice.filter(a=>a.caseId!==id),{caseId:id,choiceId:String(choice),at}].slice(-6)};
}
