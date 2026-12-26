export type FocusId="identity"|"terms"|"source"|"conflict"|"checked"|"choice"|"story-journey"|"job-schedule-revision"|"book-condition-change"|"episode-choice"|"dialogue-consistency"|"fee-condition"|"task-scope"|"payment-trace";
export type FactorId="authority"|"time"|"relationship"|"sunk"|"insufficient";
export type ReasonFeedback={focusId:string;quote:string};
export type ReviewSelection={trainingId?:import('./coaching-plan.ts').Track;engine:"model"|"rules";focusIds:FocusId[];factorId:FactorId;reasonFeedback?:ReasonFeedback;warning?:string};
export type ReviewFeedback={status:"confirm"|"reject"|"unsure";note:string;at:string};
export type PracticeAnswer={caseId:string;choiceId:string;at:string};
export type ReflectionRecord={basis:string;createdAt:string;selection:ReviewSelection;feedback?:ReviewFeedback;practice:PracticeAnswer[]};
export const focusIds:FocusId[]=["identity","terms","source","conflict","checked","choice","story-journey","job-schedule-revision","book-condition-change","episode-choice","dialogue-consistency","fee-condition","task-scope","payment-trace"];
export const factorIds:FactorId[]=["authority","time","relationship","sunk","insufficient"];
export function isReasonFeedback(value:unknown):value is ReasonFeedback{
 if(!value||typeof value!=="object")return false;
 const feedback=value as ReasonFeedback;
 return typeof feedback.focusId==="string"&&/^[a-z-]{1,40}$/.test(feedback.focusId)
  &&typeof feedback.quote==="string"&&feedback.quote.length>=2&&feedback.quote.length<=80&&feedback.quote.trim()===feedback.quote;
}
export function isReflectionRecord(value:unknown):value is ReflectionRecord{
 if(!value||typeof value!=="object")return false;const r=value as ReflectionRecord,s=r.selection;
 const date=(x:unknown)=>typeof x==="string"&&Number.isFinite(Date.parse(x));
 if(s?.trainingId!==undefined&&(s.engine!=='model'||typeof s.trainingId!=='string'||!/^[a-z]{1,20}$/.test(s.trainingId)))return false;
 if(s?.reasonFeedback!==undefined&&(s.engine!=="model"||!isReasonFeedback(s.reasonFeedback)))return false;
 return typeof r.basis==="string"&&r.basis.length<=20000&&date(r.createdAt)&&!!s&&["model","rules"].includes(s.engine)&&Array.isArray(s.focusIds)&&s.focusIds.length>0&&s.focusIds.length<=2&&new Set(s.focusIds).size===s.focusIds.length&&s.focusIds.every(id=>focusIds.includes(id))&&factorIds.includes(s.factorId)&&(s.warning===undefined||(typeof s.warning==="string"&&s.warning.length<=400))&&(!r.feedback||(["confirm","reject","unsure"].includes(r.feedback.status)&&typeof r.feedback.note==="string"&&r.feedback.note.length<=500&&date(r.feedback.at)))&&Array.isArray(r.practice)&&r.practice.length<=6&&r.practice.every(a=>a&&typeof a.caseId==="string"&&a.caseId.length<=40&&typeof a.choiceId==="string"&&a.choiceId.length<=20&&date(a.at));
}
