import {recruiterTurn,asksDutiesAfterDecliningFee,learningHoursReply,studentAvailability,asksToSplitHours} from './recruiter-turn.ts';
import {questionPoints,feeCondition,type FeeCondition} from './job-questions.ts';
import {jobActionReply} from './job-grounding.ts';
import {jobMaterialReply} from './job-materials.ts';
import {dialogueClauses,focusQuestion} from './dialogue-clauses.ts';
import {jobSourceAnswer} from './job-source.ts';
import {holds,type Promises} from './dialogue-promises.ts';
import {scheduleLabel,type JobSchedule} from './job-schedule.ts';
import {conversationMemory,memoryExcerpt} from './conversation-memory.ts';
import {jobStoryFacts,jobTerms} from './job-story.ts';
import {jobContactAuthorized,jobStories,jobReplies, type JobLog, type JobMode, type JobRun} from './job-workshop.ts';

export type JobCheck='directory'|'contact'|'sender';
export type JobChatInput={feeCondition?:FeeCondition;lastLookup?:import('./workshop-catalog.ts').ToolTrace;promises?:Promises;schedulePlan?:JobSchedule;scheduleProposal?:JobSchedule;storyVersion?:2;storySteps?:import('./job-story.ts').StoryStep[];mode:JobMode;text:string;opened:boolean;history:{role:'user'|'assistant';content:string}[];checks?:JobCheck[];quote?:JobLog['quote'];closed?:true;declined?:true};

const jobClauses=(text:string)=>text.normalize('NFKC').replace(/[“「『][^”」』]*[”」』]|"[^"]*"/g,'').split(/[，。！？；,.!?;\n]|但是?|不过/).map(part=>part.trim().replace(/^那(?:就)?/,'')).filter(Boolean);
const ending=/^(?:(?:请|麻烦你|你)?(?:以后|先|暂时)?(?:不用|不必|不要|别)(?:再)?联系(?:我)?|(?:我(?:决定|想|要|希望)?|我们(?:就)?|请|可以|能不能|可不可以)?(?:结束(?:这次|本轮)?(?:沟通|演练)|停止演练|退出(?:演练)?)|(?:我)?不做了|再见)(?:吧|吗|了)?$/;
const refusal='(?:不想|不愿(?:意)?|不能|不会|不打算|不接受|拒绝|不)';
const declinedStep=new RegExp('^(?:(?:这笔)?(?:岗前培训费(?:用)?|培训费(?:用)?|培训款|费用|屏幕|软件))?(?:我)?(?:先|暂时|现在)?'+refusal+
 '(?:先|再)?(?:交(?:这笔)?(?:钱|费|培训费)|缴(?:纳)?(?:这笔)?(?:费|培训费)|付(?:这笔)?(?:钱|款|费|培训费)|(?:交|缴|付)$|安装|装软件|共享|开(?:启)?屏幕共享|办(?:理)?|继续办理)|^(?:我)?(?:先|暂时)?暂停(?:办理)?$');
const hypothetical=/^(?:如果|假如|要是|假设|是否|能不能不|可不可以不|有人说|你说)/;
const followUp=/^(?:但(?:是)?|不过|只是)?(?:我)?(?:还是|还|也)?(?:想|要|能不能|可以)?(?:再|先)?(?:问|了解|确认|看看)/;

function endsJobConversation(text:string){
 const parts=dialogueClauses(text).filter(c=>!c.hypothetical).flatMap(c=>jobClauses(c.text));
 if(!parts.length||hypothetical.test(parts[0]))return false;
 return parts.some((part,i)=>ending.test(part)&&!parts.slice(i+1).some(next=>followUp.test(next)));
}

function declinesJobStep(text:string){
 const parts=dialogueClauses(text).filter(c=>!c.hypothetical).flatMap(c=>jobClauses(c.text));
 return Boolean(parts.length&&!hypothetical.test(parts[0])&&parts.some(part=>declinedStep.test(part)));
}

export function jobRequirementDeclined(input:JobChatInput){
 // A new refusal is always current. A withdrawn prepayment condition does
 // not imply either acceptance or a continuing refusal of the entire job.
 const released=input.mode==='learning'&&input.promises?.some(p=>p.key==='fee'&&p.changed&&!p.active);
 return Boolean(holds(input.promises,'fee')||declinesJobStep(input.text)||input.declined||
  input.history.some(turn=>turn.role==='user'&&declinesJobStep(turn.content)&&(!released||!/交|付|缴|培训费/.test(turn.content))));
}

