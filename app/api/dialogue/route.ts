import {discussEpisode,parseDiscussion} from "@/lib/episode-discussion";
import {preferPlus} from "@/lib/bailian";
import {planLookup} from "@/lib/workshop-plan";
import {runWorkshop} from "@/lib/workshop-workflow";
import {parseJobChat,generateJobChat} from "@/lib/job-dialogue";
import {parseDialogue,generateDialogue} from "@/lib/dialogue";
import {parseTradeChat,generateTradeChat} from "@/lib/trade-dialogue";
import {tradeImageRequestLimit} from "@/lib/trade-image";
import {modelRouter} from "@/lib/model-router";
import {readJSON} from "@/lib/request-body";
import {flowResponse} from "@/lib/flow-stream";
import {budgetContext} from "@/lib/ai-budget-context";
export async function POST(request:Request){
 const ctx=budgetContext(request);
 const imageTurn=new URL(request.url).searchParams.get("attachment")==="image";
 const body=await readJSON(request,imageTurn?tradeImageRequestLimit:40000);if("response" in body)return body.response;
 if(body.value&&typeof body.value==="object"&&"episodeDiscussion" in body.value){
  const discussion=parseDiscussion(body.value);
  if(!discussion||imageTurn)return Response.json({error:"无效的对话选项"}, {status:400});
  return flowResponse(request,ctx,'planning',(signal,report)=>modelRouter.run(
   {...ctx,report,complex:preferPlus({text:discussion.text,history:[]})||discussion.episode.followup===true},
   "dialogue",signal,(tracked,transport)=>discussEpisode(discussion,tracked,signal,transport)));
 }
 if(body.value&&typeof body.value==="object"&&(body.value as Record<string,unknown>).tradeWorkshop===true){
  const trade=parseTradeChat(body.value);
  if(!trade||Boolean(trade.image)!==imageTurn)return Response.json({error:"无效的交易演练消息或图片"},{status:400});
  return flowResponse(request,ctx,'planning',(signal,report)=>modelRouter.run({...ctx,report,lookup:!!planLookup(trade),complex:preferPlus(trade)},"dialogue",signal,(tracked,transport)=>runWorkshop(trade,tracked,signal,transport,()=>generateTradeChat(trade,tracked,signal,transport),report),imageTurn));
 }
 if(imageTurn)return Response.json({error:"图片发送仅用于交易演练"},{status:400});
 if(body.value&&typeof body.value==="object"&&(body.value as Record<string,unknown>).jobWorkshop===true){const job=parseJobChat(body.value);if(!job)return Response.json({error:"无效的情境消息"},{status:400});return flowResponse(request,ctx,'planning',(signal,report)=>modelRouter.run({...ctx,report,lookup:!!planLookup(job),complex:preferPlus(job)},"dialogue",signal,(tracked,transport)=>runWorkshop(job,tracked,signal,transport,()=>generateJobChat(job,tracked,signal,transport),report)));}
 const input=parseDialogue(body.value);if(!input)return Response.json({error:"请输入1—1000字，并提供有效的演练上下文"},{status:400});
 return flowResponse(request,ctx,'planning',(signal,report)=>modelRouter.run({...ctx,report},"dialogue",signal,(tracked,transport)=>generateDialogue(input,tracked,signal,transport)));
}
