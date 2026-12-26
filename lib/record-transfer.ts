import {isJobRun,JOB_RUN_KEY,type JobRun} from './job-workshop.ts';
import {JOB_HISTORY_KEY,readJobHistory} from './job-history.ts';
import {tradeHistoryKey,readTradeHistory,validTradeRun,type TradeRun} from './trade-simulation.ts';
import {jobReviewInput,jobReflectionContext,matchesJobReviewBasis} from './job-reflection.ts';
import {tradeReviewInput,tradeReviewBasis,tradeReflectionContext} from './trade-reflection.ts';
import {validateContextSelection} from './reflection-context.ts';
import {learningKey,readLearning,type LearningProgress} from './learning.ts';
import {isDemoId,type RecordStorage} from './demo-records.ts';
import type {StoryRun} from './story-branches.ts';

export const MAX_IMPORT_BYTES=8*1024*1024;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const validId=(v:unknown):v is string=>typeof v==='string'&&/^[\w-]{1,80}$/.test(v)&&!isDemoId(v);
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function requireValid(condition:unknown):asserts condition{
 if(!condition)throw Error('记录格式或版本不符，请使用识局导出的个人记录。未写入任何数据。');
}

function verifyRun(value:unknown):StoryRun{
 requireValid(object(value)&&validId(value.id));
 let run:StoryRun;
 if(isJobRun(value)){
  requireValid(!('messages' in value)&&value.logs.length>0&&value.logs.every(l=>date(l.at)));
  if(value.reflection){
   const input=jobReviewInput(value);
   requireValid(value.decision&&matchesJobReviewBasis(input,value.reflection.basis)
    &&validateContextSelection(value.reflection.selection,jobReflectionContext(input)));
  }
  run=value;
 }else{
  requireValid(!('logs' in value)&&validTradeRun(value)&&date(value.startedAt));
  if(value.reflection){
   const input=tradeReviewInput(value);
   requireValid(input&&tradeReviewBasis(input)===value.reflection.basis
    &&validateContextSelection(value.reflection.selection,tradeReflectionContext(input)));
  }
  run=value;
 }
 const branch=run.branch;
 if(branch!==undefined){
  const length='logs' in run?run.logs.length:run.messages.length;
  requireValid(object(branch)&&validId(branch.seed)&&(!branch.parent||validId(branch.parent))
   &&(branch.from===undefined||typeof branch.from==='string'&&branch.from.length<64)
   &&Array.isArray(branch.points)&&branch.points.length<=12&&branch.points.every(p=>
    p&&Number.isInteger(p.length)&&p.length>0&&p.length<=length&&object(p.state)
    &&typeof p.label==='string'&&p.label.length<64));
 }
 return run;
}

// Reject unknown IDs and malformed answers as a unit instead of partially importing
// the subset that readLearning (intentionally tolerant on startup) can render.
function checkedProgress(value:unknown){
 requireValid(object(value)&&Array.isArray(value.completed)&&object(value.answers)
  &&(value.practice===undefined||object(value.practice)));
 const clean=readLearning(value);
 requireValid(clean.completed.length===value.completed.length
  &&Object.keys(clean.answers).length===Object.keys(value.answers).length
  &&Object.keys(clean.practice??{}).length===Object.keys(value.practice??{}).length
  &&Object.values(clean.practice??{}).every(r=>date(r.at)));
 return clean;
}

function parseTransfer(text:string){
 if(text.length>MAX_IMPORT_BYTES||new TextEncoder().encode(text).byteLength>MAX_IMPORT_BYTES)throw Error('导入文件超过 8 MB，请按分类筛选后分批导出。');
 let data:unknown;
 try{data=JSON.parse(text);}catch{throw Error('文件不是有效的 JSON 格式。');}
 const jobs:JobRun[]=[],trades:TradeRun[]=[];
 function add(value:unknown){
  const item=verifyRun(value);
  if('logs' in item)jobs.push(item);else trades.push(item);
 }
 let progress:LearningProgress|undefined;
 if(Array.isArray(data))data.forEach(add);
 else if(object(data)){
  if('logs' in data||'messages' in data)add(data);
  else{
   requireValid(data.version===1&&(!data.scope||['all','courses','runs','questions'].includes(String(data.scope))));
   for(const group of [data.runs,data.tradeRuns]){
    if(group===undefined)continue;
    requireValid(Array.isArray(group));
    group.forEach(add);
   }
   if(data.lessons!==undefined||data.practice!==undefined||data.courseAnswers!==undefined){
    const lessons=data.lessons??[];
    requireValid(Array.isArray(lessons)&&lessons.every(l=>object(l)&&typeof l.id==='string'&&typeof l.completed==='boolean'));
    checkedProgress({completed:lessons.map(l=>l.id),answers:{}});
    progress=checkedProgress({completed:lessons.filter(l=>l.completed).map(l=>l.id),answers:data.courseAnswers??{},practice:data.practice});
   }
  }
 }
 if(!progress&&!jobs.length&&!trades.length)throw Error('未识别到有效记录，请选择识局导出的个人学习记录。');
 return {jobs,trades,progress};
}

