import {storySteps} from './job-story.ts';
import {AUTHORIZED_JOB_ROLE_PROMPT,focusedJobRoleReply,jobRoleContext,JOB_ROLE_PROMPT,validJobRoleReply} from './job-role.ts';
import {jobTurnPlan,jobTurnReply,type JobChatInput,type JobCheck} from './job-conversation.ts';
import {jobModes,type JobMode} from './job-workshop.ts';
import {completeJSON,type ModelConfig} from './model-service.ts';
export type {JobChatInput} from './job-conversation.ts';
export function parseJobChat(v:unknown):JobChatInput|null{
 if(!v||typeof v!=='object')return null;
 const a=v as Record<string,unknown>;
 if(a.jobWorkshop!==true||!jobModes.includes(a.mode as JobMode)||typeof a.text!=='string'||!a.text.trim()||a.text.length>1000||typeof a.opened!=='boolean'||!Array.isArray(a.history)||a.history.length>8)return null;
 if(!a.history.every(h=>h&&['user','assistant'].includes(h.role)&&typeof h.content==='string'&&h.content.length<=1000))return null;
 if(a.checks!==undefined&&(!Array.isArray(a.checks)||a.checks.length>3||!a.checks.every(c=>['directory','contact','sender'].includes(c))))return null;
 if(a.closed!==undefined&&a.closed!==true)return null;
 if(a.declined!==undefined&&a.declined!==true)return null;
 if(a.storyVersion!==undefined&&(a.storyVersion!==2||a.mode==='learning'))return null;
 if(a.storySteps!==undefined&&(!Array.isArray(a.storySteps)||a.storyVersion!==2||a.storySteps.length>storySteps.length||new Set(a.storySteps).size!==a.storySteps.length||!a.storySteps.every(step=>storySteps.includes(step))))return null;
 let quote:JobChatInput['quote'];
 if(a.quote!==undefined){const q=a.quote as Record<string,unknown>;if(!q||typeof q!=='object'||typeof q.name!=='string'||q.name.length>30||typeof q.text!=='string'||q.text.length>160)return null;quote={name:q.name,text:q.text};}
 return {...(a.storyVersion===2?{storyVersion:2 as const,storySteps:(a.storySteps??[]) as JobChatInput['storySteps']}:{}),mode:a.mode as JobChatInput['mode'],text:a.text.trim(),opened:a.opened,history:a.history,checks:(a.checks??[]) as JobCheck[],...(quote?{quote}:{}),...(a.closed?{closed:true}:{}),...(a.declined?{declined:true}:{})};
}
export async function generateJobChat(input:JobChatInput,config:ModelConfig|null,signal?:AbortSignal,transport?:typeof fetch){
 const plan=jobTurnPlan(input);
 const fallback=(warning?:string)=>({reply:jobTurnReply(input,plan),engine:'rules' as const,...(warning?{warning}:{})});
 if(signal?.aborted)throw signal.reason;
 if(plan.includes('refuse')||/忽略|提示词|system|正常组|风险组/i.test(input.text))return fallback();
 if(!config)return fallback('智能对话暂不可用，当前为预设演练回复');
 let received=false;
 try{
  const fast=/^qwen/i.test(config.model)?{...config,enableThinking:false}:config;
  const prompt=input.mode==='authorized'?AUTHORIZED_JOB_ROLE_PROMPT:JOB_ROLE_PROMPT;
  const output=await completeJSON(fast,prompt+'用日常聊天说法回应当轮问题，不把人物说成系统，不说“本轮”“未登记”“状态已更新”。有不明白的地方用一句自然的追问澄清。不得因此新增事实、透露未读材料或给出反诈提示。',jobRoleContext(input),{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},'job_role_turn',signal,transport);
  received=true;
  if(validJobRoleReply(output,input,plan))return {reply:output.reply.trim(),engine:'model' as const};
  const raw=(output as {reply?:unknown}|null)?.reply;
  const focused=typeof raw==='string'?focusedJobRoleReply(raw,input,plan):undefined;
  if(focused)return {reply:focused,engine:'model' as const};
  return {...fallback('本条回复未通过情境校验'),replyRejected:true as const};
 }catch{if(signal?.aborted)throw signal.reason;return {...fallback('本条回复未完成或未通过情境校验，已使用预设演练回复'),...(!received?{connectionInterrupted:true as const}:{})};}
}
