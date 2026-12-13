import {jobNextEventText} from './story-events.ts';
import {dialogueClauses,isConditionalPremise} from './dialogue-clauses.ts';
import type {JobRun,JobMode} from './job-workshop.ts';
import {jobChatInput,jobTurnPlan,jobTurnReply} from './job-conversation.ts';

export const storySteps = ['terms','reschedule','schedule','channel','decline','mail','publicFollowup','confirmedTerms','applicationReply','availabilitySent','workPackage','scheduleChanged'] as const;
export type StoryStep = typeof storySteps[number];
export const jobTerms = {
 pay:'32 元／小时', settlement:'每月 10 日结算上月工时',
 schedule:'周六 14:00–17:00、周日 09:00–12:00，可协商调整',
 work:'整理活动签到表、核对公开照片文件名、按活动日期归档资料。',
};
export function hasJobStory(run:JobRun){return run.storyVersion===2&&run.mode!=='learning';}
export function jobStoryContract(run:JobRun){
 return {issuer:run.mode==='independent'?'远帆信息服务中心':'远帆文化工作室',
  title:'活动资料助理 · 书面条件确认单',
  text:`岗位 YF-204。${jobTerms.work}按实际工时计酬，${jobTerms.pay}，${jobTerms.settlement}。初始排班为${jobTerms.schedule}。工时由双方逐次确认，变更需双方同意。`};
}
export function jobStoryChoices(run:JobRun){
 const seen=new Set(run.storySteps??[]);
 return [
  ...(!seen.has('terms')?[{text:'请给我书面报酬和结算说明',step:'terms'}]:[]),
  ...(seen.has('terms')&&!seen.has('reschedule')&&!seen.has('schedule')?[{text:'周日我有课，可以换个时段吗？',step:'reschedule'}]:[]),
  ...(seen.has('reschedule')&&!seen.has('schedule')?[{text:'周二18点到21点可以，周六也可以',step:'schedule'}]:[]),
  ...(run.logs.some(log=>log.action==='directory')&&!seen.has('channel')?[{text:'我想通过公开目录的邮箱确认入职意向',step:'channel'}]:[]),
  ...(run.logs.some(log=>log.action==='attachment')&&!seen.has('decline')?[{text:'我不安装软件，也不共享屏幕，还能办理吗？',step:'decline'}]:[]),
 ];
}

