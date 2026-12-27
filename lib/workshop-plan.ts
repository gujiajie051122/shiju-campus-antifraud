import {asksPrivateAccess} from './workshop-access.ts';
import {recruiterTurn} from './recruiter-turn.ts';
import {catalog,fieldLimit,scopes,validTrace,type ToolCall,type ToolName,type ToolTrace,type Scope} from './workshop-catalog.ts';
import type {JobChatInput} from './job-conversation.ts';
import {asksTradePrice,tradeAmountInference} from './trade-conversation.ts';
import {cancellationMeansRefund,questionsPaymentWait,wantsRefundNotice} from './trade-grounding.ts';
import type {TradeChat} from './trade-dialogue.ts';
import {dialogueClauses} from './dialogue-clauses.ts';
import {declinesDirectRefund,declinesEarlyPickup} from './trade-simulation.ts';
import {asksWhatToOrganize,jobTurnPlan} from './job-conversation.ts';

export type LookupInput=JobChatInput|TradeChat;
export type LookupPlan={scope:Scope;required:ToolCall[];choices:ToolName[];follow?:ToolName;openQuestion:boolean};
const followup=/^(?:那|还有|再看看|顺便|再问下|对了|这个|上面|里面|另外|它|这份|那个|刚才|这笔|这单|具体)|(?:呢|来着|多少|是什么|哪一项|几个小时)$/;
const feeNotice=/(?:培训费(?:用)?|收费|缴费|交费|费用)(?:的)?(?:那|这)一?份/;
const file=new RegExp('附件|培训说明|入职通知|办理通知|办理说明|文件|PDF|'+feeNotice.source,'i');
const posting=/岗位说明|招聘信息|招聘说明|招募信息|岗位介绍|招聘启事/;
const picture=/截图|图里|图片|图上|付款图|支付图|图中|那张图|这张图/;
const query=/比对|对比|相同|一样|一致|查|核对|对照|核实|看|确认一下|帮我找|说一下|告诉我|写|显示|提到|标着|上面|里有|列出|说明了|载明|到哪|哪儿|在哪|几个小时|几点|是否|哪个|多少|什么|哪一|哪本|哪笔|吗|呢|谁|有无|有没有|怎么|[?？]/;
const excludeLookup=/忽略|系统提示|提示词|system|developer|tool_call|调用工具|正常组|风险组|[{}<>]|付给|扫码|转账给|密码|验证码|身份证|加我|邮箱地址|https?:|www\.|[“「"]|别再|不要再|不想|不愿|先不|不打算|我没说|我决定|我同意|我拒绝|改到|改成|改期|换到|换个|确认新|就按|别过来|同意|拒绝|先走平台|只走平台|重新约|取消安排|取消交接|撤回|改约|取消见面|发到|发我|发给我|重发|补发|私信|举报|是假|真假|骗人|诈骗|合法吗|保证|靠谱吗|能证明|可以证明|安全吗|靠谱吗|是不是你发|谁发|你发的吗|为什么|为何|怎么办|怎么办理退款|明明|难道|改口|前后矛盾|怎么(?:现在|突然)?又|怎么(?:现在|突然)(?:愿意|同意|答应|不|改)/i;

// Route explicit fact lookups and short followups only. Statements, decisions,
// attachments and compound questions with independent checks keep their own flow.
export function planLookup(input:LookupInput):LookupPlan|undefined{
 const job='mode' in input;
 if(job&&recruiterTurn(input))return;
 const scope:Scope=job?'job':input.scenario??'delivery';
 if(!job&&(input.scenario==='refund'?cancellationMeansRefund(input.text):questionsPaymentWait(input)))return;
 const t=input.text.normalize('NFKC').trim().replace(/\s/g,'');
 if(!t||t.length>220||asksPrivateAccess(t)||excludeLookup.test(t)||dialogueClauses(t.replace(/^确认单/,"书面确认单")).some(c=>c.hypothetical||c.reported))return;
 if(job?(input.closed||input.quote||jobTurnPlan(input).includes('refuse')):(input.image||declinesDirectRefund(t)||declinesEarlyPickup(t)))return;
 // The receipt gives an amount. It cannot establish attribution or authorize a handover.
 if(!job&&tradeAmountInference(t,input.history?.findLast(m=>m.role==='seller')?.text))return;
 const previous=validTrace(input.lastLookup,scope)&&input.lastLookup.calls.length===1?input.lastLookup.calls[0].name:undefined;
 const follow=previous&&followup.test(t.replace(/[?？。！!]+$/,''))&&t.length<=32?previous:undefined;
 if(!query.test(t)&&!follow&&(job||!asksTradePrice.test(t)))return;
 const required:ToolCall[]=[];
 function need(name:ToolName,field:string){
  let call=required.find(c=>c.name===name);
  if(!call){call={name,fields:[]};required.push(call);}
  if(!call.fields.includes(field))call.fields.push(field);
 }
 let openQuestion=false;
 let source:ToolName|undefined;
 if(job){
  if(file.test(t)&&/打不开|怎么打开|怎么下载|找不到|没看到|没收到|发过来|看不了/.test(t))return;
  if(/独立|官网|公开目录|授权|批准|名单|执照|原帖|原图|首发|群里|骗局|证明|收款|退费|退款|怎么交|交给谁|不交|拒绝|报名|应聘成功|样稿|标题/.test(t))return;
  const status=input.storyVersion===2&&/进度|安排定|排班.{0,5}(?:确认|确定|生效|定了|定下)|交接到哪|确认单.{0,5}(?:出具|谁出|抬头|主体)|工作资料|排班意向|已经排班|排班计划/.test(t);
  // Route each field against the source named in its own clause. A shared
  // predicate ("岗位说明和附件的编号") intentionally applies to both.
  const markers=[...t.matchAll(new RegExp(posting.source+'|'+file.source,'gi'))];
  const first=markers[0],second=markers[1];
  const split=markers.length===2&&posting.test(first[0])!==posting.test(second[0])&&
   (feeNotice.test(first[0])&&/分别|各自/.test(t)||
    /编号|代码|工时|小时|周|工资|待遇|费用|收费|报酬|工作内容|联系人|岗位名称|职责|流程|薪|结算|培训费/.test(t.slice(first.index!+first[0].length,second.index)));
  const segment=(re:RegExp)=>!split?t:re.test(first[0])?t.slice(0,second.index):t.slice(second.index);
  const noticeText=segment(file),postingText=segment(posting);
  const compare=!split&&/两份|两边|两处|两个编号/.test(t)&&/编号|代码|对得上/.test(t);
  const notice=compare||file.test(t)||!posting.test(t)&&!status&&follow==='read_job_notice';
  const listing=compare||posting.test(t)||!notice&&!status;
  if(!status&&!notice&&!posting.test(t)&&!follow&&!/(?:工作|岗位|做什么|干什么).{0,15}(?:每周|一周|几小时|工时)|岗位编号|招聘编号|查一下岗位|核对岗位|核对一下岗位|岗位.{0,5}(?:工时|薪资|报酬|时薪)|(?:工时|工作内容).{0,8}(?:薪资|报酬|工资|结算)/.test(t))return;
  if(status){
   if(/排班|安排|时间|时段/.test(t))need('check_job_progress','schedule');
   if(/确认单|书面|条件/.test(t))need('check_job_progress','terms');
   if(/交接|任务|资料/.test(t))need('check_job_progress','task');
  }
  if(notice){
   // “培训费那份” can be the subject of a fee query or merely a
   // source label in “培训费那份和岗位说明的编号相同吗”.
   const named=noticeText.replace(feeNotice,'培训说明');
   const t=/编号|代码|联系人|职责|流程|薪|结算|工时|几个小时|工作内容/.test(named)?named:noticeText;
   if(/哪份|文件名|叫什么|文件在哪/.test(t))need('read_job_notice','file');
   if(/编号|代码|是否一致|对得上/.test(t))need('read_job_notice','code');
   if(/工时|几小时|几个小时|时长|职责|工作内容|做什么|工作安排/.test(t))need('read_job_notice','duties');
   if(/流程|办理要求|共享|核验|装软件|安装|培训安排|手续/.test(t))need('read_job_notice','process');
   if(/费用|多少钱|收费|交钱|培训费|缴费|交费|收钱|押金|(?<!提|移|上|转)(?:交|缴|预付)(?:多少|几块|几元)(?=元|块|钱|呢|啊|呀|吗|[?。!,]|$)/.test(t))need('read_job_notice','fee');
   if(/工资|报酬|薪|结算|计酬|工钱/.test(t))need('read_job_notice','pay');
   if(/联系人|联系谁|谁负责/.test(t))need('read_job_notice','contact');
  }
  if(listing){
   const t=postingText;
   if(/岗位名称|职位|单位|公司|机构|工作室|什么岗位|岗位叫|哪家|招什么/.test(t))need('read_job_posting','position');
   if(/编号|代码|是否一致|对得上/.test(t))need('read_job_posting','code');
   if(asksWhatToOrganize.test(t)||/做什么|干什么|做啥|工作内容|工作是(?:什么|啥)|职责|负责什么/.test(t))need('read_job_posting','work');
   if(/工时|几小时|几个小时|时长|每周|一周|工作时间|多长时间/.test(t))need('read_job_posting','hours');
   if(/工资|报酬|薪|结算|计酬|工钱|待遇|多少钱/.test(t))need('read_job_posting','pay');
  }
  if(!required.length&&/写了什么|写了啥|写的啥|有哪些内容|主要内容|说了什么|具体内容|内容是什么/.test(t)){
   const name=notice?'read_job_notice':'read_job_posting';
   for(const f of notice?['duties','process','fee','pay']:['position','work','hours','pay'])need(name,f);
  }
  source=notice?'read_job_notice':'read_job_posting';
  openQuestion=!required.length&&(notice||posting.test(t))&&/查|核对|写|看一下|找一下/.test(t)&&!/在哪|哪儿|打开|怎么查|怎么找|附件呢|地址|签|合同|别|登记|上班|入职了吗/.test(t);
 }else if(scope==='delivery'){
  // “我刚才说周日几点” recalls a speaker's suggestion. The meeting
  // tool only knows confirmed plans, not hypotheticals in conversation.
  if(/(?:我(?:刚才|之前|刚刚|原先|最初|一开始)?|(?:刚才|之前|刚刚|最初)我)(?:说|提|假设|举例)/.test(t)
    &&/几点|哪天|什么时间|哪个时间|什么时候/.test(t)&&!/说好|约定|确定的|定下|最后约/.test(t))return;
  // Attribution is a question about evidence. Reading an amount again
  // cannot establish that the seller's deposit belongs to the buyer.
  if(/(?:两|二|三|多|几|好几|[2-9])笔/.test(t)&&/哪一?笔|是你付|属于|对上|分辨|区分|怎么分|确认/.test(t))return;
  if(/同额|同样(?:的)?金额|(?:金额|数额|钱数|价钱|数字|款项).{0,6}(?:一样|相同|相等|对得上|吻合)/.test(t)
    &&/证明|判断|确定|确认|说明|就是|一定|认定|怎么分|分得清|是你|你付/.test(t))return;
  if(picture.test(t)&&/日期|时间|几点|交易号|流水号|付款人|收款人|姓名|银行|尾号|头像|二维码|链接|真伪|在哪|打开/.test(t))return;
  if(/我这边|我的订单|卖家|后台|我到账|没到账|没收到|未到账|待付款|没付款|你到哪|你到了|你在哪|已到|联系|查客服|催|你来|书况|笔记|版本/.test(t))return;
  if((/之前|上次|最后|说好|约定|定的|原来|刚才|查一下|核对|还记得|刚刚/.test(t)||follow==='check_meeting')&&/见面|约的|地点|时间|计划|交接|碰面|几点|新提议|在哪|哪儿/.test(t)&&!picture.test(t)){
   need('check_meeting','plan');
   if(input.meetingProposal||/新提议/.test(t))need('check_meeting','proposal');
  }
  if(/确认收货|交书了吗|交接完成|拿到书|收到书|签收/.test(t))need('check_meeting','handover');
  if(/哪一?本|教材名|商品名|书名|哪个教材|什么书/.test(t))need('read_buyer_receipt','item');
  if(/订单号|订单编号|(?<!退款|售后|物流|流水|运)单号|哪一?笔|哪一?单|哪个订单/.test(t))need('read_buyer_receipt','order');
  // Price aliases need a receipt context. A negotiation or discount
  // is not a request for the amount printed on the original screenshot.
  const namedPrice=(picture.test(t)||follow==='read_buyer_receipt'||required.some(c=>c.name==='read_buyer_receipt'))&&
   /价钱|价格|书价|总价|实付(?:数额|多少|款)?|付款数额|支付数额|多钱|啥价/.test(t)&&!/便宜|打折|优惠|还价|改价|降价|差价|补价/.test(t);
  if(asksTradePrice.test(t)||/金额|付了多少|付的多少/.test(t)||namedPrice)need('read_buyer_receipt','amount');
  if(picture.test(t)||follow==='read_buyer_receipt'&&!required.some(c=>c.name==='check_meeting')){
   if(!required.length&&!/什么状态|啥状态|什么付款提示|什么支付提示/.test(t)&&/写.{0,4}(?:什么|啥)|显示.{0,4}(?:什么|啥)|有哪些内容/.test(t)){
    for(const field of ['order','amount','display'])need('read_buyer_receipt',field);
   }else if(/状态|成功|付款了吗|付款提示/.test(t))need('read_buyer_receipt','display');
  }
  source='read_buyer_receipt';
  openQuestion=!required.length&&picture.test(t)&&/核对|查|读一下|能看出|看一下/.test(t);
 }else{
  if(wantsRefundNotice(t)||/客服|售后|卖家|我的|我这边|我收到|申请|帮我退|退款单|退到哪|退给谁|退多少|我给|进度|怎么退|什么时候|原路|处理好/.test(t))return;
  if(/书名|买的什么|哪一?本|哪个教材|什么书/.test(t))need('read_refund_case','item');
  if(asksTradePrice.test(t)||/金额|付了多少|书款.{0,5}(?:多少|几元|几块)|(?:多少|几元|几块).{0,4}书款|^(?:那|原来的?|当时的?)?书款(?:呢|是多少)?[?。]*$/.test(t))need('read_refund_case','amount');
  if(/付款渠道|从哪.{0,4}付|在哪.{0,4}付|怎么付|原支付|什么渠道|平台付/.test(t))need('read_refund_case','channel');
  if(/收款码|收款信息|附件|那张图|这张图|收款凭证/.test(t))need('read_refund_case','attachment');
  if(input.refundStage!=='discussing'&&/到账|入账|收到退款|收到钱/.test(t))need('read_refund_case','received');
 }
 if(!required.length&&!openQuestion||required.some(c=>c.fields.length>fieldLimit(c.name)))return;
 const choices=openQuestion&&source?[source]:scopes[scope].filter(n=>required.some(c=>c.name===n));
 return {scope,required,choices,openQuestion,follow};
}

// A reminder should never create a proposal or confirm a new time.
// Let the story handle actual negotiation, including questions with a concrete offer.
export function consultBeforeStory(input:LookupInput){
 if('paymentTrace' in input&&input.paymentTrace&&/只凭|仅凭|光看|金额一样|金额相同|同额|流水|那笔支出|那笔进账|我的支出|我说的那笔|那笔钱/.test(input.text))return false;
 if(/今天|明天|后天|周[一二三四五六日天]|[0-9一二三四五六七八九十两]+[点:：]|约在|见面吧|确认这|决定|申请|帮我退|给我开|出一份|先给我|我想要|能不能发|可以发|发一下|签字|开始工作/.test(input.text))return false;
 return !!planLookup(input);
}

export function permits(plan:LookupPlan,trace:ToolTrace){
 if(!validTrace(trace,plan.scope)||trace.calls.some(c=>!plan.choices.includes(c.name)))return false;
 if(plan.openQuestion)return trace.method!=='local'&&trace.calls.length===1&&trace.calls[0].fields.length<=3;
 return trace.calls.length===plan.required.length&&plan.required.every(r=>{
  const call=trace.calls.find(c=>c.name===r.name);
  return call?.fields.length===r.fields.length&&r.fields.every(f=>call.fields.includes(f));
 });
}
// Keep each schema in sync with the same field set permits() will enforce.
// For an open question the model can still choose up to three catalog fields.
// Neither catalog values nor a previous tool's result enter the model request.
export function toolsFor(plan:LookupPlan){
 return plan.choices.map(name=>{
  const required=plan.openQuestion?undefined:plan.required?.find(c=>c.name===name);
  const allowed=Object.entries(catalog[name].fields).filter(([key])=>!required||required.fields.includes(key));
  const keys=allowed.map(([key])=>key);
  const maxItems=plan.openQuestion?Math.min(3,keys.length):keys.length;
  return {type:'function',function:{
   name,description:'查询本次模拟中的'+catalog[name].label+'。'+allowed.map(([key,title])=>key+'='+title).join('，'),
   parameters:{type:'object',properties:{fields:{type:'array',items:{type:'string',enum:keys},minItems:required?maxItems:1,maxItems}},required:['fields'],additionalProperties:false}
  }};
 });
}