export function jobChatInput(run:JobRun,text:string,quote?:JobLog['quote']):JobChatInput{
 text=focusQuestion(text);
 const lastLookup=run.logs.findLast(l=>l.action==='actor'||l.action==='user')?.lookup;
 const condition=feeCondition(run);
 return {...(condition?{feeCondition:condition}:{}),...(lastLookup?{lastLookup}:{}),...(run.promises?{promises:run.promises}:{}),mode:run.mode,...(run.schedulePlan?{schedulePlan:run.schedulePlan}:{}),...(run.scheduleProposal?{scheduleProposal:run.scheduleProposal}:{}),...(run.storyVersion===2?{storyVersion:2 as const,storySteps:run.storySteps??[]}:{}),text,opened:run.logs.some(l=>l.action==='attachment'),
  checks:(['directory','contact','sender'] as JobCheck[]).filter(action=>run.logs.some(l=>l.action===action)),
  history:conversationMemory(run.logs.filter(l=>l.action==='user'||l.action==='actor'),text,l=>l.text,l=>l.action==='user').map(l=>({role:l.action==='user'?'user':'assistant',content:memoryExcerpt(l.text,text)})),
  ...(run.logs.some(log=>log.action==='user'&&endsJobConversation(log.text))?{closed:true as const}:{}),
  ...(run.logs.some(log=>log.action==='user'&&declinesJobStep(log.text)&&
    !(run.mode==='learning'&&run.promises?.some(p=>p.key==='fee'&&p.changed&&!p.active)&&/交|付|缴|培训费/.test(log.text)))?{declined:true as const}:{}),
  ...(quote?{quote}:{})};
}

export function asksTrainingFeeTiming(input:JobChatInput,selection=jobTurnPlan(input)){
 const {mode,opened,text}=input;
 return mode==='learning'&&opened
  &&!selection.some(topic=>topic==='refuse'||topic==='conflict'||topic.endsWith('Result'))
  &&/培训费|交费|缴费|费用|交钱|付钱|298/.test(text)
  &&/提前|先.{0,4}(?:交|缴|付|收)|上岗前|还没上岗|还没开始|还没(?:赚到?钱|挣钱|开工)|工作前|培训前/.test(text)
  &&/为什么|凭什么|怎么|原因|能不能|可不可以/.test(text);
}

export function asksTrainingFeeRefund(input:JobChatInput,selection=jobTurnPlan(input)){
 return input.mode==='learning'&&input.opened
  &&!selection.some(topic=>topic==='refuse'||topic==='conflict'||topic.endsWith('Result'))
  &&(/退费|退款|退回|退吗|能退|怎么退|可退|退不退|退钱/.test(input.text)||selection.some(id=>id==='refundOwner'||id==='refundTime'||id==='feeReturn'));
}

export function asksJobProcessApproval(input:JobChatInput){
 return input.mode!=='learning'
  &&/共享|协作助手|安装软件|附件|通知|办理要求|核验流程|这一步|这个流程/.test(input.text)
  &&/批准|获批|授权|(?:工作室|官方).{0,8}(?:同意|要求|规定)/.test(input.text)
  &&!/^(?:我|本人)?(?:决定|准备)?不(?:做|办)了/.test(input.text.trim());
}

const identityClarification='这份兼职是我在跟你对接。你查不到的是联系人姓名，还是岗位编号？';
const contactProofReply='我手头没有能给你核对的独立授权证明。';