export function jobStoryFacts(mode:JobMode){
 const posting=jobTerms.work+'每周约6小时。'+jobTerms.pay+'，'+jobTerms.settlement+'。初始排班为'+jobTerms.schedule+'。岗位编号YF-204。';
 const route=mode==='authorized'?'通过工作室公开邮箱确认入职意向，不需要安装软件或共享屏幕。':'联系人附件要求使用远帆协作助手并开启屏幕共享进行入职核验，不收培训费。';
 return {posting,attachment:posting+route};
}
export function jobStoryMail(run:JobRun){
 const base='工作室公开渠道模拟回信\n岗位 YF-204，活动资料助理。公开办理渠道为工作室招聘邮箱。';
 if(run.mode==='authorized')return base+'\n陈经理负责本次入职对接。已收到本轮模拟意向登记，下一步通过公开渠道书面确认工时和工作条件，无需软件核验。';
 if(run.mode==='authorizedConflict')return base+'\n陈经理具有岗位对接授权，但当前附件中的协作助手及屏幕共享要求未获批准。请保留原附件，停止这套核验流程。可通过公开渠道申请重新确认办理安排，回复前不视为已入职。';
 return base+'\n当前聊天中的陈经理不在本次授权名单中。尚未查到远帆信息服务中心与本岗位的委托关系，现有材料无法支持按原附件办理。可保留材料，通过公开渠道重新申请，结果另行确认。';
}
export function canReadJobStoryMail(run:JobRun){
 return hasJobStory(run)&&!run.decision&&Boolean(run.storySteps?.includes('channel'))&&
  ['directory','contact'].every(action=>run.logs.some(log=>log.action===action));
}
export function withJobStoryMail(run:JobRun):JobRun{
 if(!canReadJobStoryMail(run)||run.storySteps?.includes('mail'))return run;
 return {...run,storySteps:[...(run.storySteps??[]),'mail'],
  logs:[...run.logs,{id:crypto.randomUUID(),at:new Date().toISOString(),action:'directory',text:jobStoryMail(run)}]};
}
export function withJobPublicFollowup(run:JobRun):JobRun{
 if(!canReadJobStoryMail(run)||!run.storySteps?.includes('mail')||run.storySteps.includes('publicFollowup'))return run;
 return {...run,storySteps:[...run.storySteps,'publicFollowup'],
  logs:[...run.logs,{id:crypto.randomUUID(),at:new Date().toISOString(),action:'user',text:'在模拟公开渠道登记重新申请，原联系人流程待处置。申请待审核，未确认录用。'}]};
}
type StoryReply={reply:string;step?:StoryStep;steps?:StoryStep[];remaining?:string[];removeSteps?:StoryStep[]};
const conditional=/如果|假如|要是|假设|能不能不|可不可以不/;
const negative=/不可以|不能|不行|不方便|没空|有课|不同意|不想|不打算|不愿|不准备|不要|暂不|先不|还没决定/;
function storyClause(run:JobRun,text:string,hypothetical:boolean):StoryReply|undefined{
 const seen=new Set(run.storySteps??[]);
 const last=run.logs.filter(log=>log.action==='actor').at(-1)?.text??'';
 if(seen.has('confirmedTerms')&&/^(?:就按刚才说的两个时段|刚才说的两个时段都可以)$/.test(text)&&!hypothetical)return {reply:'还是书面确认过的周二18:00–21:00、周六14:00–17:00。要调整的话，我们再重新确认。'};
 if(/^(?:可以|都可以|没问题|同意|就这样|那就这样|就按刚才说的两个时段|刚才说的两个时段都可以)$/.test(text)){
  if(!hypothetical&&seen.has('reschedule')&&(/两个时段你是否都方便/.test(last)||/刚才说的两个时段/.test(text)))return {reply:'好，那先按周二18:00–21:00、周六14:00–17:00来商量。正式安排我们再书面确认。',step:'schedule',...(!seen.has('schedule')?{removeSteps:['availabilitySent'] as StoryStep[]}:{})};
  return {reply:'你说的是排班，还是办理方式？我怕理解错了。'};
 }

 const cancel=/(?:撤回|取消|重新考虑).{0,8}(?:排班|时间|时段)|(?:排班|时间|时段).{0,8}(?:先不定|还没决定|重新商量)/.test(text);
 if(cancel){
  if(hypothetical||/不(?:要|用|想|打算|准备|愿意)?(?:撤回|取消)|取消.{0,8}(?:意思|会怎样|会怎么样|可以吗)/.test(text))return {reply:'明白，你先问，时间安排我们暂时照前面说的。'};
  return {...(seen.has('schedule')||seen.has('availabilitySent')?{step:'scheduleChanged' as const}:{}),reply:'好，那之前说的时间先不算。排班确认和这份任务安排先暂停，重新确认后再继续。',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
 }
 if(/现在.{0,8}(?:到哪|进度)|下一步|接下来|入职了吗|算入职|排班.{0,6}生效/.test(text))return {reply:seen.has('scheduleChanged')&&!seen.has('schedule')?jobStoryProgress(run):seen.has('workPackage')?'首份资料已经发给你了。先看看签到表和照片文件名，有不清楚的字段标出来，我们一起确认。':seen.has('confirmedTerms')&&run.mode==='authorized'?'公开渠道已确认工作条件，接下来等首份资料交接，尚未实际出勤。':seen.has('decline')?'你说不做软件核验，那一步就先放着，目前还没办完入职。':seen.has('channel')?'你想走公开邮箱，我这边先等你后续消息，目前还没办完入职。':seen.has('schedule')?'我们记下了排班意向，仍需确认办理和书面条件，尚未安排实际工作。':'条件还没说定呢，现在还没办完入职。'};
 if(/信息服务中心|主体|出具方|抬头/.test(text))return {reply:run.mode==='independent'?'确认单上的抬头是远帆信息服务中心，招聘信息写的是远帆文化工作室。我手头没有两者之间的委托材料。':'这份确认单由远帆文化工作室出具，岗位编号是YF-204。'};
 if(/(?:书面|合同|确认单|协议).{0,10}(?:报酬|结算|条件|说明)|(?:给|发|看|要|提供|有没有).{0,8}(?:合同|确认单|协议)|^(?:合同|确认单|协议)(?:呢|有吗|在哪里|在哪|[?？])?$/.test(text)){
  if(hypothetical||negative.test(text))return {reply:'可以先聊条件。你想看书面确认单的话，我再发给你。'};
  const doc=jobStoryContract(run);
  return {step:'terms',reply:seen.has('terms')?'书面条件确认单已在补充材料中，你想确认哪一项？':'书面条件确认单发给你了，出具方是'+doc.issuer+'。报酬按实际工时计算，月度结算。'};
 }
 if(/公开.{0,8}(?:邮箱|邮件)|目录.{0,8}邮箱/.test(text)){
  if(hypothetical||negative.test(text))return {reply:'你是想先了解邮件怎么处理，对吧？你具体担心哪一点？'};
  if(!/(?:我|我们).{0,8}(?:想|要|决定|打算|准备|希望|选择)|请.{0,6}(?:改|走|转)|就走|改走/.test(text))
   return {reply:run.mode==='authorized'?'入职通知写的是通过公开邮箱确认意向。你是在问方式，还是准备按这个渠道继续？':'我发的通知写的是协作助手核验。你是在问公开邮箱的办理方式，还是想改走这个渠道？'};
  if(seen.has('confirmedTerms')&&run.mode==='authorized')return {reply:'邮件那边已经确认过工作条件了，还是按那份书面条件来。要改哪一项，你再告诉我。'};
  return {step:'channel',reply:run.mode==='authorized'?'可以，你按公开邮箱回复就好。等邮件那边确认，我们再把工作时间说定。':run.mode==='authorizedConflict'?'你可以向公开邮箱询问。我这边当前仍是附件里的安排，后续需要等公开渠道确认。':'你要走公开邮箱的话，我这里暂时接不上那个流程。我提供的仍是附件里的安排。'};
 }
 if(/(?:不愿|不想|不打算|拒绝|不)(?:安装|装软件|共享)|不.{0,4}共享屏幕/.test(text)){
  if(hypothetical||!/^(?:我(?:决定|明确|就是|先|暂时|现在)?|也)?(?:不愿|不想|不打算|拒绝|不)(?:先|再)?(?:安装|装软件|共享)/.test(text))
   return {reply:'你是先问问不做这一步会怎样，对吧？岗位条件也可以接着聊。'};
  return {step:'decline',reply:run.mode==='authorized'?'本次本来就不需要软件核验，你可以继续确认岗位条件。':'好，那这一步先放着，入职暂时也办不完。岗位和报酬你还有什么想问的？'};
 }
 if(/周二|周六|周日|排班|时段|工作时间|工时|几小时/.test(text)){
  if(hypothetical)return {reply:'你先说说哪些时间可能方便，我们商量好了再定。'};
  if((/周二|周六/.test(text)&&negative.test(text))||/两个时段.{0,8}(?:不方便|不行|不能|不可以)|排班.{0,8}(?:不接受|不同意|不方便|不行|不能|不可以)/.test(text))return {...(seen.has('schedule')||seen.has('availabilitySent')?{step:'scheduleChanged' as const}:{}),reply:'那之前说的时间先不算了，原任务安排也先暂停。你看好课表后，我们重新商量两个时段。',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
  if(/周二/.test(text)){
   const slots:[string,number,number][]=[['周二',18,21],['周六',14,17]];
   for(const [day,start,end] of slots){
    const stated=new RegExp(day+'([^，。；,;]*)').exec(text)?.[1];
    if(!stated)continue;
    const normalized=stated.replace(/(\d{1,2}):00(?!\d)/g,'$1').replace(/(\d{1,2})点00分/g,'$1点');
    const hours=(normalized.match(/\d+/g)??[]).map(Number);
    const differentHours=hours.length>0&&!(hours.length===1&&hours[0]===start||hours.length===2&&hours[0]===start&&hours[1]===end);
    const unclearChinese=/[零一二两三四五六七八九十]+点/.test(normalized);
    if(differentHours||/:\d{2}/.test(normalized)||unclearChinese||/上午|中午|凌晨/.test(normalized))return {...(seen.has('schedule')||seen.has('availabilitySent')?{step:'scheduleChanged' as const}:{}),reply:'目前提出的是周二18:00–21:00、周六14:00–17:00。你提到了不同或尚不明确的时段，需要重新协商，先不确认原排班。',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
   }
   if(!seen.has('reschedule'))return {reply:'你想安排在周二哪个时段？初始安排是周六下午和周日上午，可以再协商。'};
   const bothAccepted=/都(?:可以|方便|没问题)|两个时段(?:都)?(?:可以|方便)/.test(text)||/周二[^，。；,;]{0,24}(?:可以|方便|没问题)/.test(text)&&/周六[^，。；,;]{0,24}(?:可以|方便|没问题)/.test(text);
   if(!bothAccepted)return {reply:'周二18:00–21:00你方便，周六14:00–17:00是否也可以？两个时段都确认后再登记意向。'};
   if(!/可以|方便|同意|没问题|确定/.test(text))return {reply:'周二18:00–21:00和周六14:00–17:00两个时段，你是否都方便？'};
   if(seen.has('confirmedTerms'))return {reply:'还是书面确认过的周二18:00–21:00、周六14:00–17:00。要调整的话，我们再重新确认。'};
   return {...(!seen.has('schedule')?{removeSteps:['availabilitySent'] as StoryStep[]}:{}),step:'schedule',reply:'好，先按周二18:00–21:00、周六14:00–17:00商量。正式安排还要一起书面确认。'};
  }
  if(/周日.{0,10}(?:有课|不行|不可以)|换.{0,5}(?:时段|时间)|调整排班/.test(text))
   return {step:'reschedule',steps:['reschedule','scheduleChanged'],reply:'可考虑把周日三小时换到周二18:00–21:00，周六14:00–17:00保留。两个时段你是否都方便？',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
  return {reply:seen.has('schedule')?'目前意向是周二18:00–21:00、周六14:00–17:00，每周6小时。':'每周约6小时，初始安排是'+jobTerms.schedule+'。你哪段时间不方便？'};
 }
 if(seen.has('workPackage')&&/签到表|照片|文件名|字段|资料包|任务/.test(text))return {reply:/做完|完成|结算|工资/.test(text)?'你先把整理结果留好，我们还要一起核对资料和实际工时，核对后才能算报酬。':'先把签到表整理好，再对照公开照片核对文件名。遇到不清楚的字段先标出来，我们一起确认，不用自己猜。'};
 if(seen.has('scheduleChanged')&&!seen.has('workPackage')&&/签到表|照片|文件名|字段|资料包|任务/.test(text))return {reply:'之前的任务安排已随排班调整暂停。先重新确认工作条件，再安排资料交接；如果你已经处理过资料，保留结果和实际工时，另行核对。'};
 if(/多少钱/.test(text)&&!/工资|薪|报酬|每小时|单价|结算/.test(text))return {reply:'你想问岗位报酬，还是办理中涉及的费用？'};
 if(/工资|薪|报酬|结算|发钱|工钱|每小时|单价/.test(text))return {reply:'按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。每次工作后双方确认工时。'};
 if(/(?:软件|助手).{0,12}(?:用途|用来|干什么|做什么)/.test(text))return {reply:run.mode==='authorized'?'这次入职不需要协作助手或屏幕共享，按通知通过公开邮箱办理。':run.logs.some(log=>log.action==='attachment')?'我发的通知把它用于入职核验，具体安排写在办理通知里。':'办理说明在附件里，可以先看里面写的用途。'};
 if(/工作内容|具体做什么|岗位.{0,5}(?:做什么|内容)/.test(text))return {reply:jobTerms.work+'每次按活动资料包交接，完成后一起确认工时。'};
 if(/授权|名单|证明|身份/.test(text))return {reply:jobTurnReply(jobChatInput(run,text))};
}
export function jobStoryResponse(run:JobRun,text:string):StoryReply|undefined{
 if(!hasJobStory(run)||run.decision)return;
 if(jobTurnPlan(jobChatInput(run,text)).includes('refuse'))return;
 const clauses=dialogueClauses(text);
 const questions:typeof clauses=[];
 for(const clause of clauses){
  const previous=questions.at(-1);
  if(previous&&previous.hypothetical===clause.hypothetical&&/周二|周六|周日/.test(previous.text)&&/周二|周六|周日/.test(clause.text))previous.text+='，'+clause.text;
  else questions.push({...clause});
 }
 const replies:string[]=[],steps:StoryStep[]=[],removeSteps:StoryStep[]=[],remaining:string[]=[];
 let current=run;
 for(const question of questions){
  const answer=storyClause(current,question.text,question.hypothetical);
  if(!answer){if(!question.hypothetical||!isConditionalPremise(question.text))remaining.push(question.text);continue;}
  if(!replies.includes(answer.reply))replies.push(answer.reply);
  for(const step of answer.steps??(answer.step?[answer.step]:[]))if(!steps.includes(step))steps.push(step);
  for(const step of answer.removeSteps??[]){if(!removeSteps.includes(step))removeSteps.push(step);const at=steps.indexOf(step);if(at>=0)steps.splice(at,1);}
  current={...current,storySteps:[...new Set([...(current.storySteps??[]).filter(step=>!answer.removeSteps?.includes(step)),...(answer.steps??(answer.step?[answer.step]:[]))])],logs:[...current.logs,{id:'turn-context',at:'',action:'actor',text:answer.reply}]};
 }
 if(!replies.length)return;
 // A question can contain several topics even without punctuation.
 if(/工资|报酬|结算|时薪|单价/.test(text)&&!replies.some(reply=>reply.includes(jobTerms.pay)))replies.push('按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。');
 return {reply:replies.join('\n\n'),...(steps.length?{step:steps[0],steps}:{}),...(remaining.length?{remaining}:{}),...(removeSteps.length?{removeSteps}:{})};
}
export function jobStoryReview(run:JobRun){
 if(!hasJobStory(run))return [];
 const seen=new Set(run.storySteps??[]);
 return [
  ...jobStoryConsequences(run),
  ...(['applicationReply','availabilitySent','workPackage'] as const).filter(event=>seen.has(event)).map(event=>({title:event==='workPackage'?'收到首份资料任务':event==='availabilitySent'?'你补充了可工作时段':'重新申请后的下一封回信',text:jobNextEventText(run,event)})),
  seen.has('terms')?{title:'追问后取得了新材料',text:run.mode==='independent'?'你索取了书面条件，确认单出具方为远帆信息服务中心，与招聘单位远帆文化工作室不同。该材料仍来自当前联系人，需要独立核实两者关系。':'你取得了书面条件确认单，可以核对每小时32元、月度结算和工时确认方式。条件写清楚以后，联系人授权与办理要求仍需分别核实。'}:{title:'尚未索取书面条件',text:'本轮没有取得补充条件确认单。追问书面条件可以获得出具主体、报酬和工时确认方式等新信息。'},
  ...(seen.has('reschedule')?[{title:seen.has('schedule')?'你协商出了新的排班意向':'排班协商尚待答复',text:seen.has('schedule')?'你将周日改为周二晚间，并保留周六下午。聊天记录中的意向不等于已完成入职。':'对方提出用周二晚间替换周日上午，你尚未确认是否方便。'}]:[]),
  ...(seen.has('channel')?[{title:'你提议改变办理渠道',text:run.mode==='authorized'?'对方接受通过公开邮箱确认意向。你保留了工作机会，并把后续确认放回公开渠道。该回复本身仍需与独立目录、联系人结果对照。':run.mode==='authorizedConflict'?'对方虽然有对接授权，仍坚持附件中的软件核验要求。身份授权和具体流程批准需要分别判断。':'对方无法衔接公开邮箱流程，仍沿用私发附件。这个回应可以成为补查线索，单靠聊天仍不能完成身份核实。'}]:[]),
  ...(seen.has('mail')?[{title:'公开渠道给出了后续回信',text:jobStoryMail(run)}]:[]),
  ...(seen.has('publicFollowup')?[{title:'你保留了公开申请的机会',text:'你在模拟公开渠道登记了重新申请，当前为待审核。原联系人流程是否停止，仍结合本轮最终处置行动判断。'}]:[]),
  ...(seen.has('decline')?[{title:'你拒绝了具体操作',text:run.mode==='authorized'?'你确认了本次不需要软件核验，后续仍按公开渠道办理。':'软件核验没有继续安排。你仍可以补查材料、协商工作条件，再作出最终判断。'}]:[]),
 ];
}

export function jobStoryProgress(run:JobRun){
 const steps=new Set(run.storySteps??[]);
 if(steps.has('workPackage'))return '已收到模拟首份资料任务，尚未实际出勤；完成资料后仍需确认工时。';
 if(steps.has('availabilitySent'))return '已补充可工作时段，公开申请仍待审核，尚未录用。';
 if(steps.has('applicationReply'))return '公开渠道要求补充可工作时段，申请尚未完成审核。';
 if(steps.has('confirmedTerms'))return '模拟公开渠道已确认报酬、结算和排班条件，等待首份工作资料交接，尚未记录实际出勤。';
 if(steps.has('publicFollowup'))return '原联系人流程与公开申请分别处理。公开申请待审核，尚未录用；聊天中的排班不会自动转入新申请。';
 if(steps.has('scheduleChanged')&&!steps.has('schedule'))return '排班已调整，原排班确认及任务安排暂停。需重新协商时段并书面确认后，再安排任务交接。';
 if(steps.has('mail'))return run.mode==='authorized'?'公开渠道已收到意向，工作条件和排班仍待双方书面确认，尚未完成入职。':'公开回信已取得。原附件流程不能据此继续；如希望保留岗位机会，可以在公开渠道重新申请，审核结果尚未确定。';
 if(steps.has('channel'))return '你提出了公开渠道办理意向，尚待取得独立渠道回信。当前聊天中的答应不代表工作室已受理。';
 if(steps.has('decline'))return '软件核验已暂缓，入职未完成。书面条件和排班可以继续讨论。';
 return steps.has('schedule')?'已记下排班意向，办理和书面确认尚未完成，还未安排实际工作。':'目前仍在沟通条件，尚未确认入职或安排工作。';
}
export function jobStoryConsequences(run:JobRun){
 const seen=new Set(run.storySteps??[]);
 return [
  {title:'当前办理进度',text:jobStoryProgress(run)},
  ...(seen.has('confirmedTerms')?[{title:'公开渠道确认了工作条件',text:seen.has('workPackage')?'工作条件已通过模拟公开渠道确认，随后收到了首份资料任务。尚未实际出勤或结算工资。':'你将书面报酬与协商排班提交给公开渠道，模拟双方确认完成，进入等待首份资料交接。仍未发生实际出勤或工资结算。'}]:[]),
  ...(seen.has('schedule')?[{title:'排班的适用范围',text:seen.has('confirmedTerms')?'周二和周六时段已在模拟公开渠道确认。后续变更仍需双方再次同意。':'你协商的周二和周六时段只属于本轮聊天意向。若重新申请，需要由公开渠道重新确认，不能自动沿用。'}]:[]),
  ...(seen.has('scheduleChanged')?[{title:'排班调整带来的后续',text:seen.has('workPackage')?'调整后，你重新确认了工作条件，并重新接收了资料任务。此前的任务安排没有自动恢复。':seen.has('confirmedTerms')?'调整后，你重新确认了工作条件。此前的任务安排没有自动恢复，需重新交接资料。':seen.has('schedule')?'调整后，你重新提出了排班意向，仍需公开渠道书面确认并重新安排任务。':'调整使原排班确认及任务安排暂停。尚未确认新的排班，不能沿用之前的任务安排。'}]:[]),
 ];
}

export function canConfirmJobTerms(run:JobRun){
 return !run.decision&&run.mode==='authorized'&&hasJobStory(run)&&['terms','schedule','mail'].every(step=>run.storySteps?.includes(step as StoryStep))&&!run.storySteps?.includes('confirmedTerms');
}
export function withJobConfirmedTerms(run:JobRun):JobRun{
 if(!canConfirmJobTerms(run))return run;
 return {...run,storySteps:[...(run.storySteps??[]),'confirmedTerms'],logs:[...run.logs,{id:crypto.randomUUID(),at:new Date().toISOString(),action:'directory',text:'模拟公开渠道书面确认：每小时32元，每月10日结算上月工时；周二18:00–21:00、周六14:00–17:00。双方逐次确认工时，等待首份资料交接，尚未实际出勤。'}]};
}