export function allRecordsPayload(jobs:JobRun[],trades:TradeRun[],progress:LearningProgress){
 return {version:1,scope:'all',exportedAt:new Date().toISOString(),
  runs:jobs.filter(j=>!isDemoId(j.id)),tradeRuns:trades.filter(t=>!isDemoId(t.id)),
  lessons:progress.completed.map(id=>({id,completed:true})),courseAnswers:progress.answers,practice:progress.practice??{}};
}

function append<T extends {id:string}>(existing:T[],incoming:T[],current?:string){
 const known=new Set(existing.map(item=>item.id));
 if(current)known.add(current);
 const added=incoming.filter(item=>{
  if(known.has(item.id))return false;
  known.add(item.id);
  return true;
 });
 return {count:added.length,runs:[...existing,...added]};
}

export function importRecordsPayload(storage:RecordStorage,text:string){
 const {jobs,trades,progress}=parseTransfer(text);
 const counts={jobCount:0,tradeCount:0,lessons:0,practice:0,answers:0,skipped:0};
 const changes:{key:string;old:string|null;next:string}[]=[];
 if(jobs.length){
  const old=storage.getItem(JOB_HISTORY_KEY),active=storage.getItem(JOB_RUN_KEY);
  const current=active?JSON.parse(active):null;
  requireValid(current===null||isJobRun(current));
  const merged=append(readJobHistory(old),jobs,current?.id);
  counts.jobCount=merged.count;
  if(merged.count)changes.push({key:JOB_HISTORY_KEY,old,next:JSON.stringify({version:1,runs:merged.runs})});
 }
 if(trades.length){
  const old=storage.getItem(tradeHistoryKey);
  const merged=append(readTradeHistory(old),trades);
  counts.tradeCount=merged.count;
  if(merged.count)changes.push({key:tradeHistoryKey,old,next:JSON.stringify({version:1,runs:merged.runs})});
 }
 counts.skipped=jobs.length+trades.length-counts.jobCount-counts.tradeCount;
 if(progress){
  const old=storage.getItem(learningKey);
  const current=old===null?readLearning(null):checkedProgress(JSON.parse(old));
  const completed=[...new Set([...current.completed,...progress.completed])];
  const answers={...progress.answers,...current.answers};
  const practice={...progress.practice,...current.practice};
  counts.lessons=completed.length-current.completed.length;
  counts.answers=Object.keys(answers).length-Object.keys(current.answers).length;
  counts.practice=Object.keys(practice).length-Object.keys(current.practice??{}).length;
  counts.skipped+=progress.completed.length+Object.keys(progress.answers).length+Object.keys(progress.practice??{}).length
   -counts.lessons-counts.practice-counts.answers;
  if(counts.lessons+counts.answers+counts.practice>0)changes.push({key:learningKey,old,next:JSON.stringify({completed,answers,practice})});
 }
 // Validate and stage every category first. A quota failure on the last key
 // must not silently leave a partial restore or overwrite a parallel tab's edit.
 const wrote:typeof changes=[];
 try{
  for(const change of changes){
   if(storage.getItem(change.key)!==change.old)throw Error();
   storage.setItem(change.key,change.next);
   wrote.push(change);
  }
 }catch{
  for(const {key,old,next} of wrote.reverse()){
   if(storage.getItem(key)===next){
    if(old===null)storage.removeItem(key);else storage.setItem(key,old);
   }
  }
  throw Error('导入未完成，请检查浏览器存储空间或其他标签页中的修改。');
 }
 return counts;
}