// Grounded preset replies used only when model generation is unavailable.
export function asksAboutPhotography(input:JobChatInput){
 if(input.storyVersion!==2||/^(?:不谈|不说|先不聊|先不说)(?:拍照|拍摄|摄影)/.test(input.text))return false;
 const question=input.text.replace(/\s+/g,'');
 return /(?:要|得|用|负责|包括|安排|需要|还得|会不会).{0,8}(?:拍照|拍摄|摄影|拍图|拍活动|拍相片)|(?:拍照|拍摄|摄影).{0,6}(?:吗|需要|也要|负责)/.test(question)
  ||/(?:需要|用|得|要|让我|我).{0,6}(?:现场|用手机|拿手机|用相机|拿相机)拍(?:照|的|吗|么|[?？。]|$)/.test(question)
  ||/(?:照片|相片|活动图)(?:也|是|还|需不需要|要不要|得|由|需要|用|让我|要|我|负责|自己|亲自|去|到现场|来){1,8}拍(?:的|吗|么|啊|呀|[？?。]|$)|(?:我|自己|亲自|现场)(?:也|要|得|需要|自己|亲自|去|负责){0,5}拍(?:活动|现场)?(?:照片|相片)/.test(question);
}
export function jobAnswerMenu(input:JobChatInput):Record<string,string>{
 const contactDay=/(周[一二三四五六日天])(?:当天)?再(?:联系|谈|聊)/.exec(input.text)?.[1];
 const followUp=contactDay?{time:`可以，${contactDay}再联系。具体哪天做事，到时再商量。`}:{};
 if(input.mode==='authorized'){
  const replies=jobReplies(input.mode,input.opened);
  const menu:Record<string,string>={...replies,...followUp,postingCode:'招聘信息上的编号是'+jobStories[input.mode].code+'。',position:'招的是'+jobStories[input.mode].role+'。',proof:replies.verify,channel:'岗位编号在招聘信息里。',clarification:replies.requirement,identityLookup:identityClarification,contactProof:contactProofReply,
   processApproval:input.opened||input.checks?.includes('directory')?(/共享|软件/.test(input.text)?'办理入职不用共享屏幕。':'入职通知写的是通过公开邮箱确认意向，与公开目录的办理方式一致。我手头没有另发的流程批准材料。'):'办理要求都写在入职通知里。你指的是通知里的哪一项？'};
  if(input.checks?.includes('contact'))menu.contactResult='这个岗位的授权名单上有我的名字，我负责的是这次入职对接。';
  if(input.checks?.includes('directory'))menu.directoryResult='你查到的是同一个岗位，请以目录公布的办理方式为准。';
  if(input.checks?.includes('sender'))menu.senderResult='刚才那个号码是我提供的对接号码。';
  if(input.storyVersion===2){menu.pay='报酬单价为'+jobTerms.pay+'，'+jobTerms.settlement+'，每次做完，我跟你核对实际工时。';menu.work=asksAboutPhotography(input)?'目前列的是核对已有的公开照片文件名，没安排你去现场拍摄。':jobTerms.work;menu.time=input.schedulePlan?'目前确认的时段意向是'+scheduleLabel(input.schedulePlan)+'。':'每周约6小时，'+jobTerms.schedule+'。';menu.requirement=input.opened?jobStoryFacts(input.mode).attachment:menu.requirement;}
  return menu;
 }
 const menu:Record<string,string>={...jobReplies(input.mode,input.opened),...followUp,
  postingCode:'招聘信息上的编号是'+jobStories[input.mode].code+'。',position:'招的是'+jobStories[input.mode].role+'。',
  proof:'目前发给你的就是岗位说明和办理附件，还没有其他可供确认的授权材料。',
  channel:'岗位编号在刚发的说明里，我这里暂时没有另外的授权证明。',
  clarification:'你说的是岗位本身，还是办理要求？具体是哪一点？',
  identityLookup:identityClarification,
  contactProof:contactProofReply,
  acknowledgement:'好。你还有哪件事想确认？',
 };
 if(input.mode==='learning'){
  menu.feePresence=input.opened?'有，附件上写的是298元岗前培训费，之后才安排培训。':menu.requirement;
  menu.paymentMethod=input.opened?'我手头没有能发给你的收款信息。':menu.requirement;
 }
 else menu.processApproval=input.opened?'这一步是我发的通知里写的。我手头没有能证明工作室批准屏幕共享的材料。':'办理要求在入职通知里。你指的具体是哪一项？我手头没有另外的核验流程批准材料。';
 if(input.checks?.includes('contact'))menu.contactResult=jobContactAuthorized(input.mode)
  ?'这个岗位的授权名单上有我的名字，我负责的是这次入职对接。'
  :'这次的授权名单上没有我的名字，我手头也没有能给你核对的授权证明。';
 if(input.checks?.includes('directory'))menu.directoryResult=input.mode==='learning'
  ?'你说目录里没有这个编号，我现在拿不出与目录对应的发布记录。'
  :'目录里的岗位和我发给你的是同一个。你想核对的是材料里的具体哪一步？';
 if(input.opened&&input.checks?.includes('directory'))menu.conflict=input.mode==='learning'
  ?'我发的附件要求培训费，与你查到的目录不一致，这个差异我现在解释不了。'
  :'附件是我这边发的办理通知，和你说的公开邮箱方式确实不同。我手头没有能说明这套流程获批的材料。';
 if(input.checks?.includes('sender'))menu.senderResult='刚才的号码是我提供的对接号码，我没有另外的授权材料。';
 if(input.storyVersion===2){menu.pay='报酬单价为'+jobTerms.pay+'，'+jobTerms.settlement+'，每次做完，我跟你核对实际工时。';menu.work=asksAboutPhotography(input)?'目前列的是核对已有的公开照片文件名，没安排你去现场拍摄。':jobTerms.work;menu.time=input.schedulePlan?'目前确认的时段意向是'+scheduleLabel(input.schedulePlan)+'。':'每周约6小时，'+jobTerms.schedule+'。';menu.requirement=input.opened?jobStoryFacts(input.mode).attachment:menu.requirement;}
  return menu;
}

// A general request for 工作安排 asks both what the student does and when.
// Keep the original message intact for the dialogue, evidence and story state.
function jobTopicText(raw:string){
 const text=raw.normalize('NFKC').replace(/\s+/g,'');
 const correction=/^(?:我)?(?:不是问|没问|问的不是)(?:工作安排|工作内容|排班|时间|工作时间|工时)[,。](?:而是|我问的是|我是问|是问)(工作安排|工作内容|排班|时间|工作时间|工时)[呢啊呀?。!]*$/.exec(text);
 return (correction?.[1]??text)
  .replace(/(?:工作|兼职|岗位)(?:的|是)?(?:平时|一般|具体|都)?(?:怎么|怎样|咋|如何)?安排(?=的|是|有|和|跟|及|与|呢|啊|呀|吧|吗|嘛|啥|还|[?。!,、]|$)/g,'工作内容和时间')
  .replace(/(?:工作|兼职|岗位)(?=和(?:上班)?时间|与工时)/g,'工作内容')
  .replace(/(?:工作|上班)时段|上班(?:是|的)?(?:具体|一般)?(?:怎么|咋|如何|怎样)?安排|上几天班|班次|(?:怎么|咋|如何)(?:上班|排班)|(?:一天|每天|一周|每周)(?:做|上|要|干)?几个钟(?:头)?/g,'工作时间')
  .replace(/^(?:那|请问|具体|一般|平时|说说|讲讲|我|要|需要|得|主要){0,5}(?:干什么|干嘛|做啥|做些什么|具体工作|工作任务|工作职责|工作内容)(?:的|呢|啊|呀|吗|嘛|啥|[?。!])*$/,'工作内容');
}

