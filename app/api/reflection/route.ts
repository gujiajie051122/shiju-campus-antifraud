import {parseReviewInput} from "@/lib/reflection-context";
import {analyzeReflection,analyzeReflectionContext} from "@/lib/reflection-answer";
import {readJSON} from "@/lib/request-body";
import {modelRouter} from "@/lib/model-router";
import {flowResponse} from "@/lib/flow-stream";
import {budgetContext} from "@/lib/ai-budget-context";
import {parseJobReviewInput,jobReflectionContext} from "@/lib/job-reflection";
import {parseTradeReviewInput,tradeReflectionContext} from "@/lib/trade-reflection";
export async function POST(request:Request){
 const ctx=budgetContext(request);
 const body=await readJSON(request,16000);if("response" in body)return body.response;
 const value=body.value as {input?:unknown;jobInput?:unknown;tradeInput?:unknown;consent?:unknown}|null;
 if(value?.tradeInput!==undefined){
  const input=parseTradeReviewInput(value.tradeInput);
  if(!input||value.consent!==true||value.input!==undefined||value.jobInput!==undefined)return Response.json({error:"请先结束本轮，并确认发送操作摘要与自述。"},{status:400});
  return flowResponse(request,ctx,'reviewing',(signal,report)=>modelRouter.run({...ctx,report},"reflection",signal,(tracked,transport)=>analyzeReflectionContext(input,tradeReflectionContext(input),tracked,signal,transport)));
 }
 if(value?.jobInput!==undefined){
  const input=parseJobReviewInput(value.jobInput);
  if(!input||value.consent!==true||value.input!==undefined)return Response.json({error:"请先结束本轮，并确认发送操作摘要与自述。"},{status:400});
  return flowResponse(request,ctx,'reviewing',(signal,report)=>modelRouter.run({...ctx,report},"reflection",signal,(tracked,transport)=>analyzeReflectionContext(input,jobReflectionContext(input),tracked,signal,transport)));
 }
 const input=parseReviewInput(value?.input);
 if(!input||value?.consent!==true)return Response.json({error:"请先结束本轮，并确认发送操作摘要与自述。"},{status:400});
 return flowResponse(request,ctx,'reviewing',(signal,report)=>modelRouter.run({...ctx,report},"reflection",signal,(tracked,transport)=>analyzeReflection(input,tracked,signal,transport)));
}
