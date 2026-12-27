import docs from './job-documents.json' with {type:'json'};
import {jobStories,jobDocumentMode} from './job-workshop.ts';
import {jobStoryContract,jobTerms} from './job-story.ts';
import {scheduleLabel} from './job-schedule.ts';
import {refundAttachmentReply} from './trade-perspective.ts';
import {tradeOrder,refundOrder} from './trade-simulation.ts';
import {meetingLabel} from './story-negotiation.ts';
import {permits,type LookupInput,type LookupPlan} from './workshop-plan.ts';
import type {ToolCall,ToolTrace} from './workshop-catalog.ts';
import type {JobChatInput} from './job-conversation.ts';
import {asksToSplitHours,learningHoursReply,studentAvailability} from './recruiter-turn.ts';
import type {TradeChat} from './trade-dialogue.ts';

function jobRead(job:JobChatInput,call:ToolCall){
 const story=jobStories[job.mode],enhanced=job.storyVersion===2;
 const fields=new Set(call.fields);
 const result:string[]=[];
 if(call.name==='read_job_posting'){
  if(fields.has('position'))result.push('招的是'+story.org+'的'+story.role+'。');
  if(fields.has('code'))result.push('岗位说明里的编号是'+story.code+'。');
  if(fields.has('work'))result.push(enhanced?jobTerms.work:story.posting.split('。')[0]+'。');
  if(fields.has('hours')){
   // A comparison between documents should not bring back an old scheduling discussion.
   const availability=!enhanced&&job.mode==='learning'&&studentAvailability({...job,history:[]});
   result.push(availability&&(availability.free||availability.blocked||availability.paused||asksToSplitHours(job.text))?learningHoursReply(job):'每周大约6小时。');
  }
  if(fields.has('pay'))result.push(enhanced?'按实际工时算，'+jobTerms.pay+'，'+jobTerms.settlement+'。':'这份岗位说明还没写明报酬单价和结算周期。');
 }else if(call.name==='read_job_notice'){
  if(!job.opened)return ['我说的是《'+story.attachment+'》，点开就能看，咱们可以对着原文聊。'];
  const key=jobDocumentMode(job.mode);
  const doc=docs[(enhanced?'story-'+key:key) as keyof typeof docs];
  if(!doc)return [];
  if(fields.has('file'))result.push('文件名是《'+doc.file+'》。');
  if(fields.has('code'))result.push('附件里的编号是'+doc.code+'。');
  if(fields.has('contact'))result.push('附件上写的联系人是'+doc.contact+'。');
  // Cite actual sections from the same document the student can open.
  const lines=['duties','process','fee','pay'].flatMap((f,i)=>fields.has(f)?[doc.sections[i][1]]:[]);
  if(lines.length)result.push('附件里写的是：“'+lines.join('')+'”');
 }else if(call.name==='check_job_progress'&&enhanced){
  const seen=new Set(job.storySteps??[]);
  if(fields.has('terms'))result.push(seen.has('terms')?'这份条件确认单的出具方是'+jobStoryContract(job).issuer+'。':'我们还没拿出书面条件确认单。');
  if(fields.has('schedule')){
   if(seen.has('schedule'))result.push((seen.has('confirmedTerms')?'书面确认的时段是':'目前的排班意向是')+scheduleLabel(job.schedulePlan)+'。');
   else result.push(seen.has('scheduleChanged')?'旧排班已经暂停。':'还没有定下工作时段。');
   if(job.scheduleProposal)result.push('新提议是'+scheduleLabel(job.scheduleProposal)+'，还等你确认。');
  }
  if(fields.has('task'))result.push(seen.has('workPackage')?'首份任务在补充材料里，还没有记录实际工时。':'还没有交接首份工作资料。');
 }
 return result;
}

function tradeRead(input:TradeChat,call:ToolCall){
 const fields=new Set(call.fields),out:string[]=[];
 if(call.name==='read_buyer_receipt'&&!input.scenario){
  if(fields.has('item'))out.push('我要的是'+tradeOrder.product+'。');
  if(fields.size>Number(fields.has('item'))){
   if(!input.screenshotViewed)out.push('我说的是第一条消息下面那张付款截图，点开就能看。');
   else{
    const info=[fields.has('order')?'订单号是 '+tradeOrder.id:'',fields.has('amount')?'付款金额是 '+tradeOrder.price+' 元':'',fields.has('display')?'显示的是“支付成功”':''].filter(Boolean);
    out.push('我发的截图上，'+info.join('，')+'。');
   }
  }
 }else if(call.name==='check_meeting'&&!input.scenario){
  if(fields.has('plan'))out.push(input.meetingPlan?'之前说好的是'+meetingLabel(input.meetingPlan)+'。':'现在没有定好的见面时间。');
  if(fields.has('proposal'))out.push(input.meetingProposal?'提过'+meetingLabel(input.meetingProposal)+'，还没确认。':'现在没有等你确认的新提议。');
  out.push(fields.has('handover')?'书还在你那儿，我没拿到，也没确认收货。':'我还没出发，等你确认后再说。');
 }else if(call.name==='read_refund_case'&&input.scenario==='refund'){
  if(fields.has('item'))out.push('我取消的是'+refundOrder.product+'。');
  if(fields.has('amount'))out.push('原来的书款是'+refundOrder.price+'元。');
  if(fields.has('channel'))out.push('当时我是在平台付的。');
  if(fields.has('attachment'))out.push(refundAttachmentReply(input));
  if(fields.has('received'))out.push('我还没收到退款，平台处理到哪一步我看不到。');
 }
 return out;
}

// The transcript and model supply no facts. Re-execute the same pure reads on
// the client before attaching a trace to the turn. No writes or tool supplied URLs.
export function executeLookup(input:LookupInput,plan:LookupPlan,trace:ToolTrace){
 if(!permits(plan,trace))return;
 const lines:string[]=[];
 for(const call of trace.calls){
  const result='mode' in input?jobRead(input,call):tradeRead(input,call);
  if(!result.length)return;
  lines.push(...result);
 }
 if('mode' in input&&input.opened&&['read_job_notice','read_job_posting'].every(name=>trace.calls.some(c=>c.name===name&&c.fields.includes('code')))){
  const key=jobDocumentMode(input.mode);
  const notice=docs[(input.storyVersion===2?'story-'+key:key) as keyof typeof docs];
  lines.push(notice.code===jobStories[input.mode].code?'两份材料的编号一致。':'两份材料的编号不一致。');
 }
 const reply=[...new Set(lines)].join('');
 if(!reply||reply.length>('mode' in input?480:180))return;
 return {reply,lookup:trace};
}
export function fallbackLookup(input:LookupInput,plan:LookupPlan){
 return executeLookup(input,plan,{method:'local',calls:plan.required});
}