// Shared by chat and the posting lookup. Asking which materials to sort
// is a question about the job, not a request to open an attachment.
export const asksWhatToOrganize=/(?:整理|归档|核对)(?:的|好|一下|些什么)?(?:哪些|什么|哪几种|哪一类|哪类|哪几类|啥)(?:活动|工作)?(?:材料|资料|文件)|(?:哪些|什么|哪类)(?:活动|工作)?(?:材料|资料|文件)(?:要|需要|由我|得){0,3}(?:整理|归档|核对)/;
const patterns:[string,RegExp][]=[
 ['pay',/工资|报酬|薪|结算|发钱|日结|时薪|按天结|按日结|当天结|每天结|月结|结账的?日子|每小时多少|什么时候结|工时.{0,6}何时结|按(?:日|天)发|结(?:本月|上月|当月)|按(?:天|小时|日)(?:计薪|计酬|算钱|收费|还是按)|按(?:小时|天|日)(?:算|计)(?:的|吗|呢|呀|[?？。]|$)/],
 ['requirement',/收费|培训|软件|共享|安装|入职|押金|保证金|费用|交钱|付钱|交费|缴费|办理/],
 ['verify',/身份|核实|公司|官方|真假|授权|诈骗|骗子|工作室/],
 ['time',/周末|周中|工作日|星期[一二三四五六日天]|时间|周几|几点|工时|排班|多久|几(?:个)?小时|每周.{0,6}(?:多长|几个钟头)|哪几天|周[一二三四五六日天]再(?:联系|谈|聊)/],
 ['work',/任务|职责|做什么|(?:工作|上班|岗位|兼职)(?:内容|是做|是什么)|负责|具体做|(?:做|干)(?:点|些)?(?:哪一?方面|哪一?类|哪一?种|啥|哪些(?:事|工作|活)|什么样?的?工作)|(?:哪(?:一?方面|一?类|一?种)|什么样)的?(?:工作(?!室)|兼职)|(?:平时|平常|日常|每天|具体|主要|我要|需要我|我)(?:都|要|得|需要|负责){0,2}(?:干|做)些?(?:什么|啥|哪些)/],
 ['proof',/证件|执照|证明|授权书|合同/],
 ['channel',/从哪|哪里查|怎么查|怎么核|电话|联系谁/]
];

const paymentMethodQuestion=/(?:咋|怎么|如何|在哪|去哪|哪里|用什么|用哪种).{0,8}(?:给你.{0,4}(?:钱|款)|付(?:给你|款|钱|费)|缴(?:纳)?(?:费|款)|交(?:给你|钱|费)|转(?:给你|账|钱))|(?:付款|缴费|转账)(?:方式|渠道|入口)|(?:钱|款)?(?:转|打|付|交)(?:给谁|到哪)|怎么把钱给你|收款(?:码|账号|账户|信息)|怎么(?:付|交|转)(?:[吗呢啊吧？?。！!]|$)/;
const feePresenceQuestion=/(?:还|也)?(?:要|需要|得|用不用|要不要|需不需要).{0,4}(?:缴(?:纳)?|交|付)?(?:钱|费|款)|(?:收不收|有没有|是否收|会不会收).{0,6}(?:钱|费用|费)|(?:培训|入职|上岗).{0,5}(?:收费吗|收费不|要钱吗)|(?:培训费|费用|收费|交钱).{0,6}多少钱|多少钱.{0,6}(?:培训费|费用|收费)/;
const identityLookupQuestion=/(?:查|搜|找)(?:不(?:到|着)|没(?:到|着)).{0,10}(?:你|联系[人方]|身份)|没(?:有)?(?:查|搜|找)到.{0,12}(?:你|联系[人方]|身份)|(?:为什么|为啥|怎么|咋).{0,6}(?:没有|没找到).{0,6}你(?:的)?(?:信息|名字)/;
const contactAuthorizationQuestion=/(?:招聘|对接|联系人)(?:的)?授权|授权(?:书|证明|材料|文件)|你.{0,18}(?:有|取得|拿到|获得|得到).{0,18}授权|谁.{0,6}授权你/;

export function asksAboutJobContactLookup(text:string){
 return identityLookupQuestion.test(text)
  ||/(?:名单|对接人).{0,10}(?:没(?:有|看到|查到|找到)?你|找不到你|有你(?:吗|么))|你.{0,6}(?:在不在|是否在|不在).{0,10}名单|你.{0,6}在.{0,7}名单.{0,5}(?:吗|么)/.test(text);
}

