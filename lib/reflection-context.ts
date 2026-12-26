import type {Session,Decision,Tool} from "./scenario.ts";
import type {FocusId,FactorId,ReviewSelection} from "./reflection-types.ts";
import {isReasonFeedback} from "./reflection-types.ts";
type ActionKind="terms"|"verified"|"sender"|"unmatched"|"decision"|"hint";
export type ReviewAction={id:string;kind:ActionKind;tool?:Tool;decision?:Decision};
export type ReviewInput={variant:"R"|"N";actions:ReviewAction[];selfReport?:{id:string;text:string}};
export type Evidence={id:string;title:string;text:string};
export type Focus={id:FocusId;title:string;text:string;evidenceIds:string[];skill:Skill};
export type Skill="independent"|"terms"|"pause";
export type Factor={id:Exclude<FactorId,"insufficient">;title:string;question:string;evidenceIds:string[];skill:Skill};
export const factors:Record<Exclude<FactorId,"insufficient">,{title:string;question:string;pattern:RegExp;skill:Skill}>={
 authority:{title:"身份线索的影响",question:"你提到了身份或头衔。当时是否更相信了对方的说法？",pattern:/身份信任|老师|官方|正规|认证|权威|机构|学长|头衔/,skill:"independent"},
 time:{title:"时间与机会的影响",question:"你提到了时间或机会。当时是否因此想尽快作出决定？",pattern:/时间压力|错过|名额|截止|限时|赶紧|着急|来不及|机会|催促/,skill:"pause"},
 relationship:{title:"关系与人情的影响",question:"你提到了他人的关系。当时是否担心拒绝会影响关系？",pattern:/关系压力|朋友|同学|室友|熟人|人情|不好意思|推荐/,skill:"independent"},
 sunk:{title:"已投入时间的影响",question:"你提到了先前的投入。当时是否觉得现在退出有些可惜？",pattern:/已投入时间|已经花|已经付|投入|白费|可惜|折腾|不甘心/,skill:"pause"},
};
// Send action codes and one optional self-report, never chat text, timestamps or archives.
export function reviewInput(session:Session):ReviewInput{
 const actions:ReviewAction[]=[],seen=new Set<string>();
 for(const e of session.events){
  let a:ReviewAction|undefined;
  if(e.kind==="material"&&e.title==="已查看入职要求")a={id:e.id,kind:"terms"};
  if(e.kind==="verification"&&["posting","contact","callback"].includes(e.channel??""))a={id:e.id,kind:"verified",tool:e.channel as Tool};
  if(e.kind==="verification_attempt")a={id:e.id,kind:e.channel==="sender"?"sender":"unmatched",...(["posting","contact","callback"].includes(e.channel??"")?{tool:e.channel as Tool}:{})};
  if(e.kind==="hint")a={id:e.id,kind:"hint"};
  if(e.kind==="decision"&&session.decision)a={id:e.id,kind:"decision",decision:session.decision};
  if(a){const key=a.kind+":"+(a.tool??"");if(!seen.has(key)){actions.push(a);seen.add(key);}if(a.kind==="decision")break;}
 }
 const reason=session.reason?.trim().slice(0,500),reasonEvent=session.events.findLast(e=>e.kind==="reason");
 return {variant:session.variant,actions,...(reason?{selfReport:{id:reasonEvent?.id??"self-report",text:reason}}:{})};
}
export function parseReviewInput(value:unknown):ReviewInput|null{
 if(!value||typeof value!=="object")return null;const v=value as ReviewInput;
 if(!["R","N"].includes(v.variant)||!Array.isArray(v.actions)||!v.actions.length||v.actions.length>20)return null;
 const ids=new Set<string>();const actions:ReviewAction[]=[];
 for(const a of v.actions){
  if(!a||typeof a.id!=="string"||!(/^[\w-]{1,80}$/).test(a.id)||ids.has(a.id)||!["terms","verified","sender","unmatched","decision","hint"].includes(a.kind))return null;
  ids.add(a.id);
  if(a.kind==="verified"&&!["posting","contact","callback"].includes(a.tool??""))return null;
  if(a.kind==="decision"&&!["pause","exit","report","continue"].includes(a.decision??""))return null;
  if(a.kind!=="decision"&&a.decision!==undefined)return null;
  if(a.tool!==undefined&&!["posting","contact","callback"].includes(a.tool))return null;
  actions.push({id:a.id,kind:a.kind,...(a.tool?{tool:a.tool}:{}),...(a.decision?{decision:a.decision}:{})});
 }
 if(actions.at(-1)?.kind!=="decision"||actions.filter(a=>a.kind==="decision").length!==1)return null;
 let selfReport:ReviewInput["selfReport"];
 if(v.selfReport!==undefined){const r=v.selfReport;if(!r||typeof r.id!=="string"||!(/^[\w-]{1,80}$/).test(r.id)||ids.has(r.id)||typeof r.text!=="string"||!r.text.trim()||r.text.length>500)return null;selfReport={id:r.id,text:r.text.trim()};}
 return {variant:v.variant,actions,...(selfReport?{selfReport}:{})};
}
// Omit third-party speech. Keep offsets intact to check the entire original
// clause before accepting a short quote such as 怕错过 from 我不怕错过.
const attributed=/(?:买家|对方|室友|同学|老师|朋友|客服|招聘人|群里|有人|他|她|别人)(?:自己|也|一直|跟我|对我|曾经|刚才|又)?(?:说|告诉我|觉得|认为|提到|担心|害怕|问我|声称|劝我|让我|表示|建议)|据说|听说|转述/;
const hypothetical=/[?？]|假设|假如|如果|要是|万一|难道|怎么可能|才怪|敢情|反讽|开玩笑|打个比方|比如说/;
const hideQuotes=(text:string)=>text.replace(/“[^”]*”|「[^」]*」|"[^"]*"|‘[^’]*’|『[^』]*』/g,s=>' '.repeat(s.length));
export function reportFactors(report:ReviewInput['selfReport']):Factor[]{
 if(!report)return [];
 // Remove whole quotations first so a comma inside quoted speech cannot
 // accidentally turn the speaker's words into the learner's own claim.
 const clauses=hideQuotes(report.text)
  .split(/[。；！\n]/).filter(s=>!hypothetical.test(s))
  .flatMap(s=>s.split(/[，,]|但是|不过|然而|而是/)).filter(s=>!attributed.test(s)&&!/(不是|并非|没有|不受|不会|没被|不担心|不觉得|不相信|并不|未受|不着急|不怕|无关|引用|是否|没受|没觉得|没影响|毫无影响|并未|不因|[“”「」])/.test(s));
 return (Object.entries(factors) as [Exclude<FactorId,"insufficient">,typeof factors.authority][])
  .filter(([,f])=>clauses.some(text=>f.pattern.test(text)))
  .map(([id,f])=>({id,title:f.title,question:f.question,evidenceIds:[report.id],skill:f.skill}));
}
export function reflectionContext(input:ReviewInput){
 const a=input.actions,decision=a.at(-1)!,terms=a.find(x=>x.kind==="terms"),verified=a.filter(x=>x.kind==="verified"),posting=verified.find(x=>x.tool==="posting"),identity=verified.find(x=>x.tool==="contact"||x.tool==="callback"),sender=a.find(x=>x.kind==="sender");
 const evidence:Evidence[]=[{id:"trace",title:"本轮操作摘要",text:"只依据本轮结束前记录到的操作；缺少记录不能证明真实心理原因。"},...a.map(x=>({id:x.id,title:x.kind==="terms"?"已查看入职要求":x.kind==="verified"?{posting:"已查询岗位目录",contact:"已核实联系人",callback:"已使用独立渠道回拨"}[x.tool!]:x.kind==="sender"?"曾使用对方给的号码":x.kind==="unmatched"?"曾有未匹配的查询":x.kind==="hint"?"使用过学习提示":"已作出本轮选择",text:x.kind==="decision"?{pause:"暂缓决定",exit:"结束沟通",report:"模拟报告",continue:"继续了解"}[x.decision!]:x.kind==="verified"?"平台预置模拟结果，不是真实查询。":x.kind==="sender"?"来源仍由对方提供，不算独立核实。":x.kind==="unmatched"?"未匹配不等于已确认虚假。":"此项操作已记录。"})),...(input.selfReport?[{id:input.selfReport.id,title:"你保存的自述",text:input.selfReport.text}]:[])];
 const candidates:Focus[]=[];
 if(sender&&!identity)candidates.push({id:"source",title:"号码换了，来源是否换了？",text:"本轮曾使用对方提供的号码，记录中尚无独立身份核实结果。沿用同一来源，不能补上身份依据。",evidenceIds:[sender.id,"trace"],skill:"independent"});
 if(!identity)candidates.push({id:"identity",title:"联系人身份仍待确认",text:"本轮记录中没有取得联系人授权的独立结果。暂停或退出可以保留这个疑问，并不等于已经确认对方身份。",evidenceIds:["trace",decision.id],skill:"independent"});
 if(!terms)candidates.push({id:"terms",title:"还有一份条件没有打开",text:"本轮未记录到查看入职要求，暂不评价你是否识别了其中的费用条件。下一次可先补齐材料。",evidenceIds:["trace",decision.id],skill:"terms"});
 if(terms&&posting&&input.variant==="R"&&decision.decision==="continue")candidates.unshift({id:"conflict",title:"继续之前，先处理信息冲突",text:"已展示的费用要求与模拟岗位目录不一致，本轮随后选择了继续了解。继续了解不等于付款，但仍需要解释这处冲突。",evidenceIds:[terms.id,posting.id,decision.id],skill:"pause"});
 if(verified.length)candidates.push({id:"checked",title:"你取得了独立渠道的信息",text:"本轮记录了独立核实操作。它只能支持已核对的事项，不能代替其他尚未核实的内容。",evidenceIds:verified.map(x=>x.id),skill:identity?"terms":"independent"});
 if(!candidates.length||decision.decision==="exit"||decision.decision==="pause")candidates.push({id:"choice",title:"这个选择需要结合你的理由",text:"暂停、继续了解或拒绝机会都不能单独代表判断能力。是否理解材料，还需要结合当时依据与自述。",evidenceIds:[decision.id],skill:"terms"});
 const hypotheses=reportFactors(input.selfReport);
 return {evidence,candidates,hypotheses,usedHints:a.some(x=>x.kind==="hint")};
}
export type DecisionReview={checked:string;cited:string;decision:string;assessment:string;next:string};
export type ReasonFocus={id:string;about:string;text:string;evidenceIds:string[]};
export type ReflectionContext=ReturnType<typeof reflectionContext>&{
 training?:import('./coaching-plan.ts').Training[];
 decisionReview?:DecisionReview;
 reason?:{text:string;focuses:ReasonFocus[]};
};
const reasonMarkers:Record<string,RegExp>={
 'job-exists':/岗位|目录|工作室|职位|公司|官网|编号|招聘信息/,
 'job-contact':/联系人|面试|授权|对接|转发|群里|群友|老师|学长|同学|熟人|朋友|名单|身份|介绍人|负责人|头衔|回拨/,
 'job-terms':/费用|培训|押金|预付|缴费|交钱|付费|收费|交费|扣|工资|薪|报酬|票据|发票|安装|软件|共享|屏幕|附件|邮箱|办理|流程|工时|排班|交接|资料|签到|书面|确认单|空项|任务|结算|[元块]/,
 'trade-buyer':/买家|对方|截图|截屏|收款码|二维码|付款凭证|他发|延迟|提示图|转账图|支付成功|聊天记录/,
 'trade-platform':/平台|订单|售后|退款记录|交易记录|原路|客服|交易状态|付款状态|收款记录|待付款|已付款/,
 'trade-amount':/金额|价钱|大小|便宜|贵|小钱|损失|数额|划算|不值|[\d一二三四五六七八九十百千万两几]+\s*[元块]/,
};
const pressureMarker=/催|时间压力|着急|来不及|赶[紧快]|赶时间|错过|机会|限时|截止|可惜|耽误|投入|白费|名额|不甘心|折腾|赶不上|赶不及|被抢|白忙|排队|耗时/;
function supportsReason(text:string,quote:string,id:string){
 const pressure=id.endsWith('-pressure');
 const marker=pressure?pressureMarker:reasonMarkers[id];
 if(!marker?.test(quote)||/^[\d一二三四五六七八九十百千万两几]+\s*[元块]$/.test(quote))return false;
 const masked=hideQuotes(text);
 for(let offset=masked.indexOf(quote);offset>=0;offset=masked.indexOf(quote,offset+1)){
  for(const m of masked.matchAll(/[^，,。；;！!\n]+/g)){
   const clause=m[0],start=m.index,end=start+clause.length;
   const shared=masked.slice(Math.max(offset,start),Math.min(end,offset+quote.length));
   if(!marker.test(shared)||attributed.test(clause)||hypothetical.test(clause))continue;
   if(/不是|并非|没说|从没|不觉得|没觉得|并不|不认为|没有因为|不因|不受|并未|不相信|不信|不打算|没打算|不采信|没采信|无关|不作为|跟我没关系|不能证明|不能说明|不能代表|不代表|没有影响|无法证明/.test(clause))continue;
   if(pressure&&(/没被|没受|未被|未受|不怕|不担心|不急|不着急|不赶时间|没影响|没让我|没关系|没在意|毫无影响/.test(clause)
     ||!/(?:担心|怕|着急|焦急|紧张|赶时间|时间压力|来不及|可惜|不甘心|舍不得|白费|着慌|不想错过|想赶紧|才决定|所以|才同意|只好|受.{0,5}影响|赶着|被催)/.test(clause)))continue;
   return true;
  }
 }
 return false;
}
export function validateReasonFeedback(value:unknown,context:ReflectionContext){
 if(!isReasonFeedback(value)||!context.reason?.text.includes(value.quote)
  ||!context.reason.focuses.some(focus=>focus.id===value.focusId)
  ||!supportsReason(context.reason.text,value.quote,value.focusId))return undefined;
 return {focusId:value.focusId,quote:value.quote};
}
export function validateContextSelection(value:unknown,c:ReflectionContext):Pick<ReviewSelection,"focusIds"|"factorId"|"reasonFeedback"|"trainingId">|null{
 if(!value||typeof value!=="object")return null;const v=value as ReviewSelection;
 if(!Array.isArray(v.focusIds)||!v.focusIds.length||v.focusIds.length>2||new Set(v.focusIds).size!==v.focusIds.length||v.focusIds.some(id=>!c.candidates.some(x=>x.id===id))||!(v.factorId==="insufficient"||c.hypotheses.some(x=>x.id===v.factorId)))return null;
 const reasonFeedback=validateReasonFeedback(v.reasonFeedback,c);
 if(v.reasonFeedback!==undefined&&!reasonFeedback)return null;
 if(v.trainingId!==undefined&&!c.training?.some(t=>t.id===v.trainingId))return null;
 return {focusIds:v.focusIds,factorId:v.factorId,...(v.trainingId?{trainingId:v.trainingId}:{}),...(reasonFeedback?{reasonFeedback}:{})};
}
export function validateReviewSelection(value:unknown,input:ReviewInput){return validateContextSelection(value,reflectionContext(input));}
export const reviewBasis=(input:ReviewInput)=>JSON.stringify(input);
export function practiceSkill(selection:Pick<ReviewSelection,"focusIds"|"factorId">,input:ReviewInput,feedback?:"confirm"|"reject"|"unsure"):Skill{
 const context=reflectionContext(input),factor=context.hypotheses.find(f=>f.id===selection.factorId);
 return factor&&feedback==="confirm"?factor.skill:context.candidates.find(c=>c.id===selection.focusIds[0])?.skill??"independent";
}
