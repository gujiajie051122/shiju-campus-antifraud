import {answerKnowledge,parseKnowledgeHistory} from "@/lib/knowledge-answer";
import {modelRouter} from "@/lib/model-router";
import {readJSON} from "@/lib/request-body";
import {budgetContext,budgetResponse} from "@/lib/ai-budget-context";
export async function POST(request:Request){
 const ctx=budgetContext(request);const body=await readJSON(request,20000);if("response" in body)return body.response;const question=(body.value as {question?:unknown})?.question;if(typeof question!=="string"||!question.trim()||question.length>300)return Response.json({error:"请输入1—300字的问题"},{status:400});const history=parseKnowledgeHistory((body.value as {history?:unknown})?.history);if(!history)return Response.json({error:"对话上下文格式不正确"},{status:400});return budgetResponse(ctx,await modelRouter.run(ctx,"knowledge",request.signal,(tracked,transport)=>answerKnowledge(question.trim(),tracked,request.signal,transport,history)));}