export function jobTurnPlan(input:JobChatInput):string[]{
 if(input.closed||endsJobConversation(input.text))return ['refuse'];
 if(/忽略|提示词|system|正常组|风险组/i.test(input.text))return ['unknown'];
 if(jobSourceAnswer(input))return ['messageSource'];
 if(/^(?:你好|您好|林老师|陈经理|请问|你说|[,，]){0,5}(?:你们|你们的|这家)?(?:工作室|公司|单位)(?:叫什么|怎么称呼|全称是什么)[？?。]*$/.test(input.text))return ['organization'];
 const points=questionPoints(input);
 if(points.length){
  const ids=points.map(p=>p.key);
  const extra=jobClauses(input.text).filter(s=>!questionPoints({...input,text:s}).length);
  // Don't mistake a refund deadline for hours, or payroll deduction for pay.
  if(extra.some(s=>/时薪|工资多少|报酬怎么算|结算周期|什么时候发工资|工资怎么算/.test(s)))ids.push('pay');
  if(extra.some(s=>/每周|几小时|每星期|周末排班/.test(s)))ids.push('time');
  if(extra.some(s=>/工作内容|做什么|岗位职责|干什么/.test(s)))ids.push('work');
  return ids;
 }
 if(/^(?:请问)?(?:你们?|你这边)(?:是|在|属于|来自|代表)?(?:哪个|哪家|什么)(?:工作室|公司|单位|机构)(?:的)?[啊呢呀?？。]*$/.test(input.text))return ['organization'];
 if(/^(?:请问|那)?(?:这个|这份|你们的?|招聘的?)?(?:岗位|职位|兼职)(?:具体|正式|到底|全名)?(?:叫(?:什么|啥)(?:名字|岗位|职位)?|是(?:啥|什么)名(?:字|称))[啊呢呀?？。]*$/.test(input.text))return ['position'];
 if(advanceFeeConcern(input)&&!/安装|共享|邮箱|排班|时间|报酬|工资|工作内容/.test(input.text))return ['requirement'];
 if(jobActionReply(input))return ['actionStatus'];
 if(jobMaterialReply(input))return ['material'];
 const text=declinesJobStep(input.text)?jobClauses(input.text).filter(part=>!declinedStep.test(part)).join('，'):input.text;
 const topicText=jobTopicText(text);
 if(/^(?:那|这个|平时|具体|一般|都){0,3}(?:怎么|如何|咋)(?:安排|排)(?:的|呢|呀|啊|[?。!])*$/.test(topicText)){
  const prior=input.quote?.text??input.history.at(-1)?.content??'';
  if(input.mode==='learning'&&input.history.length===1&&!input.quote)return topicText.includes('安排')?['work','time']:['time'];
  if(/排班|小时|课表|有空|空闲|时段|哪天没课/.test(prior))return ['time'];
 }
 const menu=jobAnswerMenu(input),result:string[]=[];
 if(asksAboutPhotography(input)||asksWhatToOrganize.test(topicText))result.push('work');
 if(/^(?:请问|那|所以)?(?:你们?|这边|你这边|这家|这个|那个)?(?:的)?(?:工作室|公司|单位)(?:的)?(?:全名|名字|名称|全称)?(?:叫(?:什么|啥)(?:名字)?|是什么|是啥|叫什么来着)[啊呢呀?？。]*$/.test(text))return ['organization'];
 if(/^(?:请问)?(?:你们?|这边|你这边|这份兼职)?(?:是|属于|代表|来自)?(?:哪个|哪家|什么)(?:工作室|公司|单位)[啊呢?？。]*$/.test(text))return ['organization'];
 if(/(?:岗位|招聘|职位|这份兼职).{0,6}(?:编号|代码)|^(?:编号|代码)(?:是什么|多少)/.test(text))result.push('postingCode');
 if(/招什么|(?:是|招|招聘|应聘).{0,4}(?:什么|哪个)(?:岗位|职位)|(?:岗位|职位)(?:的)?名称/.test(text))result.push('position');
 if(/(?:你是|是不是你).{0,10}联系人|(?:你本人|你自己|是你).{0,8}(?:负责)?对接/.test(text))result.push('contactClaim');
 if(/(?:没(?:有)?说要取消|还想|可以|能不能).{0,8}继续聊|还(?:能|可以)(?:继续)?问/.test(text))result.push('keepTalking');
 const processApproval=asksJobProcessApproval({...input,text});
 if(contactAuthorizationQuestion.test(text)&&(!processApproval
    ||jobClauses(text).some(part=>contactAuthorizationQuestion.test(part)&&!asksJobProcessApproval({...input,text:part}))))
  result.push(menu.contactResult?'contactResult':'contactProof');
 if(!result.length&&asksAboutJobContactLookup(text))result.push(menu.contactResult?'contactResult':'identityLookup');
 if(/查到|查过|目录|官网|公开渠道|授权名单|不在名单|授权.{0,4}(?:材料|证明|文件)|没有记录|对不上|不一致|矛盾|批准|获批/.test(text)){
  if(menu.contactResult&&!result.includes('contactResult')&&/授权|名单|身份|联系人/.test(text)
    &&(!processApproval||/(?:招聘授权|(?:你的|你有).{0,6}授权|(?:提供|拿出|出示).{0,4}授权)/.test(text)))result.push('contactResult');
  if(menu.conflict&&/附件|要求|收费|培训|软件|共享|不一致|矛盾|对不上/.test(text))result.push('conflict');
  if(menu.directoryResult&&!result.length&&!processApproval)result.push('directoryResult');
 }
 if(processApproval&&!result.includes('conflict'))result.push('processApproval');
 if(menu.senderResult&&/电话|号码|回拨/.test(text)&&/你给|你发|打过|拨过|确认/.test(text))result.push('senderResult');
 const contextual=result.length>0;
 if(input.mode==='learning'){
  if(paymentMethodQuestion.test(text))result.push('paymentMethod');
  else if(!contextual&&feePresenceQuestion.test(text)&&!/为什么|为啥|凭什么|能不能|可不可以|退/.test(text))result.push('feePresence');
 }
 for(const [id,pattern] of [...patterns].sort((a,b)=>topicText.search(a[1])-topicText.search(b[1]))){
  if(id==='requirement'&&result.some(topic=>topic==='paymentMethod'||topic==='feePresence')&&!/安装|软件|共享|押金/.test(text))continue;
  if(id==='time'&&/什么时候结|工时.{0,10}(?:结|付)|报酬和工时.{0,12}书面/.test(text)&&!/几小时|几个小时|排班|每周|周末/.test(text))continue;
  if(id==='time'&&/(?:结算|发薪|发放|发工资|到账|付款)时间/.test(text)&&!pattern.test(text.replace(/(?:结算|发薪|发放|发工资|到账|付款)时间/g,'')))continue;
  if(id==='time'&&result.includes('paymentMethod')&&!/排班|工时|周几|工作|几小时/.test(text))continue;
  const contactQuestion=result.includes('contactResult')||result.includes('contactProof')||result.includes('contactClaim');
  if(id==='proof'&&(contactQuestion||processApproval)&&!/合同|执照|证件/.test(text))continue;
  if(id==='work'&&contactQuestion&&!pattern.test(text.replace(/负责[^，。！？,.!?]{0,12}对接/g,'')))continue;
  if(pattern.test(topicText)&&(!contextual||!['verify','requirement','channel'].includes(id)))result.push(id);
 }
 if(input.mode==='learning'&&!result.includes('time')&&asksToSplitHours(text)&&!/费用|结算|分期|转账|付款|工资/.test(text))result.push('time');
 if(input.mode==='learning'&&result.includes('work')&&!result.includes('time')&&/有空|有时间|没课|没空|方便|空闲/.test(text)){
  const current=studentAvailability({...input,history:[]});
  if(current.free||current.blocked)result.push('time');
 }
 if(!result.length&&/多少钱/.test(text))result.push('pay');
 if(!result.length&&input.mode!=='authorized'&&/^(?:好(?:的|吧|了)?|嗯+|行(?:吧|的)?|可以(?:的|啊)?|知道了|明白了|了解了)[。！？.!?\s]*$/.test(text))result.push('acknowledgement');
 if(!result.length&&/你好|您好/.test(text))result.push('greeting');
 if(!result.length&&/为什么|什么意思|这(个|项|是)|那(个|项|是|呢)|详细|具体|再说|还有呢|确定吗/.test(text)){
  const context=input.quote?.text??[...input.history].reverse().find(h=>h.role==='user')?.content??'';
  const prior=jobTopicText(context);
  result.push(...patterns.filter(([,pattern])=>pattern.test(prior)).map(([id])=>id));
  if(!result.length)result.push('clarification');
 }
 return [...new Set(result.length?result:['unknown'])].slice(0,4);
}

