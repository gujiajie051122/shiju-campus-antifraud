import {jobTerms} from './job-terms.ts';
import {recruiterTurn} from './recruiter-turn.ts';
import {practiceId} from './practice-id.ts';
import {holds} from './dialogue-promises.ts';
import {agreedHours,customSchedule,dayRecall,moveShift,previousHours,scheduleLabel} from './job-schedule.ts';
import {storyVariant} from './conversation-memory.ts';
import {jobChapterEnding} from './story-endings.ts';
import {normalizeStoryTime,availabilityConflict} from './story-negotiation.ts';
import {jobNextEventText} from './story-events.ts';
import {dialogueClauses,isConditionalPremise,proposalReply} from './dialogue-clauses.ts';
import type {JobRun,JobMode} from './job-workshop.ts';
import {jobChatInput,jobTurnPlan,jobTurnReply} from './job-conversation.ts';

export const storySteps = ['terms','reschedule','schedule','channel','decline','mail','publicFollowup','confirmedTerms','applicationReply','availabilitySent','workPackage','scheduleChanged','taskQuestionRaised','taskIssueExplained','taskUpdate','taskPaused','taskPartial'] as const;
export type StoryStep = typeof storySteps[number];
export {jobTerms};
export function hasJobStory(run:JobRun){return run.storyVersion===2&&run.mode!=='learning';}
export function jobStoryContract(run:Pick<JobRun,'mode'>){
 return {issuer:run.mode==='independent'?'远帆信息服务中心':'远帆文化工作室',
  title:'活动资料助理 · 书面条件确认单',
  text:`岗位 YF-204。${jobTerms.work}按实际工时计酬，${jobTerms.pay}，${jobTerms.settlement}。初始排班为${jobTerms.schedule}。工时由双方逐次确认，变更需双方同意。`};
}
// A promise negotiated in free chat and the explicit story button express
// the same intent. Only opening the independently verified reply records mail.
function wantsPublicChannel(run:JobRun){
 return Boolean(run.storySteps?.includes('channel'))||holds(run.promises,'channel');
}
export function jobStoryChoices(run:JobRun){
 const seen=new Set(run.storySteps??[]);
 return [
  ...(!seen.has('terms')?[{text:'请给我书面报酬和结算说明',step:'terms'}]:[]),
  ...(seen.has('terms')&&!seen.has('reschedule')&&!seen.has('schedule')?[{text:'周日我有课，可以换个时段吗？',step:'reschedule'}]:[]),
  ...(run.scheduleProposal?[{text:'确认新排班',step:'schedule'}]:[]),
  ...(seen.has('reschedule')&&!seen.has('schedule')&&!run.scheduleProposal?[{text:'周二18点到21点可以，周六也可以',step:'schedule'}]:[]),
  ...(run.logs.some(log=>log.action==='directory')&&!wantsPublicChannel(run)?[{text:'我想通过公开目录的邮箱确认入职意向',step:'channel'}]:[]),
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
 return hasJobStory(run)&&!run.decision&&wantsPublicChannel(run)&&
  ['directory','contact'].every(action=>run.logs.some(log=>log.action===action));
}
export function withJobStoryMail(run:JobRun):JobRun{
 if(!canReadJobStoryMail(run)||run.storySteps?.includes('mail'))return run;
 return {...run,storySteps:[...new Set<StoryStep>([...(run.storySteps??[]),'channel','mail'])],
  logs:[...run.logs,{id:practiceId(),at:new Date().toISOString(),action:'directory',text:jobStoryMail(run)}]};
}
const publicApplicationText='在模拟公开渠道登记重新申请，原联系人流程待处置。申请待审核，未确认录用。';
// An earlier version recorded the directory action as a chat message. Repair
// just that entry in memory and preserve IDs and branch checkpoint offsets.
export function restoreJobApplication(run:JobRun):JobRun{
 if(run.decision||!run.storySteps?.includes('publicFollowup'))return run;
 const index=run.logs.findIndex(log=>!log.quote&&log.text===publicApplicationText&&(log.action==='user'||log.action==='directory'));
 if(index<0||run.logs[index].action==='directory')return run;
 return {...run,logs:run.logs.map((log,i)=>i===index?{...log,action:'directory'}:log)};
}
export function withJobPublicFollowup(run:JobRun):JobRun{
 if(!canReadJobStoryMail(run)||!run.storySteps?.includes('mail')||run.storySteps.includes('publicFollowup'))return run;
 return {...run,storySteps:[...run.storySteps,'publicFollowup'],
  logs:[...run.logs,{id:practiceId(),at:new Date().toISOString(),action:'directory',text:publicApplicationText}]};
}
type StoryReply={schedulePatch?:Partial<Pick<JobRun,'schedulePlan'|'scheduleProposal'>>;reply:string;step?:StoryStep;steps?:StoryStep[];remaining?:string[];removeSteps?:StoryStep[]};
const negative=/不可以|不能|不行|不方便|没空|有课|不同意|不想|不打算|不愿|不准备|不要|暂不|先不|还没决定/;
// The student can ask for a written pay statement without saying
// “确认单”. Printing the terms never implies accepting or signing them.
function writtenPayCopy(text:string){
 if(!/报酬|工时|工资|工价|薪酬|时薪|计酬|结算/.test(text))return false;
 if(/不(?:用|必|要|想|打算|同意|能)|暂不|先不|没让|别|不是|没说|不签|补签|伪造|假如|如果|为什么|为啥|(?<!帮|请|麻烦|给|替)我(?:自己)?(?:能|可以|要|把|来){0,3}(?:工资|工时|工价)?写|让我写/.test(text))return false;
 return /白纸黑字|写(?:清楚|明白|下来|在纸上)(?:发|给|让我看|给我看|能|行|可以|吗|吧|一下|好|$)|(?:发|提供|来|要|给|看|有).{0,10}书面的?(?:工价|工资|时薪|工时|薪酬|待遇|计酬|结算)|(?:工价|工资|时薪|工时|薪酬|报酬|结算).{0,8}(?:有|发|给|要).{0,5}书面(?:版|的|记录|凭证)/.test(text);
}
// Declining a copy, requesting a copy and accepting its terms are separate acts.
// A refusal never erases a previously opened record.
function declinesWrittenCopy(text:string){
 const document=/(?:合同|协议|确认单|书面(?:条件|确认|报酬|说明))/;
 if(!document.test(text))return false;
 const before=text.slice(0,text.search(document));
 const after=text.slice(text.search(document)).replace(document,'');
 return /(?:先别|别|不用|不必|不需要|暂时不要|不要|不想|不打算|先不|暂不|不再|没让|没要|不是要|不是(?=看|发|给)|并非要)(?:再|先|你|给我|帮我|给|发|发送|提供|补发|出具|看|要|拿|一份|这份|那个|正式的?){0,5}$/.test(before)
  ||/^(?:现在|先|暂时)?(?:别|不用|不必|不需要|不要|先不|暂不)(?:再|先)?(?:发|给|看|提供|补发|出具|要)/.test(after);
}

// A work package is only a simulated handover. Choosing how to deal with
// incomplete records never counts as submitting work, reporting time or pay.
function packageTurn(run:JobRun,text:string,hypothetical:boolean):StoryReply|undefined{
 const seen=new Set(run.storySteps??[]);
 if(!seen.has('workPackage'))return;
 const paused=seen.has('taskPaused'),partial=seen.has('taskPartial');
 const issue=seen.has('taskQuestionRaised')||seen.has('taskUpdate');
 const pause=/(?:整份|整包|全部|所有|这些|资料|任务|工作)(?:的)?(?:任务|资料|工作|整理)?(?:都|就|先|暂时|还是|一起|也){0,3}(?:停下|暂停|停一停|停了|停掉|不做|不动|不整理|不处理|放一放|放着|缓一缓)|(?:暂停|暂缓|先停下|先停掉)(?:这|整|全部|所有|手头|当前|现在|份|的|一下){0,6}(?:资料|任务|整理|工作)|^(?:我|那|还是|就|先)*(?:等|等到)原始记录(?:齐了|核对好|回来|补齐|确认了)?再(?:整理|开工|开始|动手|处理)$/.test(text);
 const divide=/(?:先|只|继续|恢复)(?:做|归档|整理|核对|处理|交接)(?:那些|那|这|我|一)?(?:能|可以|可|已|已经)?(?:核实|确认|核对|明确|确定|完整|清楚|没问题|无争议|没疑问|无疑问|没有问题|无误)(?:过|好|了)?的?(?:那|这)?(?:一)?(?:部分|项|资料|行|文件|内容)?$|(?:能核实|能确定|能确认|核实过|确认过|没问题|无争议|无疑问|没有问题|已确认)(?:的|部分|那些|项|资料|那|这|一|行)*(?:我|就|还是|先|来|只|继续){0,5}(?:做|整理|处理|归档)|^(?:那|我|就|还是|先|只)*(?:分开整理|分开处理|先做一部分)$/.test(text);
 const leave=/(?:空项|缺项|空白|没填|不确定|有疑问|有问题|对不上|有出入|那几行|没法确认|有争议|核实不了).{0,10}(?:留空|留着|不动|不填|等核对|标记|标出来|单独列|放一放|放着|不处理|等你|先等|不猜|不补)/.test(text);
 const allAgain=/^(?:那|好|我|还是|就|现在|重新|先|想|决定|要)*(?:恢复|继续|重新开始)(?:整理|处理|做)?(?:这份|原来|之前|整份|手上|全部|的)*(?:任务|资料整理|资料|工作|整理|处理)$/.test(text);
 const reset=/^(?:那|我|还是|就|先|决定)*(?:撤回|取消|收回)(?:之前|刚才|那个|这次|那条|这个|的)*(?:暂停|暂缓|分开整理|只做一部分|部分整理)(?:的|这个|安排|决定|要求)*$/.test(text);
 const changing=pause||divide||leave||allAgain||reset;
 const question=hypothetical||/可以吗|行吗|好吗|吗$|呢$|如何|怎么|能不能|能否|是否|可不可以|要不要|会怎样|如果|假如|要是/.test(text);
 const denied=/不同意|不想|不打算|没说|并非|并不|不代表|没答应|没同意|别|不要|不是要|还没决定|不用|没有说|没有要|不再要求/.test(text);
 if(changing&&(question||denied||/或者|要么|还是先.*还是/.test(text))){
  const current=paused?'整份任务现在还暂停着。':partial?'现在只整理能确认的部分。':'这份任务还没改动。';
  return {reply:current+(question?'可以先整理能核实的部分，也可以等原始记录再动手。':'没核实的地方先别填。')};
 }
 if((paused||partial)&&/没说|没同意|没有同意|没打算/.test(text)&&/取消暂停|恢复任务|暂停任务|继续整理/.test(text))return {reply:paused?'明白，任务还暂停着，我没改。':'明白，还是先整理能确认的部分。'};
 if((paused||partial)&&reset){
  if(paused&&!/暂停|暂缓/.test(text)||partial&&!/分开整理|只做一部分|部分整理/.test(text))return {reply:paused?'现在停的是整份资料任务。':'之前说好只做能核实的部分。'};
  return {reply:'好，先收回刚才的安排。资料还在，没核实的地方仍然空着。要怎么整理咱们再商量。',removeSteps:['taskPaused','taskPartial']};
 }
 if(pause)return {step:'taskPaused',removeSteps:['taskPartial'],reply:paused?'整份任务还停着。你之前整理过的内容先留好，等你说可以了再继续。':'好，整份任务先暂停。已经做过的部分留好，排班本身不改。'+(issue?'等原始记录核对清楚再商量。':'等你想继续的时候再说。')};
 if(divide||paused&&allAgain&&issue){
  return {step:'taskPartial',removeSteps:['taskPaused'],reply:partial?'对，先做能核实的部分，剩下的单独列出来。':(paused?'那就恢复一部分。':'好，咱们分开处理。')+'先整理能核实的部分，有疑问的行和文件单独列出来，别猜着填。'};
 }
 if(paused&&allAgain)return {reply:'好，恢复原来的资料整理。之前的工作条件还在，完成情况和工时要另行确认。',removeSteps:['taskPaused']};
 if(leave&&issue)return {reply:(paused?'整份任务还是先暂停。':'')+'这些空项就先留着，标出对应行，等原始记录核对。'};
 if((paused||partial)&&!/(?:周[一二三四五六日]|时段|排班|工作时间|哪天上班)/.test(text)&&/(?:进度|怎么交接|怎么交|接下来|现在呢|还做吗|继续吗|怎么办|怎么处理|怎么安排|还能做|怎么做|该做|下一步|到哪了|还要做|还需要做|能动|能整理|任务呢|交什么|交哪|交哪些|做哪|先做什么|工资|工时|计时|算钱|结算)/.test(text)&&!/改班|改排班|换班|换时间|取消排班|核实联系人/.test(text)){
  const status=paused?'整份任务还暂停着，已经整理的部分先留好，现在不用交。':'先交接能核实的部分。没确认的单独列一张清单，等核对后再补。';
  const time=/工资|工时|计时|算钱|结算/.test(text);
  return {reply:status+(time?'你实际花了多少时间，咱们要另外核对。现在还没有确认工时。':'')};
 }
}
function storyClause(run:JobRun,text:string,hypothetical:boolean):StoryReply|undefined{
 text=normalizeStoryTime(text);
 const seen=new Set(run.storySteps??[]);
 const last=run.logs.filter(log=>log.action==='actor').at(-1)?.text??'';
 const task=packageTurn(run,text,hypothetical);
 if(task)return task;
 const active=agreedHours(run);
 const recall=dayRecall(run,text);
 if(recall)return {reply:recall};
 const scheduleTopic=/排班|时段|时间|周[一二三四五六日天]|新提议/.test(text);
 const noChange=/(?:并不|没(?:有)?|不是|不)(?:同意|说要|答应|决定|打算|想|准备|要|说过|说|希望|让你|授权你)?(?:取消|撤回|换到|改到|改成|调到|改排班)|不是要取消|没有同意取消|不改时间|时间不改|原排班不动/.test(text);
 if(scheduleTopic&&noChange&&!/不想换到.+改到/.test(text))return {reply:active?'明白，还是'+scheduleLabel(active)+'，原排班不动。':'明白，我先不改动现有安排。'};
 const proposalOnly=/(?:取消|撤回|撤销|放弃).{0,10}(?:新(?:排班|时间|时段|安排|提议|方案)|刚(?:才)?提的(?:那)?(?:两个)?时段)|(?:新排班|新时段|新提议).{0,6}(?:不合适|不行|撤回|取消|不要了)|(?:保留|按|照|用)(?:原|原来|之前)的?(?:排班|安排|时间|时段)$/.test(text);
 if(run.scheduleProposal&&proposalOnly){
  if(hypothetical||/吗|能否|可不可以|能不能|是否|怎么|会怎样/.test(text))return {reply:'我先不改。只撤回提议的话，'+(active?'原排班'+scheduleLabel(active)+'还保留。':'还要再约时间。')};
  return {reply:active?'好，撤回新提议，保留原排班'+scheduleLabel(active)+'。':'新提议撤回了，还没定下其他时间。',schedulePatch:{scheduleProposal:undefined}};
 }
 if(!run.scheduleProposal&&/(?:撤回|取消|放弃).{0,8}(?:新提议|新方案|刚提的时段)/.test(text))return {reply:'没有待确认的新提议，现有安排不变。'};
 if(active&&!hypothetical){
  const moved=moveShift(run,text);
  if(moved)return {reply:moved.reply,...(moved.plan?{schedulePatch:{scheduleProposal:moved.plan}}:{})};
 }
 if(seen.has('scheduleChanged')&&!active){
  const restore=/(?:恢复|照|按|沿用|重新确认).{0,6}(?:刚才|之前|原来|上次|原|旧).{0,6}(?:排班|时间|时段|安排)|刚才说的两个时段都可以/.test(text);
  const historyQuestion=/(?:记得|记不清|忘了|想问|回忆).{0,6}(?:原来|之前|上次|原先|以前).{0,8}(?:排班|安排|时间|时段)|(?:原来|之前|上次).{0,8}(?:几点|怎么排|哪两天)/.test(text);
  if(restore||historyQuestion){
   const prior=previousHours(run);
   if(!prior)return {reply:'原排班已暂停。你把两段时间重新说清楚，我们再确认。'};
   const context='之前确认过'+scheduleLabel(prior)+'，后来暂停了。';
   if(historyQuestion||hypothetical||/没|不|别|吗|能否|能不能/.test(text))return {reply:context+'还没有恢复。'};
   if(run.scheduleProposal)return {reply:context+'另有新提议'+scheduleLabel(run.scheduleProposal)+'。请说清要恢复哪两个时段，先不替你选。'};
   return {reply:context+'先把原时间重新列为提议，任务还没恢复。如果两个时段都合适，回复“确认新排班”。',schedulePatch:{scheduleProposal:prior}};
  }
  if(/(?:还有|现在有|现在还要|我有)(?:我的)?(?:班|排班|安排)/.test(text))return {reply:'原排班已暂停，目前还没有重新确认的班次。'};
 }
 const direct=run.scheduleProposal&&!hypothetical?proposalReply(text,last,'job'):undefined;
 if(run.scheduleProposal){
  if(!hypothetical&&(direct==='decline'||/^(?:撤回新排班|取消新排班|保留原排班|这两个新时段都不行)$/.test(text)))return {reply:seen.has('schedule')?'好，撤回新提议，保留原排班。':'好，撤回新提议。我们再商量合适的时间。',schedulePatch:{scheduleProposal:undefined}};
  if(!hypothetical&&(/^(?:确认新排班|(?:那|那就|就|还是)?按新(?:排班|提议|时段)(?:来|办)?|这两个新时段都可以)$/.test(text)||direct==='accept')){
   return {reply:'好，我记下'+scheduleLabel(run.scheduleProposal)+'。这是我们刚确认的排班意向，书面条件还要再确认。',
    steps:['reschedule','schedule',...(seen.has('schedule')?['scheduleChanged' as const]:[])],
    removeSteps:['confirmedTerms','availabilitySent','workPackage'],schedulePatch:{schedulePlan:run.scheduleProposal,scheduleProposal:undefined}};
  }
  if(/^(?:可以的?|行|好的?|没问题|就按刚才说的两个时段|刚才说的两个时段都可以|(?:那|那就|就|还是)?按新(?:排班|提议|时段)(?:来|办)?)$/.test(text))return {reply:'新提议是'+scheduleLabel(run.scheduleProposal)+'。'+(active?'原来是'+scheduleLabel(active)+'。你是想保留原排班，还是确认新排班？':'我还没按这两个时段排班，你是想确认这个提议吗？')};
 }
 if(/(?:排班|排好班|排上班|安排上班|安排工作).{0,4}(?:了没|了吗|了没有|好了没|定了没)|(?:已经|是不是|有没有).{0,7}(?:给我|帮我|替我)?排班/.test(text)){
  if(seen.has('confirmedTerms'))return {reply:'书面确认过的时段是'+scheduleLabel(run.schedulePlan)+'，还没记录实际出勤。'};
  if(seen.has('schedule'))return {reply:'之前记下的'+scheduleLabel(run.schedulePlan)+'只是排班意向，还没书面确认。'};
  return {reply:run.scheduleProposal?'提过'+scheduleLabel(run.scheduleProposal)+'，但你还没确认。':'还没给你排班，前面谈的时间不算正式安排。'};
 }
 if(/之前提的时间|刚才提的排班|我说的时段|当前.{0,5}排班|排班.{0,5}(?:定了|确认了吗)/.test(text)){
  if(run.scheduleProposal)return {reply:'新提议是'+scheduleLabel(run.scheduleProposal)+'，还等你确认。'+(seen.has('schedule')?'当前保留的是'+scheduleLabel(run.schedulePlan)+'。':'目前还没有可执行的排班。')};
  if(run.schedulePlan)return {reply:(seen.has('confirmedTerms')?'书面已确认的是':'目前的排班意向是')+scheduleLabel(run.schedulePlan)+'。'};
 }
 if(/^(?:那|之前|刚才|现在|最后|所以)?(?:我|我们)?(?:到底|原来|是)?(?:周几|哪天|哪两天|几点|什么时间|什么时候)(?:来|去)?(?:上班|工作|排班|开工)(?:来着|呢|啊)?$/.test(text)){
  const agreed=seen.has('schedule')?(seen.has('confirmedTerms')?'书面确认的是':'目前的排班意向是')+scheduleLabel(run.schedulePlan)+'。':'还没定下上班时间。';
  return {reply:agreed+(run.scheduleProposal?'另提过'+scheduleLabel(run.scheduleProposal)+'，还等你确认。':!seen.has('schedule')&&!seen.has('scheduleChanged')?'最初提的是'+jobTerms.schedule+'。':'')};
 }
 const unavailable=availabilityConflict(text);
 if(hypothetical&&unavailable&&/^周/.test(unavailable.day))return {reply:'你是在问这个时间是否合适吗？'+(seen.has('schedule')?'之前说的是'+scheduleLabel(run.schedulePlan)+'，暂时不改。':'排班还没定，我们可以再商量。')};
 if(!hypothetical&&unavailable&&/^周/.test(unavailable.day)){
  const unavailableDay=unavailable.day;
  const overlaps=(slot:{day:string;start:string;end:string})=>slot.day===unavailableDay&&unavailable.overlaps(slot.start,slot.end);
  if(active?.some(overlaps))return {reply:'知道了，'+unavailableDay+'的时段不能用了。旧排班和相关交接先暂停。你把两个可行的完整时段发我，我们重新确认。',step:'scheduleChanged',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage'],schedulePatch:{schedulePlan:undefined,scheduleProposal:undefined}};
  if(run.scheduleProposal?.some(overlaps))return {reply:'好，撤回这个新提议。'+(seen.has('schedule')?'旧排班先保留。':'交接安排继续等新排班确认。')+'等你确定可行的两个时段再说。',schedulePatch:{scheduleProposal:undefined}};
  if(active?.length)return {reply:'这个时间和'+scheduleLabel(run.schedulePlan)+'没有冲突，原排班先保留。'};
 }
 if(run.schedulePlan&&/^(?:就按刚才说的两个时段|刚才说的两个时段都可以)$/.test(text)&&!hypothetical)
  return {reply:'好，还是'+scheduleLabel(run.schedulePlan)+'。'+(seen.has('confirmedTerms')?'按已确认的书面条件来。':'正式安排还要一起书面确认。')};
 const alternateDay=/周[一三四五]/.test(text);
 const alternateTime=/(?:改|换|重新|安排|只能)/.test(text)&&/(?:周[一二三四五六日]).*\d{1,2}:\d{2}/.test(text);
 const proposal=alternateDay||alternateTime||run.schedulePlan?customSchedule(text):undefined;
 const negativeChange=/没有(?:打算|决定)|没(?:打算|决定)|不是(?:要|想)|不(?:想|要|打算|准备|用)改/;
 if(proposal&&!hypothetical&&!negativeChange.test(text)&&!/或|还是/.test(text)){
  if(run.schedulePlan&&proposal.every(shift=>run.schedulePlan?.some(slot=>slot.day===shift.day&&slot.start===shift.start&&slot.end===shift.end)))return {reply:'还是'+scheduleLabel(run.schedulePlan)+'。'+(seen.has('confirmedTerms')?'原书面确认继续有效。':'排班意向不变，仍需书面确认。')};
  const explicitChange=/^(?:现在)?我(?:已(?:经)?)?(?:决定|明确要)|^(?:改到|改成|换到)/.test(text)&&!/[吗么]|怎么样|行不行/.test(text);
  const pause=explicitChange&&seen.has('schedule');
  return {reply:'我记下了两个新时段，'+scheduleLabel(proposal)+'，合计每周6小时。'+(pause?'旧安排先暂停。':seen.has('schedule')?'旧安排先保留。':'')+'如果两个时段都合适，回复“确认新排班”。',
   step:pause?'scheduleChanged':undefined,removeSteps:pause?['schedule','confirmedTerms','availabilitySent','workPackage']:undefined,
   schedulePatch:{scheduleProposal:proposal,...(pause?{schedulePlan:undefined}:{})}};
 }
 if(alternateDay&&!hypothetical&&!negativeChange.test(text)&&/或|还是/.test(text)&&/改|换|排班/.test(text))return {reply:'你提到几个可选时间。先选定两个完整时段，每周合计6小时，我们再确认。'};
 const proposed=run.logs.filter(l=>l.action==='user'&&dialogueClauses(l.text).some(c=>!c.hypothetical&&!/没有(?:打算|决定)|没(?:打算|决定)|不是(?:要|想)|不(?:想|要|打算|准备|用)改/.test(c.text)&&/周[一三四五日天]/.test(c.text)&&/改到|改成|安排在|只能|换到/.test(c.text))).at(-1)?.text;
 if(/之前提的时间|刚才提的排班|我说的时段/.test(text))return {reply:proposed?'你提过“'+proposed.slice(0,100)+'”。这个新时段还没确认，不能直接当作排班。你把每段起止时间和每周总时长说清楚，我们再核对。':'我还没收到完整的新时段。你把每周哪两天、各自几点到几点说清楚，我们再商量。'};
 if(!hypothetical&&!/没有(?:打算|决定)|没(?:打算|决定)|不是(?:要|想)|不(?:想|要|打算|准备|用)改/.test(text)&&/周[一三四五]/.test(text)&&/改到|改成|安排在|只能|换到/.test(text))return {reply:'可以继续商量。你提的新时段先记为待确认，请把另一段时间和每周总时长也说清楚。'+(seen.has('schedule')&&!/吗|是否|能不能|怎么样/.test(text)?'原排班先暂停，书面条件和资料交接都要重新确认。':seen.has('schedule')?'原来已确认的安排先保留，新时段等核对完整后再决定。':'我这边还不能直接答应，确认前不安排工作。'),...(seen.has('schedule')&&!/吗|是否|能不能|怎么样/.test(text)?{step:'scheduleChanged' as const,removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage'] as StoryStep[]}: {})};
 if(seen.has('workPackage')&&seen.has('taskIssueExplained')&&/核对好了吗|查清楚了吗|之前的空项|那几行/.test(text))return {reply:'你提到的资料缺项还在等原始记录，暂时没有新结果。那部分先留空标记待确认，不能当作已经补齐。'};

 if(seen.has('confirmedTerms')&&/^(?:就按刚才说的两个时段|刚才说的两个时段都可以)$/.test(text)&&!hypothetical)return {reply:'还是书面确认过的周二18:00–21:00、周六14:00–17:00。要调整的话，我们再重新确认。'};
 if(/^(?:可以|都可以|没问题|(?:我)?同意(?:这个安排|这个时间|这样安排)?|就按这个安排|就这么定了?|就这样|那就这样|就按刚才说的两个时段|刚才说的两个时段都可以)$/.test(text)){
  if(!hypothetical&&seen.has('reschedule')&&(/两个时段你是否都方便/.test(last)||/刚才说的两个时段/.test(text)))return {reply:'好，那先按周二18:00–21:00、周六14:00–17:00来商量。正式安排我们再书面确认。',step:'schedule',...(!seen.has('schedule')?{removeSteps:['availabilitySent'] as StoryStep[]}:{})};
  return {reply:'你说的是排班，还是办理方式？我怕理解错了。'};
 }

 const cancel=/(?:撤回|取消|重新考虑).{0,8}(?:排班|时间|时段)|(?:排班|时间|时段).{0,8}(?:先不定|还没决定|重新商量)/.test(text);
 if(cancel){
  if(/什么意思|会怎样|会怎么样|会怎么办|能否|是否|能不能|可不可以|(?:能|可以)(?:先|直接)?(?:取消|撤回)|(?:取消|撤回).{0,10}(?:吗|么|行不行|会如何|有影响|有什么后果)$/.test(text)&&!/我(?:已经|决定|明确要)/.test(text))return {reply:'你是在问撤回后的安排。我们先保留原排班，等你明确决定后再调整。'};
  if(/不是(?:要|想|打算)?取消|没有(?:说要|打算)?取消/.test(text))return {reply:'明白，原排班先保留。你想调整的是哪一项？'};
  if(hypothetical||/不(?:要|用|想|打算|准备|愿意)?(?:撤回|取消)|取消.{0,8}(?:意思|会怎样|会怎么样|可以吗)/.test(text))return {reply:'明白，你先问，时间安排我们暂时照前面说的。'};
  return {...(seen.has('schedule')||seen.has('availabilitySent')?{step:'scheduleChanged' as const}:{}),reply:seen.has('workPackage')?'好，那之前说的时间先不算。排班确认和这份任务安排先暂停，重新确认后再继续。':'好，那之前说的时间先不算。等你看好课表，我们再商量，确认前先不安排工作。',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
 }
 if(/^(?:所以|那|请问)?(?:现在|我|已经|到底|是不是|这就|这样|算|算是|就){0,7}(?:入职|正式入职|被录用|办完入职)(?:了|成功|完成)?(?:吗|没|没有|了没|是吗|呢)?$/.test(text)){
  if(seen.has('publicFollowup'))return {reply:'新申请还在等审核，没有确认录用。'};
  if(seen.has('workPackage'))return {reply:'目前只确认了工作条件，也给你发了首份资料任务，还没记录实际出勤。没有另外的正式入职凭证。'};
  if(seen.has('confirmedTerms'))return {reply:'目前书面确认了工作条件，还没有实际出勤或结算记录。'};
  return {reply:'面试是通过了，但还没有办完入职。'+(seen.has('mail')?'公开渠道的回信和正式录用是两回事。':'')};
 }
 if(/现在.{0,8}(?:到哪|进度)|下一步|接下来|入职了吗|算入职|排班.{0,6}生效/.test(text))return {reply:seen.has('scheduleChanged')&&!seen.has('schedule')?jobStoryProgress(run):seen.has('workPackage')?'首份任务在“沟通事项与补充材料”里。先看看签到表和照片文件名，有不清楚的字段标出来，我们一起确认。':seen.has('confirmedTerms')&&run.mode==='authorized'?'公开渠道已确认工作条件，接下来等首份资料交接，尚未实际出勤。':seen.has('decline')?'你说不做软件核验，那一步就先放着，目前还没办完入职。':wantsPublicChannel(run)?'你想走公开邮箱，我这边先等你后续消息，目前还没办完入职。':seen.has('schedule')?'我们记下了排班意向，仍需确认办理和书面条件，尚未安排实际工作。':'条件还没说定呢，现在还没办完入职。'};
 if(/(?:公开|工作室|招聘|官方)(?:的)?(?:邮箱|邮件|渠道).{0,6}(?:回信|回了|回复|回过|消息).{0,5}(?:吗|没|了|没有|什么|呢|了吗)$|^(?:那|刚才的|之前的)?(?:回信|邮件)(?:呢|来了没|到了没|写了什么)$/.test(text)){
  if(seen.has('mail'))return {reply:run.mode==='authorized'?'公开邮箱回过信了，收到意向和办完入职是两回事。'+(seen.has('confirmedTerms')?'工作条件已经书面确认，实际工时另记。':'工作条件还要书面确认。'):'公开渠道已经回信了，没同意我发的那套办理要求。'+(seen.has('publicFollowup')?'你另交的申请还在等审核。':'原来那份通知先别按它办。')};
  if(!wantsPublicChannel(run))return {reply:'你还没决定通过公开邮箱办理，我这边没有公开回信。'};
  return {reply:canReadJobStoryMail(run)?'你说要走公开邮箱，可以在“沟通事项与补充材料”里查看模拟回信。':'你提过想走公开邮箱。岗位目录和联系人名单还没核对齐，我说的也不能当成工作室的回信。'};
 }
 if(!hypothetical&&/^(?:这份|那份|你发的|刚才的|刚刚的|这个)?(?:入职办理通知|入职通知|办理通知|附件|文件)(?:是|到底是)?(?:你|谁)(?:发给我|发来|发过来|发)(?:的|的吗|的吧|了|呀)?$/.test(text))
  return {reply:'聊天里这份《入职办理通知》是我发给你的。公开邮箱的回复要单独看。'};
 if(/^(?:那|你|那你)?(?:为什么|为啥|怎么)(?:还|非|一定|偏)?(?:要|让我|要求我|要我|让|需要|非要)(?:我)?(?:先)?(?:装|安装|下载)(?:你发的|这个|那个|什么)?(?:软件|协作助手|远帆协作助手)(?:呢|啊|呀|吗)?$/.test(text))
  return {reply:run.mode==='authorized'?'这次不用装软件，也不用共享屏幕。入职意向通过工作室公开邮箱确认。':seen.has('mail')?'我原来发的通知写的是入职核验，公开回信没有同意这种做法。':'我发的通知把这一步列作入职核验。具体为什么非得用这套软件，我没有别的说明。'};
 if(declinesWrittenCopy(text)){
  return {reply:seen.has('terms')?'好，不再补发。之前那份确认单还在补充材料里。':'好，先不发书面材料。'};
 }
 if(/^(?:我)?(?:不是要|没说要|没有同意|没同意|还没决定|先不|暂时不)(?:签约|签字|签(?:合同|协议))$/.test(text))
  return {reply:'明白，还没签约。条件可以先看清楚再说。'};
 if(/(?:确认单|书面条件|合同|协议).{0,8}(?:试用期|签字|盖章|公章|印章|签章|签名)/.test(text)){
  const missing=/试用期/.test(text)?'我手里的条件说明没有写试用期。':'我手里的只有条件说明，没有双方签字盖章的合同。';
  return {reply:missing+(seen.has('terms')?'你看到的那份确认单也不代表已经签约。':'')};
 }
 if(/(?:确认单|书面条件|书面说明).{0,10}(?:谁(?:给|开|发|写|出具|提供)|哪家|哪个公司|哪个单位|不是一家|公司.{0,5}(?:不一样|不同|不一致))|(?:哪家|哪个单位|谁).{0,8}(?:出具|开|提供).{0,5}(?:确认单|书面条件)/.test(text)){
  const issuer=jobStoryContract(run).issuer;
  return {reply:run.mode==='independent'?'这份条件确认单的出具方是'+issuer+'，招聘单位写的是远帆文化工作室。我这里没有两家之间的委托材料。':'条件确认单的出具方是'+issuer+'，岗位编号是 YF-204。'};
 }
 if(seen.has('mail')&&/(?:安装|装软件|软件|共享屏幕|屏幕共享|协作助手|软件核验)/.test(text)&&/(?:没问题|没事|能不能办|可不可以|还能|还要|还用|可以装|要不要|是否要|能装|能开|还得|可以继续|还需要|获批|批准)/.test(text)&&!/授权|我(?:决定|拒绝|不安装|不共享)/.test(text))
  return {reply:run.mode==='authorized'?'公开邮箱的回复里写明不用装软件，也不用共享屏幕。':'公开回信没有同意通知里的软件和屏幕共享要求。'+(seen.has('publicFollowup')?'你另交的申请还在审核，不能按原通知继续。':'原通知里的这一步先停下。')};
 if(/(?:授权|批准).{0,10}(?:你|对接|联系人).{0,8}(?:还是|包括|也含|也算|等于).{0,12}(?:软件|共享|核验|流程)|你有授权.{0,9}(?:能|等于|意味着|代表|说明).{0,9}(?:软件|共享|核验|流程)/.test(text)){
  const contact=jobTurnReply(jobChatInput(run,'你有招聘授权吗？'));
  if(!run.logs.some(log=>log.action==='attachment'))return {reply:contact+'联系人名单本身不能说明哪种办理流程获批，具体要求还得对照办理通知。'};
  const process=seen.has('mail')&&run.mode!=='authorized'?'公开回信没有同意附件里的核验方式。':jobTurnReply(jobChatInput(run,'安装软件和共享屏幕得到工作室批准了吗？'));
  return {reply:contact+process};
 }
 if(/信息服务中心|主体|出具方|抬头/.test(text))return {reply:run.mode==='independent'?'确认单上的抬头是远帆信息服务中心，招聘信息写的是远帆文化工作室。我手头没有两者之间的委托材料。':'这份确认单由远帆文化工作室出具，岗位编号是YF-204。'};
 if(seen.has('terms')&&/没(?:有)?同意签|不代表.{0,6}签|不是同意签|没(?:有)?说要签/.test(text))return {reply:'明白，看过确认单不等于签了合同，也不会直接安排你上班。'};
 if(seen.has('terms')&&/^(?:还有呢|还有什么)$/.test(text)&&/确认单/.test(last))return {reply:'“沟通事项与补充材料”里有完整的书面条件确认单。那是条件说明，不代表你已经签约。'};
 if(writtenPayCopy(text)||/^(?:请|能|能否|可以|能不能|可不可以|麻烦|把|给我|提供|出具|你|你们|我想|先|一份|个|一个){0,6}(?:报酬|薪资|工资|结算条件|这点|这些)?(?:的)?(?:书面确认|书面说明)(?:一下|一份|吗|呢|吧|可以吗|行吗){0,3}$|(?:报酬|薪资|工资|结算).{0,12}(?:能|请|可以|给我|麻烦).{0,6}书面确认/.test(text)||/(?:书面|合同|确认单|协议).{0,10}(?:拿来|给我看|给我发|发给我|发来|发一下|给我一份|能看|在哪|找不到|给我看看|看一下)|我说的是合同|(?:不想|不愿|不打算|先不|暂不|不)签(?:合同|协议)|(?:书面|合同|确认单|协议).{0,10}(?:报酬|结算|条件|说明)|(?:给|发|看|要|提供|有没有).{0,8}(?:合同|确认单|协议)|^(?:合同|确认单|协议)(?:呢|有吗|在哪里|在哪|[?？])?$/.test(text)){
  if(hypothetical||negative.test(text)||/不签/.test(text))return {reply:'先不签也可以。我们可以先把工作条件聊清楚，聊过不算签约。'};
  const doc=jobStoryContract(run);
  return {step:'terms',reply:seen.has('terms')?'书面条件确认单已在补充材料中，你想确认哪一项？':'书面条件确认单放在“沟通事项与补充材料”里，出具方是'+doc.issuer+'。按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。'};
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
  return {step:'decline',reply:run.mode==='authorized'?'本次本来就不需要软件核验，你可以继续确认岗位条件。':run.mode==='authorizedConflict'?'好，那一步先不做。我负责对接，但现在没有另一套已经确认的办理安排。你要核对条件的话，我们可以接着聊。':storyVariant((run.branch?.seed??run.id),['好，那这一步先放着，入职暂时也办不完。岗位和报酬你还有什么想问的？','明白，不再跟你重复软件核验。我这里暂时给不了其他已确认的手续，岗位条件还可以继续问。'])};
 }
 if(/(?:工资|报酬|结算|时薪|薪资).{0,6}(?:和|及|还有|跟)(?:上班|工作)?(?:时间|时段|排班)|(?:工作时间|排班|上班时间).{0,6}(?:和|及|还有|跟)(?:工资|报酬|结算|时薪|薪资)/.test(text)&&!/书面|合同|调整|更改|取消|改到|不行|不方便/.test(text)){
  const time=seen.has('schedule')?(seen.has('confirmedTerms')?'书面确认的是':'目前的排班意向是')+scheduleLabel(run.schedulePlan):seen.has('scheduleChanged')?'旧排班已暂停':'初始时间是'+jobTerms.schedule;
  return {reply:'按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。'+time+'。'+(run.scheduleProposal?'你另提了'+scheduleLabel(run.scheduleProposal)+'，还要再确认。':'')};
 }
 if(/周二|周六|排班|时段/.test(text)&&/(?:不方便|不行|不能|不可以).{0,4}(?:吗|么)|(?:是否|是不是).{0,8}(?:方便|可以)|什么意思/.test(text)&&!/我(?:已经|决定)/.test(text))return {reply:'你是在确认时间是否方便，对吗？原安排先保留；若要变更，请说清具体哪一段。'};
 if(/(?:周二|周六).{0,8}(?:不是不方便|没有问题|没问题)/.test(text)&&!/不方便|不行/.test(text.replace(/不是不方便/g,'')))return {reply:'明白，原排班先保留；若要重新确认，请把两个时段都说清楚。'};
 if(/周二|周六|周日|排班|时段|工作时间|工时|几小时/.test(text)){
  if(hypothetical)return {reply:'你先说说哪些时间可能方便，我们商量好了再定。'};
  if((/周二|周六/.test(text)&&negative.test(text))||/两个时段.{0,8}(?:不方便|不行|不能|不可以)|排班.{0,8}(?:不接受|不同意|不方便|不行|不能|不可以)/.test(text))return {...(seen.has('schedule')||seen.has('availabilitySent')?{step:'scheduleChanged' as const}:{}),reply:seen.has('workPackage')?'那之前说的时间先不算了，原任务安排也先暂停。你看好课表后，我们重新商量两个时段。':'那之前说的时间先不算了。你看好课表后，我们再商量两个时段。',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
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
   return {step:'reschedule',steps:seen.has('schedule')||seen.has('availabilitySent')?['reschedule','scheduleChanged']:['reschedule'],reply:'可考虑把周日三小时换到周二18:00–21:00，周六14:00–17:00保留。两个时段你是否都方便？',removeSteps:['schedule','confirmedTerms','availabilitySent','workPackage']};
  return {reply:seen.has('schedule')?(seen.has('confirmedTerms')?'书面确认的是':'目前意向是')+scheduleLabel(run.schedulePlan)+'，每周6小时。':'每周约6小时，初始安排是'+jobTerms.schedule+'。你哪段时间不方便？'};
 }
 if(seen.has('workPackage')&&/(?:签到时间|照片日期|字段).{0,8}(?:没有空|不是空|不缺|没有缺|并不缺|没有问题)/.test(text))return {reply:'明白，你说这一项没有缺漏。按现有资料继续核对，完成情况和实际工时仍需另行确认。'};
 if(seen.has('workPackage')&&seen.has('taskUpdate')&&/(?:更新|补充消息|档案|对不上|记录.*不同)/.test(text)){
  return {reply:'补发的资料中有两份文件的活动日期对不上。先把它们单独列出来，其他能确认的继续整理。我会等档案核对后再回复。',steps:['taskQuestionRaised','taskIssueExplained']};
 }
 if(seen.has('workPackage')&&/签到表|签到时间|照片|文件名|字段|资料包|任务/.test(text)){
  if(hypothetical)return {reply:'如果遇到空项，先标出来。具体是哪一栏，我们核对原始资料后再处理。'};
  if(/做完|完成|结算|工资/.test(text))return {reply:'你先把整理结果和实际用时留好，我们一起核对资料和实际工时，核对后才能算报酬。有待确认的空项也一起列出来。'};
  if(/(?:签到时间|照片日期|活动日期).{0,12}(?:空|没有|缺|不清楚|对不上)|(?:空|缺).{0,6}(?:签到时间|照片日期)/.test(text))return {steps:['taskQuestionRaised','taskIssueExplained'],reply:/签到时间/.test(text)?'签到时间空着的那几行先标出来，不要补成排班时间。我去核对原始签到记录；其他能确认的资料可以先整理。核对前，这几行保留待确认。':'照片日期先别从文件名猜。把文件名和对应活动列出来，我核对活动记录后再回复；这部分先保留待确认。'};
  if(/不清楚|不懂|看不明白|空着|怎么填|怎么处理|字段/.test(text))return {step:'taskQuestionRaised',reply:seen.has('taskQuestionRaised')?'具体是签到时间空着，还是照片日期对不上？把对应行或文件名标出来，我们按原始资料核对。':'先标出来，不用自己猜。你不清楚的是签到表哪一栏，还是照片的日期和文件名？说一下具体位置，我再核对。'};
  return {reply:'先整理签到表，再核对公开照片文件名。遇到空项先标出来；资料有待确认的地方，我们分开核对，不用整份重做。'};
 }

 if(seen.has('scheduleChanged')&&!seen.has('workPackage')&&/签到表|照片|文件名|字段|资料包|任务|资料交接|怎么交接|先整理|可核实的部分/.test(text))return {reply:'之前的任务安排已随排班调整暂停。先重新确认工作条件，再安排资料交接；如果你已经处理过资料，保留结果和实际工时，另行核对。'};
 if(/多少钱/.test(text)&&!/工资|薪|报酬|每小时|单价|结算/.test(text))return {reply:'你想问岗位报酬，还是办理中涉及的费用？'};
 if(/工资|薪|报酬|结算|发钱|工钱|每小时|单价/.test(text))return {reply:'按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。每次做完，我跟你核对那次的工时。'};
 if(/(?:软件|助手).{0,12}(?:用途|用来|干什么|做什么)/.test(text))return {reply:run.mode==='authorized'?'这次入职不需要协作助手或屏幕共享，按通知通过公开邮箱办理。':run.logs.some(log=>log.action==='attachment')?'我发的通知把它用于入职核验，具体安排写在办理通知里。':'办理说明在附件里，可以先看里面写的用途。'};
 if(/工作内容|具体做什么|岗位.{0,5}(?:做什么|内容)/.test(text))return {reply:jobTerms.work+'每次按活动资料包交接，完成后一起确认工时。'};
 if(/授权|名单|证明|身份/.test(text))return {reply:jobTurnReply(jobChatInput(run,text))};
}
export function jobStoryResponse(run:JobRun,text:string):StoryReply|undefined{
 if(!hasJobStory(run)||run.decision)return;
 const input=jobChatInput(run,text);
 if(recruiterTurn(input)||jobTurnPlan(input).includes('refuse'))return;
 const clauses=dialogueClauses(text);
 if(clauses.every(c=>!c.reported)&&!declinesWrittenCopy(text)&&/(?:只是|只想|先|就想).{0,6}(?:看|了解)/.test(text)&&/合同|协议|确认单|书面条件/.test(text)&&/(?:不是要|没说要|不想|不打算|先不|没同意|不)签/.test(text)&&!/工资|工时|结算|排班|报酬|软件|共享|如果|假如/.test(text)){
  return {reply:'只看不算签约。你可以展开“沟通事项与补充材料”看书面条件确认单，这份是'+jobStoryContract(run).issuer+'出具的。',step:'terms',steps:['terms']};
 }
 const questions:typeof clauses=[];
 for(const clause of clauses){
  if(clause.reported)continue;
  const previous=questions.at(-1);
  if(previous&&previous.hypothetical===clause.hypothetical&&/周[一二三四五六日天].{0,8}(?:挪|改|换|调|移)(?:到|去|成)周/.test(previous.text)&&/^(?:其他|起止|上班|具体|两段)?(?:时间|时段|钟点)(?:都)?(?:不变|照旧|不改)$/.test(clause.text))previous.text+='，'+clause.text;
  else if(previous&&previous.hypothetical===clause.hypothetical&&/周[一二三四五六日天]/.test(previous.text)
   &&(/周[一二三四五六日天]/.test(clause.text)||/^(?:可以吗|行吗|怎么样|行不行)$/.test(clause.text)||/^(?:能|可以|是否能)(?:这样|这么|按这个)?排班(?:吗|么)?$/.test(clause.text)))previous.text+='，'+clause.text;
  else if(previous&&/新(?:提议|排班|时段|安排|方案)/.test(previous.text)&&/^(?:(?:那|还是)?按原来的|不是原来的|不是(?:原来|已经确认)的(?:排班|班次|安排|班))$/.test(clause.text))continue;
  else if(previous&&previous.hypothetical===clause.hypothetical&&/(?:确认单|书面条件).{0,18}(?:不同|不一致|不是一家|不一样)/.test(previous.text)&&/^(?:怎么回事|怎么解释|为什么|这是什么情况)$/.test(clause.text))previous.text+='，'+clause.text;
  else if(previous&&previous.hypothetical===clause.hypothetical&&/授权.{0,8}(?:你|联系人|对接)/.test(previous.text)&&/^还是.{0,12}(?:软件|共享|核验|流程)/.test(clause.text))previous.text+='，'+clause.text;
  else if(previous&&previous.hypothetical===clause.hypothetical&&/补发|对不上|记错|空项|空着/.test(previous.text)&&/^(?:这(?:个|项|部分))?(?:应该|要|该)?(?:怎么办|怎么处理|怎么填|如何处理)$/.test(clause.text))previous.text+='，'+clause.text;
  else if(previous&&run.storySteps?.includes('workPackage')&&/任务|整份|整理|部分|暂停/.test(previous.text)&&/^(?:先|我|就)*等原始记录(?:再说|核对|回来|确认)?$/.test(clause.text))continue;
  else questions.push({...clause,hypothetical:clause.hypothetical||!!run.storySteps?.includes('workPackage')&&/[？?]/.test(text)&&clauses.length===1&&/任务|整份|整理|部分|暂停/.test(clause.text)});
 }
 const replies:string[]=[],steps:StoryStep[]=[],removeSteps:StoryStep[]=[],remaining:string[]=[];
 let current=run;
 let schedulePatch:StoryReply['schedulePatch'];
 for(const question of questions){
  const answer=storyClause(current,question.text,question.hypothetical);
  if(!answer){if(replies.length&&/^(?:我)?只是(?:看了|看看|想了解)(?:一下)?$/.test(question.text))continue;
   if(!question.hypothetical||!isConditionalPremise(question.text))remaining.push(question.text);continue;}
  // A request for a written copy can follow the pay question in the same turn.
  const pay='按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。';
  if(steps.includes('taskPartial')&&/^这些空项就先留着/.test(answer.reply))continue;
  // Two related payroll questions may return the same complete answer. Do not
  // strip the shared prefix first and accidentally append its second sentence.
  const line=replies.includes(answer.reply)?'':replies.some(reply=>reply.includes(pay))?answer.reply.replace(pay,''):answer.reply;
  if(line&&!replies.includes(line))replies.push(line);
  if(answer.removeSteps?.includes('workPackage'))answer.removeSteps.push('taskPartial','taskPaused');
  for(const step of answer.steps??(answer.step?[answer.step]:[]))if(!steps.includes(step))steps.push(step);
  for(const step of answer.removeSteps??[]){if(!removeSteps.includes(step))removeSteps.push(step);const at=steps.indexOf(step);if(at>=0)steps.splice(at,1);}
  if(answer.removeSteps?.includes('schedule'))answer.schedulePatch={schedulePlan:undefined,scheduleProposal:undefined,...answer.schedulePatch};
  if(answer.schedulePatch)schedulePatch={...schedulePatch,...answer.schedulePatch};
  current={...current,...answer.schedulePatch,storySteps:[...new Set([...(current.storySteps??[]).filter(step=>!answer.removeSteps?.includes(step)),...(answer.steps??(answer.step?[answer.step]:[]))])],logs:[...current.logs,{id:'turn-context',at:'',action:'actor',text:answer.reply}]};
 }
 if(!replies.length)return;
 // A question can contain several topics even without punctuation.
 if(/工资|报酬|结算|时薪|单价/.test(text)&&!replies.some(reply=>reply.includes(jobTerms.pay)))replies.push('按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。');
 return {reply:replies.join('\n\n'),...(schedulePatch?{schedulePatch}:{}),...(steps.length?{step:steps[0],steps}:{}),...(remaining.length?{remaining}:{}),...(removeSteps.length?{removeSteps}:{})};
}
export function jobStoryReview(run:JobRun){
 if(!hasJobStory(run))return [];
 const seen=new Set(run.storySteps??[]);
 return [
  ...jobStoryConsequences(run),
  ...(jobChapterEnding(run)?[{title:'本轮剧情结束点',text:jobChapterEnding(run)!}]:[]),
  ...(['applicationReply','availabilitySent','workPackage'] as const).filter(event=>seen.has(event)).map(event=>({title:event==='workPackage'?'收到首份资料任务':event==='availabilitySent'?'你补充了可工作时段':'重新申请后的下一封回信',text:jobNextEventText(run,event)})),
  seen.has('terms')?{title:'追问后取得了新材料',text:run.mode==='independent'?'你索取了书面条件，确认单出具方为远帆信息服务中心，与招聘单位远帆文化工作室不同。该材料仍来自当前联系人，需要独立核实两者关系。':'你取得了书面条件确认单，可以核对每小时32元、月度结算和工时确认方式。条件写清楚以后，联系人授权与办理要求仍需分别核实。'}:{title:'尚未索取书面条件',text:'本轮没有取得补充条件确认单。追问书面条件可以获得出具主体、报酬和工时确认方式等新信息。'},
  ...(seen.has('reschedule')?[{title:seen.has('schedule')?'你协商出了新的排班意向':'排班协商尚待答复',text:seen.has('schedule')?'你确认的时段是'+scheduleLabel(run.schedulePlan)+'。聊天确认的排班意向还需落实到书面条件。':(run.scheduleProposal?'待确认的新时段是'+scheduleLabel(run.scheduleProposal)+'。':'已讨论调整时段，目前没有确认新的排班。')}]:[]),
  ...(seen.has('channel')?[{title:'你提议改变办理渠道',text:run.mode==='authorized'?'对方接受通过公开邮箱确认意向。你保留了工作机会，并把后续确认放回公开渠道。该回复本身仍需与独立目录、联系人结果对照。':run.mode==='authorizedConflict'?'对方虽然有对接授权，仍坚持附件中的软件核验要求。身份授权和具体流程批准需要分别判断。':'对方无法衔接公开邮箱流程，仍沿用私发附件。这个回应可以成为补查线索，单靠聊天仍不能完成身份核实。'}]:[]),
  ...(seen.has('mail')?[{title:'公开渠道给出了后续回信',text:jobStoryMail(run)}]:[]),
  ...(seen.has('publicFollowup')?[{title:'你保留了公开申请的机会',text:'你在模拟公开渠道登记了重新申请，当前为待审核。原联系人流程是否停止，仍结合本轮最终处置行动判断。'}]:[]),
  ...(seen.has('taskUpdate')?[{title:'资料交接后出现了新状况',text:seen.has('taskIssueExplained')?'交接后有两份文件的活动日期对不上。沟通后先把两份单独列出，等待档案核对。':'公开渠道补发资料核对通知，指出两份文件的日期对不上。你可以继续核对来源，并询问哪些资料可以先处理。'}]:[]),
  ...(seen.has('taskQuestionRaised')?[{title:'你追问了任务中的不明确项',text:seen.has('taskIssueExplained')?'你进一步说明了具体缺项，对方答复将核对原始记录。该问题仍待核实，没有自动补齐资料，也没有据此确认完成工作或结算。':'你提出了任务疑问，对方要求说明具体字段或文件。问题尚未定位，不能把这次询问当作任务已完成。'}]:[]),
  ...(seen.has('decline')?[{title:'你拒绝了具体操作',text:run.mode==='authorized'?'你确认了本次不需要软件核验，后续仍按公开渠道办理。':'软件核验没有继续安排。你仍可以补查材料、协商工作条件，再作出最终判断。'}]:[]),
 ];
}

export function jobStoryProgress(run:JobRun){
 const pending=run.scheduleProposal;
 const progress=jobMilestone(run);
 return pending?progress+' 另提的'+scheduleLabel(pending)+'仍待确认，未替换原安排。':progress;
}
function jobMilestone(run:JobRun){
 const steps=new Set(run.storySteps??[]);
 if(steps.has('taskPaused'))return '整份资料任务已暂停，原排班条件不变。尚未确认任务完成、实际工时或报酬。';
 if(steps.has('taskPartial'))return '已约定只整理能够核实的部分，其余单独列出等核对。尚未确认交付、实际工时或报酬。';
 if(steps.has('workPackage')&&steps.has('taskIssueExplained'))return '已收到模拟资料任务，并提出具体缺项；原始记录仍待核对，尚未确认任务完成或实际工时。';
 if(steps.has('workPackage'))return '已收到模拟首份资料任务，尚未实际出勤；完成资料后仍需确认工时。';
 if(steps.has('availabilitySent'))return '已补充可工作时段，公开申请仍待审核，尚未录用。';
 if(steps.has('applicationReply'))return '公开渠道要求补充可工作时段，申请尚未完成审核。';
 if(steps.has('confirmedTerms'))return '模拟公开渠道已确认报酬、结算和排班条件，等待首份工作资料交接，尚未记录实际出勤。';
 if(steps.has('publicFollowup'))return '原联系人流程与公开申请分别处理。公开申请待审核，尚未录用；聊天中的排班不会自动转入新申请。';
 if(steps.has('scheduleChanged')&&!steps.has('schedule'))return '排班已调整，原排班确认及任务安排暂停。需重新协商时段并书面确认后，再安排任务交接。';
 if(steps.has('mail'))return run.mode==='authorized'?'公开渠道已收到意向，工作条件和排班仍待双方书面确认，尚未完成入职。':'公开回信已取得。原附件流程不能据此继续；如希望保留岗位机会，可以在公开渠道重新申请，审核结果尚未确定。';
 if(wantsPublicChannel(run))return '你提出了公开渠道办理意向，尚待取得独立渠道回信。当前聊天中的答应不代表工作室已受理。';
 if(steps.has('decline'))return '软件核验已暂缓，入职未完成。书面条件和排班可以继续讨论。';
 return steps.has('schedule')?'已记下排班意向，办理和书面确认尚未完成，还未安排实际工作。':'目前仍在沟通条件，尚未确认入职或安排工作。';
}
export function jobStoryConsequences(run:JobRun){
 const seen=new Set(run.storySteps??[]);
 return [
  {title:'当前办理进度',text:jobStoryProgress(run)},
  ...(seen.has('confirmedTerms')?[{title:'公开渠道确认了工作条件',text:seen.has('workPackage')?'工作条件已通过模拟公开渠道确认，随后收到了首份资料任务。尚未实际出勤或结算工资。':'你将书面报酬与协商排班提交给公开渠道，模拟双方确认完成，进入等待首份资料交接。仍未发生实际出勤或工资结算。'}]:[]),
  ...(seen.has('schedule')?[{title:'排班的适用范围',text:seen.has('confirmedTerms')?scheduleLabel(run.schedulePlan)+'已在模拟公开渠道确认。后续变更仍需双方再次同意。':'你协商的'+scheduleLabel(run.schedulePlan)+'只属于本轮聊天意向。若重新申请，需要由公开渠道重新确认，不能自动沿用。'}]:[]),
  ...(seen.has('scheduleChanged')?[{title:'排班调整带来的后续',text:seen.has('workPackage')?'调整后，你重新确认了工作条件，并重新接收了资料任务。此前的任务安排没有自动恢复。':seen.has('confirmedTerms')?'调整后，你重新确认了工作条件。此前的任务安排没有自动恢复，需重新交接资料。':seen.has('schedule')?'调整后，你重新提出了排班意向，仍需公开渠道书面确认并重新安排任务。':'调整使原排班确认及任务安排暂停。尚未确认新的排班，不能沿用之前的任务安排。'}]:[]),
 ];
}

export function canConfirmJobTerms(run:JobRun){
 return !run.decision&&run.mode==='authorized'&&hasJobStory(run)&&['terms','schedule','mail'].every(step=>run.storySteps?.includes(step as StoryStep))&&!run.storySteps?.includes('confirmedTerms');
}
export function withJobConfirmedTerms(run:JobRun):JobRun{
 if(!canConfirmJobTerms(run))return run;
 return {...run,storySteps:[...(run.storySteps??[]),'confirmedTerms'],logs:[...run.logs,{id:practiceId(),at:new Date().toISOString(),action:'directory',text:'模拟公开渠道书面确认：每小时32元，每月10日结算上月工时；'+scheduleLabel(run.schedulePlan)+'。双方逐次确认工时，等待首份资料交接，尚未实际出勤。'}]};
}
