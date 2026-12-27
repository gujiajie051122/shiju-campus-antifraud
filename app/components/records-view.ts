import {isDemoId} from '../../lib/demo-records.ts';
import type {JobRun} from '../../lib/job-workshop.ts';
import {lessons,type LearningProgress} from '../../lib/learning.ts';
import type {ReflectionRecord} from '../../lib/reflection-types.ts';
import type {scenarioRecords} from '../../lib/scenario-records.ts';
import {latestScenarioRecommendation} from '../../lib/scenario-recommendation.ts';

type Rows=ReturnType<typeof scenarioRecords>;
type Suggestion={title:string;why:string;href:string;action:string};

// Only use rows in the current filters. A preview must never open a personal run.
export function runSuggestion(rows:Rows):Suggestion|undefined{
 const first=rows[0];
 if(!first)return;
 if(isDemoId(first.run.id)){
  const retry=rows.find(row=>row.run.branch?.parent&&rows.some(other=>other.run.id===row.run.branch?.parent));
  if(retry)return {title:"比较同一份招聘信息的两种决定",why:"样本先按附件继续办理，重试时又核对了岗位目录和联系人。打开重试复盘，看看新增依据怎样改变决定。",href:retry.href,action:"对照样本"};
  return {title:first.title,why:"回看样本中的核查动作、决定和判断依据。",href:first.href,action:"查看样本复盘"};
 }
 if(!first.run.decision)return {title:first.title,why:"这轮还没有作出决定，可以接着查看材料和对话。",href:first.href,action:"继续演练"};
 if(first.run.branch?.parent)return {title:first.title,why:"回看这次重试的核查记录和最终决定。",href:first.href,action:"查看重试复盘"};
 return latestScenarioRecommendation(rows.flatMap(r=>r.scenario==="job"?[r.run]:[]),rows.flatMap(r=>r.scenario==="trade"?[r.run]:[]));
}

export function courseSuggestion(completed:LearningProgress['completed']):Suggestion{
 const next=lessons.find(l=>!completed.includes(l.id));
 return next
  ?{title:next.title,why:"接着读一节图文课程，把核实方法用在具体情境里。",href:"/learn?lesson="+next.id,action:"阅读相关课程"}
  :{title:"图文课程已全部读完",why:"选一轮演练，试试能否独立找到核实依据。",href:"/simulation",action:"去情境演练"};
}

export function questionSuggestion(wrong:number,materials:number):Suggestion{
 if(wrong||materials){
  const pending=[wrong&&wrong+" 道客观错题",materials&&materials+" 道已标记的材料题"].filter(Boolean).join("和");
  return {title:"再核对一次判断依据",why:"复习列表中有 "+pending+"，可以结合解析逐题回看。",href:"/learn?tab=quiz&scope=wrong",action:"去复习"};
 }
 return {title:"换个情境练习",why:"目前没有错题和已标记的材料题。可以继续练习其他专题。",href:"/learn?tab=quiz",action:"去题库练习"};
}

// A failed localStorage write can leave the in-memory run ahead of its saved copy.
export function decisionSaved(run:JobRun,stored:JobRun[]){
 const event=run.logs.findLast(l=>l.action==="decision");
 return Boolean(run.decision&&stored.some(r=>r.id===run.id&&r.decision===run.decision
  &&r.rationale===run.rationale&&r.finding===run.finding&&r.logs.findLast(l=>l.action==="decision")?.id===event?.id));
}

// Answering a practice question creates a local record without requesting AI.
export function reflectionAction(saved?:ReflectionRecord){
 if(saved?.selection.engine==="model")return "重新整理理由";
 return saved?.selection.warning?"重试AI复盘":"生成AI复盘";
}

export function recordedReflectionStatus(saved?:ReflectionRecord){
 if(!saved)return "尚未生成";
 if(saved.selection.engine==="model")return "AI整理 · 已保存";
 if(!saved.selection.warning&&saved.practice.length)return "练习已保存 · AI 未生成";
 return "本地摘要 · 已保存";
}