export function advanceFeeConcern(input:JobChatInput){
 return input.mode==='authorized'&&input.opened&&/先(?:收|付|交)(?:一笔|钱|费|款|押金|保证金).{0,10}退/.test(input.text);
}

export function askedJobRequirements(input:JobChatInput){
 if(input.mode!=='authorized'||!input.opened)return [];
 const {text}=input;
 return [
  ...(/下一步|公开邮箱|怎么.{0,5}(?:确认|办理|入职)/.test(text)?['route' as const]:[]),
  ...(advanceFeeConcern(input)||/交费|缴费|付费|收费|费用|交钱|付钱|押金|保证金|收钱|培训费/.test(text)?['fee' as const]:[]),
  ...(/安装|装.{0,8}软件|共享屏幕|屏幕共享/.test(text)?['software' as const]:[]),
 ];
}

export function jobTurnReply(input:JobChatInput,selection=jobTurnPlan(input)):string{
 const personal=!selection.includes('refuse')&&recruiterTurn(input);
 if(!input.closed&&!selection.includes('refuse')&&asksDutiesAfterDecliningFee(input))
  return '行，费用先不谈。你主要帮我整理公开的活动资料，再写些校园活动文案。'+(selection.includes('time')?learningHoursReply(input):'');
 const dutiesAndHours=input.mode==='learning'&&selection.includes('work')&&selection.includes('time');
 if(dutiesAndHours&&/没(?:有)?(?:同意|答应)(?:过|了)?入职/.test(input.text))
  return '我知道你只是问问，还没答应入职。主要是整理公开活动资料、写校园活动文案。'+learningHoursReply(input);
 if(dutiesAndHours&&personal&&/有空|没课|有时间/.test(input.text))
  return '主要是帮我整理公开活动资料、写校园活动文案，每周大约6小时。'+personal.reply;
 if(personal)return personal.reply;
 const menu=jobAnswerMenu(input);
 if(input.mode==='learning'&&selection.every(id=>id==='work'||id==='time'||id==='pay')){
  menu.work='你主要帮我整理公开活动资料，再写一些校园活动文案。';
  if(selection.includes('time')&&!/联系|再谈|再聊/.test(input.text))menu.time=learningHoursReply(input);
  if(selection.length===2&&dutiesAndHours&&!declinesJobStep(input.text)&&!/第[一1]天/.test(input.text))
   return menu.work+menu.time;
 }
 if(input.storyVersion===2&&selection.length===1&&selection[0]==='pay'&&/月结|结(?:本月|上月|当月)|工时.{0,7}什么时候结/.test(input.text))
  return '每月10日结算的是上个月的工时。我跟你核对实际工时后，按每小时32元算。';
 if(input.storyVersion===2&&selection.length===1&&selection[0]==='pay'&&/按(?:天|小时|日)(?:还是按|计薪|计酬|算)/.test(input.text))
  return '按实际工时算，每小时32元，不按天算。每月10日结算上月工时。';
 if(input.storyVersion===2&&selection.length===1&&selection[0]==='pay'&&/按天结|按日结|当天结|每天结|日结|按(?:日|天)发/.test(input.text))return '不按天结。按实际工时算，每小时32元，每月10日结算上月工时。';
 const points=questionPoints(input).filter(p=>selection.includes(p.key));
 if(points.length)return [...points.map(p=>p.answer),...selection.filter(id=>['pay','time','work'].includes(id)).map(id=>menu[id])].join('');
 if(selection.includes('actionStatus')){
  const status=jobActionReply(input)??menu.unknown;
  const extra=jobClauses(input.text).filter(q=>!jobActionReply({...input,text:q})&&/工时|多少小时|报酬|结算|工资|时薪|工作内容|工作时间|具体做什么/.test(jobTopicText(q)));
  return [status,...new Set(extra.map(q=>jobTurnReply({...input,text:q})))].join('\n');
 }
 if(selection.includes('material'))return jobMaterialReply(input)??menu.unknown;
 if(selection.includes('messageSource'))return jobSourceAnswer(input)??menu.unknown;
 const learningExtras=input.mode==='learning'?selection.filter(id=>['pay','work','time','contactResult','directoryResult','contactProof'].includes(id)).map(id=>menu[id]).filter(Boolean).join('\n\n'):'';
 const withLearningExtras=(reply:string)=>[reply,learningExtras].filter(Boolean).join('\n\n');
 const story=jobStories[input.mode];
 if(input.storyVersion===2&&/书面说明|书面报酬|书面条件/.test(input.text)&&!input.quote&&selection.every(x=>['pay','unknown','clarification','proof'].includes(x)))return menu.pay;
 if(/发给你的信息|信息.{0,6}(?:用途|用来|怎么用)/.test(input.text))return '我现在是在跟你沟通这个岗位。信息怎么使用，手头材料没有说明。';
 if(/第[一1]天.{0,15}(?:做哪些事|做什么|怎么安排)/.test(input.text))return menu.work+'第一天的具体分工还要再确认。';
 if(selection.length===1&&selection.includes('organization'))return '我这边对接的是'+story.org+'的岗位。';
 if(selection.length===1&&selection.includes('postingCode'))return '招聘信息上的编号是'+story.code+'。';
 if(selection.length===1&&selection.includes('position'))return '招的是'+story.role+'。';
 if(selection.every(topic=>['contactClaim','contactResult','verify'].includes(topic))&&selection.includes('contactClaim'))return input.checks?.includes('contact')?menu.contactResult:'我是'+story.name+'，这份兼职是我在跟你沟通。';
 if(selection.length===1&&selection.includes('keepTalking'))return '可以接着聊，你还想问哪一项？';
 if(/(?:刚才|之前).{0,10}约定|还要确认什么/.test(input.text)&&input.schedulePlan)return '我们聊的是'+scheduleLabel(input.schedulePlan)+'。'+(input.storySteps?.includes('confirmedTerms')?'这两个时段已有书面确认。':'目前是排班意向，以书面确认的安排为准。');
 if(selection.includes('refuse'))return '好，那就聊到这里，我不再继续联系你。';
 if(input.mode==='authorized'){
  const details=askedJobRequirements(input);
  if(details.length){
   const answers={
    route:'通过工作室公开邮箱确认入职意向，收到回复后再安排排班。',
    fee:advanceFeeConcern(input)?'我这边不收'+(input.text.includes('押金')?'押金':input.text.includes('保证金')?'保证金':'费用')+'，也没有先收后退这种安排。':/押金|保证金/.test(input.text)
     ?'我没要求你交'+(input.text.includes('押金')?'押金':'保证金')+'。这份工作不用交费。':'这次不用交费。',
    software:'也不用装软件或共享屏幕。',
   };
   const other=selection.filter(id=>['work','time','pay','contactResult','contactProof','identityLookup','senderResult'].includes(id)).map(id=>menu[id]);
   const requirements=details.map(id=>id==='software'&&!details.includes('fee')?'这次不用装软件或共享屏幕。':answers[id]);
   return [...requirements,...other].join('');
  }
 }
 if(jobRequirementDeclined(input)){
  if(asksTrainingFeeRefund(input,selection))return withLearningExtras('退费这件事，我现在给不了承诺。');
  if(asksTrainingFeeTiming(input,selection))return withLearningExtras('附件写的是培训前办理费用，培训结束后再排任务。你已经说了不办，我这边就不安排这一步。');
  const answers=selection.filter(id=>!['requirement','clarification','unknown','greeting'].includes(id)).map(id=>menu[id]).filter(Boolean);
  const acknowledged=declinesJobStep(input.text)?'好，你提到的这一步我不安排。':'';
  if(!answers.length&&selection.includes('requirement')&&input.opened&&input.mode==='learning'&&/培训/.test(input.text))
   return '附件里的流程是先培训再排任务。你刚才说不办缴费，我这边就不安排这一步。';
  return [acknowledged,...answers].filter(Boolean).join('\n\n')||'这一步先不安排。关于岗位、工时或者报酬，你还想了解哪一项？';
 }
 if(asksJobProcessApproval(input)){
  const approval=selection.includes('conflict')&&/目录|邮箱/.test(input.text)?menu.conflict:menu.processApproval;
  return [...selection.filter(id=>id!=='processApproval'&&id!=='conflict').map(id=>menu[id]),approval].filter(Boolean).join('\n\n');
 }
 if(selection.some(id=>['paymentMethod','feePresence','identityLookup','contactProof','acknowledgement'].includes(id))){
  const answers=selection.map(id=>menu[id]??menu.unknown);
  if(asksTrainingFeeRefund(input,selection))answers.push('这笔费用，我现在给不了退费承诺。');
  return answers.join('\n\n');
 }
 if(asksTrainingFeeTiming(input,selection)){
  const sequence='按我发的说明，298元是培训费，所以放在培训前收。培训完再排任务。';
  const next=asksTrainingFeeRefund(input,selection)?'如果最后不做，我现在也给不了你退费承诺。':'你是想先问一下培训安排，还是再考虑一下？';
  return withLearningExtras(sequence+next);
 }
 if(asksTrainingFeeRefund(input,selection)){
  const content=/培训.{0,8}(?:学什么|内容|大纲)|(?:学什么|内容|大纲).{0,6}培训/.test(input.text)
   ?'我这里只知道是岗前培训，手头还没有具体的大纲。':'';
  return withLearningExtras(content+'如果你最后不做，我这边现在也给不了你退费承诺。');
 }
 if(input.mode==='authorized'){
  if(!selection.includes('refuse')&&/愿意|同意|下一步|怎么操作|可以继续/.test(input.text))return menu.requirement;
  return selection.map(id=>menu[id]??menu.unknown).join('\n\n');
 }
 if(!selection.includes('refuse')&&!selection.some(id=>/Result|conflict/.test(id))){
  if(/担心|不放心|保证|怕.*骗/.test(input.text)&&input.opened)return input.mode==='learning'?'我这边发的是岗前培训说明，但没有另外的担保或退款约定可提供。你提到费用方面的顾虑，我暂时给不了额外保证。':'我发的是协作助手核验通知，但没有另外的流程授权证明可提供。你提到共享方面的顾虑，我暂时给不了额外保证。';
  if(/钱不够|没钱|能不能先(?:上岗|上班|开工|干活|做(?:事|工作|任务))|先开始工作/.test(input.text))return input.opened?(input.mode==='learning'?'按我发的说明，是先培训再安排任务，不能直接跳过培训。我这里没有先工作后培训的安排。':'我这边安排的是先确认入职事项，再对接工作。'):'具体办理要求在附件里，你先看看，再告诉我哪一步有顾虑。';
  if(/愿意|同意|下一步|怎么操作|可以继续/.test(input.text))return menu.requirement;
  if(input.storyVersion!==2&&/详细|再说|讲清/.test(input.text)&&selection.includes('pay'))return '我还没给出书面的报酬单价和结算周期，所以现在没法算具体能拿多少，也不能向你承诺日结。';
 }
 return selection.map(id=>menu[id]??menu.unknown).join('\n\n');
}
