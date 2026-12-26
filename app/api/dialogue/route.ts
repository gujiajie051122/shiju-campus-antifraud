import {preferPlus} from "@/lib/bailian";
import {planLookup} from "@/lib/workshop-plan";
import {runWorkshop} from "@/lib/workshop-workflow";
import {parseJobChat,generateJobChat} from "@/lib/job-dialogue";
import {parseDialogue,generateDialogue} from "@/lib/dialogue";
import {parseTradeChat,generateTradeChat} from "@/lib/trade-dialogue";
import {tradeImageRequestLimit} from "@/lib/trade-image";
import {modelRouter} from "@/lib/model-router";
import {readJSON} from "@/lib/request-body";
import {budgetContext,budgetResponse} from "@/lib/ai-budget-context";
export async function POST(request:Request){
 const ctx=budgetContext(request);
 const imageTurn=new URL(request.url).searchParams.get("attachment")==="image";
 const body=await readJSON(request,imageTurn?tradeImageRequestLimit:40000);if("response" in body)return body.response;
 if(body.value&&typeof body.value==="object"&&(body.value as Record<string,unknown>).tradeWorkshop===true){
  const trade=parseTradeChat(body.value);
  if(!trade||Boolean(trade.image)!==imageTurn)return Response.json({error:"无效的交易演练消息或图片"},{status:400});
  return budgetResponse(ctx,await modelRouter.run({...ctx,lookup:!!planLookup(trade),complex:preferPlus(trade)},"dialogue",request.signal,(tracked,transport)=>runWorkshop(trade,tracked,request.signal,transport,()=>generateTradeChat(trade,tracked,request.signal,transport)),imageTurn));
 }
 if(imageTurn)return Response.json({error:"图片发送仅用于交易演练"},{status:400});
 if(body.value&&typeof body.value==="object"&&(body.value as Record<string,unknown>).jobWorkshop===true){const job=parseJobChat(body.value);if(!job)return Response.json({error:"无效的情境消息"},{status:400});return budgetResponse(ctx,await modelRouter.run({...ctx,lookup:!!planLookup(job),complex:preferPlus(job)},"dialogue",request.signal,(tracked,transport)=>runWorkshop(job,tracked,request.signal,transport,()=>generateJobChat(job,tracked,request.signal,transport))));}
 const input=parseDialogue(body.value);if(!input)return Response.json({error:"请输入1—1000字，并提供有效的演练上下文"},{status:400});
 return budgetResponse(ctx,await modelRouter.run(ctx,"dialogue",request.signal,(tracked,transport)=>generateDialogue(input,tracked,request.signal,transport)));
}
