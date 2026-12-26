import {budgetContext,budgetResponse} from "@/lib/ai-budget-context";
import {budgetDay,paidUsage,usageSnapshot} from "@/lib/ai-budget";
import {modelRouter} from "@/lib/model-router";
export async function GET(request:Request){
 const ctx=budgetContext(request);
 const status=modelRouter.status();
 const usage=await usageSnapshot(ctx,status.configured);
 const paid=status.providers.filter(p=>p.id.startsWith('bailian-'));
 let paidNotice:string|undefined;
 if(paid.length&&ctx.db&&ctx.policy){
  try{
   const limit=ctx.policy.bailianDaily??1000;
   const used=await paidUsage(ctx.db,budgetDay(Date.now()).day);
   if(used>=limit){
    paidNotice='百炼已达今日站内调用上限，将使用其他可用服务或本地规则。';
    for(const item of paid)item.state='limit';
    status.available=status.providers.some(p=>!paid.includes(p)&&!p.waitSeconds);
    status.vision=status.providers.some(p=>p.id==='cloudflare'&&!p.waitSeconds);
   }else if(used>=limit*0.8)paidNotice='百炼今日站内调用次数已达上限的 80%，请检查预算。';
  }catch{paidNotice='暂时无法读取百炼的站内用量。';}
 }
 const message=status.configured&&!status.available?'模型服务暂时不可用，将使用预设回复或资料检索。':
  status.localTextOnly?'本机 Qwen3 4B 仅支持文字。'+usage.message:usage.message;
 return budgetResponse(ctx,{...status,...usage,paidNotice,available:status.available&&usage.available,message});
}
