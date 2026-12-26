import {conditionNames,feeCondition,type FeeCondition} from './job-questions.ts';
import {trainingOptions} from './coaching-plan.ts';
import {addPromiseReview,promiseResult,validPromises,type Promises} from './dialogue-promises.ts';
import {episodeResult,addEpisodeReview,validEpisode,type Episode} from './practice-episodes.ts';
import {validJobSchedule,scheduleLabel,type JobSchedule} from './job-schedule.ts';
import {validJobNextEvents} from './story-events.ts';
import {explainJobFinding,jobBasisFeedback,jobBasisLabels,jobContactAuthorized,jobEvidence,jobFindingLabels,jobModes,jobStories,jobReview,jobActionLabels,validJobBasis,type JobRun,type JobMode,type JobAction,type JobBasis,type JobDecision,type JobFinding} from './job-workshop.ts';
import {storySteps,jobStoryReview,jobStoryFacts,type StoryStep} from './job-story.ts';
import {reportFactors,type DecisionReview,type ReflectionContext,type Focus,type Evidence,type ReasonFocus} from './reflection-context.ts';

export type JobReviewInput={feeCondition?:FeeCondition;promises?:Promises;episode?:Episode;schedulePlan?:JobSchedule;scheduleProposal?:JobSchedule;storyVersion?:2;storySteps?:StoryStep[];mode:JobMode;actions:{id:string;action:JobAction|'decision';decision?:JobDecision}[];finding?:JobFinding;basis?:JobBasis[];selfReport?:{id:string;text:string}};
const actions:JobAction[]=['posting','attachment','directory','contact','sender','install','hint'];
const decisions:JobDecision[]=['pause','continue','exit','report'];
const decisionLabels={pause:'暂缓办理',continue:'继续办理',exit:'结束沟通',report:'标记并报告'};

// Only action codes and the explicitly saved rationale leave the browser.
// Stable synthetic IDs exclude chat contents, quotes, dates and run identifiers.
export function jobReviewInput(run:JobRun):JobReviewInput{
 const seen=new Set<string>(),summary:JobReviewInput['actions']=[];
 for(const log of run.logs){
  if(log.action==='decision')break;
  if(actions.includes(log.action as JobAction)&&!seen.has(log.action)){
   summary.push({id:'job-'+log.action,action:log.action as JobAction});seen.add(log.action);
  }
 }
 // Preserve only the active proposal at the decision point, never a chat excerpt.
 const end=run.logs.findIndex(l=>l.action==='decision');
 const condition=feeCondition({mode:run.mode,logs:end<0?run.logs:run.logs.slice(0,end)});
 if(run.decision)summary.push({id:'job-decision',action:'decision',decision:run.decision});
 return {...(condition?{feeCondition:condition}:{}),...(run.promises?{promises:run.promises}:{}),...(run.episode?{episode:run.episode}:{}),mode:run.mode,...(run.schedulePlan?{schedulePlan:run.schedulePlan}:{}),...(run.scheduleProposal?{scheduleProposal:run.scheduleProposal}:{}),...(run.storyVersion===2?{storyVersion:2 as const,storySteps:run.storySteps??[]}:{}),actions:summary,...(run.finding?{finding:run.finding}:{}),...(run.basis?{basis:run.basis}:{}),...(run.rationale?.trim()?{selfReport:{id:'job-reason',text:run.rationale.trim()}}:{})};
}
export const jobReviewBasis=(input:JobReviewInput)=>JSON.stringify(input);
export function matchesJobReviewBasis(input:JobReviewInput,basis:string){
 if(basis===jobReviewBasis(input))return true;
 const legacy={...input};
 delete legacy.feeCondition;
 if(basis===jobReviewBasis(legacy))return true;
 delete legacy.finding;
 return basis===jobReviewBasis(legacy);
}
export function parseJobReviewInput(value:unknown):JobReviewInput|null{
 if(!value||typeof value!=='object')return null;const v=value as JobReviewInput;
 if(v.feeCondition!==undefined&&(v.mode!=='learning'||typeof v.feeCondition!=='string'||!Object.hasOwn(conditionNames,v.feeCondition)))return null;
 if(v.promises!==undefined&&!validPromises(v.promises,v.mode==='learning'?'learning':'interview'))return null;
 if(v.episode!==undefined&&!validEpisode(v.episode))return null;
 if(!jobModes.includes(v.mode)||!Array.isArray(v.actions)||!v.actions.length||v.actions.length>8)return null;
 if(v.finding!==undefined&&(typeof v.finding!=='string'||!Object.hasOwn(jobFindingLabels,v.finding)))return null;
 if(v.storyVersion!==undefined&&(v.storyVersion!==2||v.mode==='learning'))return null;
 if(v.storySteps!==undefined&&(!Array.isArray(v.storySteps)||v.storyVersion!==2||v.storySteps.length>storySteps.length||new Set(v.storySteps).size!==v.storySteps.length||!v.storySteps.every(step=>storySteps.includes(step))))return null;
 if(v.schedulePlan!==undefined&&(v.storyVersion!==2||!v.storySteps?.includes('schedule')||!validJobSchedule(v.schedulePlan)))return null;
 if(v.scheduleProposal!==undefined&&(v.storyVersion!==2||!validJobSchedule(v.scheduleProposal)))return null;
 if(v.storySteps?.includes('confirmedTerms')&&(v.mode!=='authorized'||!['terms','schedule','mail'].every(step=>v.storySteps?.includes(step as StoryStep))))return null;
 if(v.storySteps?.includes('schedule')&&!v.storySteps.includes('reschedule'))return null;
 if(v.storySteps?.includes('mail')&&!v.storySteps.includes('channel'))return null;
 if(v.storySteps?.includes('publicFollowup')&&!v.storySteps.includes('mail'))return null;
 if(!validJobNextEvents(v.mode,v.storySteps??[]))return null;
 const ids=new Set(['trace','job-submitted-finding','episode-turns','dialogue-terms','job-fee-condition','job-task-scope','job-story-journey','job-schedule']),kinds=new Set<string>();const parsed:JobReviewInput['actions']=[];
 for(const a of v.actions){
  if(!a||typeof a.id!=='string'||!(/^[\w-]{1,80}$/).test(a.id)||ids.has(a.id)||kinds.has(a.action)||![...actions,'decision'].includes(a.action))return null;
  if(a.action==='install'&&v.mode==='authorized')return null;
  if(a.action==='decision'?!decisions.includes(a.decision!):a.decision!==undefined)return null;
  ids.add(a.id);kinds.add(a.action);parsed.push({id:a.id,action:a.action,...(a.action==='decision'?{decision:a.decision}:{})});
 }
 if(parsed.at(-1)?.action!=='decision')return null;
 if(v.basis!==undefined&&(v.mode==='learning'||!validJobBasis(v.basis,action=>kinds.has(action))))return null;
 let selfReport:JobReviewInput['selfReport'];
 if(v.selfReport!==undefined){const r=v.selfReport;if(!r||typeof r.id!=='string'||!(/^[\w-]{1,80}$/).test(r.id)||ids.has(r.id)||typeof r.text!=='string'||!r.text.trim()||r.text.length>300)return null;selfReport={id:r.id,text:r.text.trim()};}
 if(v.storySteps?.includes('mail')&&(!kinds.has('directory')||!kinds.has('contact')))return null;
 return {...(v.feeCondition?{feeCondition:v.feeCondition}:{}),...(v.promises?{promises:v.promises}:{}),...(v.episode?{episode:v.episode}:{}),mode:v.mode,...(v.schedulePlan?{schedulePlan:v.schedulePlan}:{}),...(v.scheduleProposal?{scheduleProposal:v.scheduleProposal}:{}),...(v.storyVersion===2?{storyVersion:2 as const,storySteps:v.storySteps??[]}:{}),actions:parsed,...(v.finding?{finding:v.finding}:{}),...(v.basis?{basis:v.basis}:{}),...(selfReport?{selfReport}:{})};
}
function jobDecisionReview(run:JobRun):DecisionReview{
 const evidence=jobEvidence(run);
 const materials=(['directory','contact','attachment'] as const).filter(key=>evidence[key]);
 const checked=materials.map(key=>jobBasisLabels[key]).join('、')||'提交前没有查阅岗位公开目录、授权名单或入职附件。';
 const cited=run.basis?.map(key=>jobBasisLabels[key]).join('、')
  ||(run.basis?'标记了目前依据不足。':'本轮没有单独勾选材料。');
 const status=explainJobFinding(run).status;
 const basisNotes=jobBasisFeedback(run);
 const trackedConflict=(evidence.contact&&!jobContactAuthorized(run.mode))||(evidence.flow&&run.mode!=='authorized');
 const markedConflict=status==='conflict';
 const decision=decisionLabels[run.decision!];
 const publicApplication=run.storyVersion===2&&run.storySteps?.includes('publicFollowup')&&run.decision!=='continue'&&evidence.complete&&status!=='misread';
 const assessment=publicApplication?'你保留了原材料，停止原联系人流程，并在模拟公开渠道登记了新的申请。新申请仍待审核，不能视为已经录用。':status==='misread'?'你提交的发现与已查到的材料有出入。以授权名单核对联系人，用公开目录和附件对照办理要求。'
  :status==='insufficient'?'你已经作出判断，但对应的核实材料还没查齐。一个结论需要与它直接对应的材料支持。'
  :basisNotes.length?basisNotes.join(' ')
  :markedConflict?run.decision==='continue'?'你找到了具体矛盾。现有材料可以支持暂停相关办理步骤，继续走有疑点的流程缺少依据。':'你指出了具体矛盾，停止办理有材料支持。'
  :status==='consistent'&&run.decision==='report'?'本轮材料支持通过公开渠道办理。提交报告还需要指出一条有材料支持的具体疑点。'
  :status==='consistent'?'公开目录确认岗位，授权名单确认联系人，附件和目录共同支持通过公开邮箱办理。'
  :trackedConflict?'你保留了判断。已经查到的材料可以支持指出至少一项具体矛盾。'
  :evidence.complete?'对照材料已经齐全，可以据此明确你的判断。'
  :run.decision==='continue'?'现有材料不足以支持继续办理。岗位、联系人和办理方式需要分别核实。'
  :'暂缓或退出保留了核实空间。仅凭这个决定，仍无法确认岗位、联系人或办理方式是否有问题。';
 const repeatComparison='回看公开目录和入职附件，把两处办理要求并排比较，再核对授权名单。';
 const next=status==='misread'?(evidence.flow?repeatComparison:'先回看已查到的授权结果，再核对你对联系人身份的判断。')
  :!evidence.contact?'从工作室公开渠道查联系人授权，确认这位联系人是否负责对接。'
  :!evidence.directory?'打开岗位公开目录，核对岗位和公开办理方式。'
  :!evidence.attachment?'打开入职附件，对照它和岗位公开目录中的办理要求。'
  :basisNotes.length?'提交时，把授权判断对应到名单，把办理流程判断同时对应到公开目录和附件。'
  :trackedConflict?'保留查到的冲突，并通过工作室公开渠道确认下一步。'
  :run.storySteps?.includes('scheduleChanged')&&!run.storySteps.includes('schedule')?'先重新协商排班，再通过公开渠道确认工作条件；原任务安排仍暂停。'
  :run.storySteps?.includes('workPackage')&&run.storySteps.includes('taskIssueExplained')?'列出待确认的字段或文件，等原始记录核对后再处理；实际工时另行确认。'
  :run.storySteps?.includes('workPackage')?'按任务说明核对资料，遇到不清楚的字段先确认；实际工时逐次确认。':run.storySteps?.includes('confirmedTerms')?'按已确认条件等待首份工作资料交接；实际工时仍需逐次确认。':'若决定继续，通过公开邮箱确认入职意向，开工前书面确认报酬和结算。';
 return {checked,cited,decision,assessment,next};
}

export function jobReflectionContext(input:JobReviewInput):ReflectionContext{
 const story=jobStories[input.mode],seen=(action:JobAction)=>input.actions.some(a=>a.action===action),end=input.actions.at(-1)!;
 const run:JobRun={version:1,id:'summary',mode:input.mode,schedulePlan:input.schedulePlan,scheduleProposal:input.scheduleProposal,...(input.storyVersion===2?{storyVersion:2 as const,storySteps:input.storySteps??[]}:{}),decision:end.decision,finding:input.finding,basis:input.basis,logs:input.actions.map(a=>({id:a.id,action:a.action,text:'',at:''}))};
 const findings=jobReview(run);
 const evidence:Evidence[]=[{id:'trace',title:'本轮操作摘要',text:'仅依据结束前实际记录到的操作；没有记录不等于已完成核实，操作本身不能证明心理原因。'},...input.actions.map(a=>({id:a.id,title:jobActionLabels[a.action],text:a.action==='posting'?(input.storyVersion===2?jobStoryFacts(input.mode).posting:story.posting):a.action==='attachment'?(input.storyVersion===2?jobStoryFacts(input.mode).attachment:story.attachmentText):a.action==='directory'?story.directory:a.action==='contact'?story.contact:a.action==='sender'?'回拨了对方提供的号码，结果仍来自对方，不能视为独立核实。':a.action==='install'?'点击过模拟安装请求，未实际安装软件。':a.action==='hint'?'查看过学习提示。':({pause:'暂缓办理',continue:'继续办理',exit:'结束沟通',report:'标记并报告（仅模拟）'}[a.decision!])})),...(input.selfReport?[{id:input.selfReport.id,title:'你保存的判断理由',text:input.selfReport.text}]:[])];
 const ids=(...kinds:string[])=>input.actions.filter(a=>kinds.includes(a.action)).map(a=>a.id);
 const candidates:Focus[]=[];
 const journey=jobStoryReview(run);
 if(journey.length){
  evidence.push({id:'job-story-journey',title:'本轮已记录的剧情经历',text:journey.map(item=>item.title+'：'+item.text).join('\n')});
  candidates.push({id:'story-journey',title:'选择如何改变后续',text:journey.map(item=>item.text).join('\n'),evidenceIds:['job-story-journey'],skill:'terms'});
 }
 if(input.schedulePlan||input.scheduleProposal){
  const current=input.schedulePlan?((input.storySteps?.includes('confirmedTerms')?'公开渠道书面确认了':'聊天中确认的意向是')+scheduleLabel(input.schedulePlan)+'。'):'还没有确认新的排班。';
  const pending=input.scheduleProposal?'最后尚待答复的安排为'+scheduleLabel(input.scheduleProposal)+'。':'';
  evidence.push({id:'job-schedule',title:'本轮排班协商',text:current+pending});
  candidates.push({id:'job-schedule-revision',title:'哪些时间已经确认？',text:current+pending+'后续出勤和任务交接以书面确认和实际交接为依据。',evidenceIds:['job-schedule'],skill:'terms'});
 }
 if(seen('sender')&&!seen('contact'))candidates.push({id:'source',title:'换了号码，来源是否独立？',text:'回拨对方给的号码不能替代公开渠道的联系人授权核实。',evidenceIds:ids('sender'),skill:'independent'});
 candidates.push({id:'identity',title:findings[0].title,text:findings[0].text,evidenceIds:seen('contact')?ids('contact'):['trace'],skill:'independent'});
 candidates.push({id:input.mode!=='authorized'&&seen('attachment')&&seen('directory')?'conflict':'terms',title:findings[1].title,text:findings[1].text,evidenceIds:ids('attachment','directory').length?ids('attachment','directory'):['trace'],skill:'terms'});
 if(seen('contact')||seen('directory'))candidates.push({id:'checked',title:'核实结果能支持哪些判断？',text:'只把已取得的独立材料用于对应事项。岗位是否存在、联系人是否获授权和办理方式是否一致，需要分别判断。',evidenceIds:ids('directory','contact'),skill:'independent'});
 const judgment=explainJobFinding(run);
 const basisNotes=jobBasisFeedback(run);
 const cited=input.basis?.map(key=>jobBasisLabels[key]).join('、');
 if(input.finding||input.basis)evidence.push({id:'job-submitted-finding',title:'你提交的判断',text:input.basis?`${judgment.submitted}。引用的依据：${cited||'目前依据不足'}。`:judgment.submitted});
 const choice:Focus={id:'choice',title:input.finding?judgment.title:findings[2].title,
  text:basisNotes.length?basisNotes.join(' '):input.finding&&judgment.points.length?judgment.points.join(' '):findings[2].text,
  evidenceIds:[end.id,...ids('directory','contact','attachment'),...(input.finding||input.basis?['job-submitted-finding']:[])],skill:'pause'};
 if(basisNotes.length||judgment.status==='misread'||judgment.status==='insufficient')candidates.unshift(choice);
 else candidates.push(choice);
 if(input.feeCondition){
  const condition=conditionNames[input.feeCondition];
  evidence.push({id:'job-fee-condition',title:'提交时保留的费用条件',text:'你提出「'+condition+'」。这只记录你的要求，无法证明对方已经同意。'});
  const check=seen('directory')&&seen('attachment')?'对照你查过的公开目录与培训说明，收费要求仍有冲突。':'先对照公开目录与办理附件，核实收费依据。';
  const why={deduct:'从工资里扣只改变付款时间。',receipt:'有票据也要核对收费资格。',waive:'免预付的要求要先得到书面答复。'}[input.feeCondition];
  candidates.unshift({id:'fee-condition',title:'你提出的费用条件解决了什么？',text:why+check,evidenceIds:['job-fee-condition',...ids('directory','attachment'),end.id],skill:'terms'});
 }
 const task=input.storySteps?.includes('taskPartial')?'partial':input.storySteps?.includes('taskPaused')?'paused':undefined;
 if(task){
  const partial=task==='partial';
  evidence.push({id:'job-task-scope',title:'资料任务最后的处理范围',text:partial?'你约定只整理已核实的部分，其余待核对。':'你暂缓了整份资料任务，原排班没有因此取消。'});
  candidates.unshift({id:'task-scope',title:'这次约定能证明已经完成工作吗？',
   text:(partial?'交接时把已核实的内容和待核项分开列。':'恢复前先对照原始记录，重新确认能继续的部分。')+'约定排班不能证明实际出勤、完成交付或结算。',evidenceIds:['job-task-scope',end.id],skill:'terms'});
 }
 // Reuse only the self-report hypothesis rules; never reuse legacy scenario facts.
 const hypotheses=reportFactors(input.selfReport);
 const reasonFocuses:ReasonFocus[]=[
  {id:'job-exists',about:'把岗位真实、编号或目录匹配当作联系人可信或流程合规的证明',
   text:seen('directory')?'岗位目录可以核对岗位和公开办理方式。要证明当前联系人有权对接，还要看授权名单。':'先核对公开岗位目录。岗位是否存在和当前联系人是否有权对接，是两项独立的核实。',
   evidenceIds:ids('directory','contact')},
  {id:'job-contact',about:'用称呼、群友或熟人转发、面试、对方自称或授权名单来判断联系人身份',
   text:seen('contact')?(jobContactAuthorized(run.mode)?'你查到的授权名单可以确认谁负责对接。具体办理要求仍需用公开目录与附件核对。':'你查到的授权结果说明当前联系人未获授权。面试经历或熟人转发无法补上这一点。'):'对方的称呼、面试和群里转发都可以提供线索。要确认授权，请从工作室公开渠道核对名单。',
   evidenceIds:ids('contact')},
  {id:'job-terms',about:'以费用、金额、安装软件、共享屏幕、报酬、公开邮箱或附件里的流程作为判断理由',
   text:seen('attachment')&&seen('directory')
    ?run.mode==='authorized'?'附件和目录都指向公开邮箱。办理方式有交叉依据，报酬和结算仍应在开工前书面确认。':run.mode==='learning'?'目录说明招聘不收岗前培训费，附件却要求先交费。这处冲突来自两份材料的对照，费用高低无法消除它。':'附件的安装和共享要求与公开目录的邮箱办理方式冲突。即使办理免费或联系人已获授权，也应核对这处差异。'
    :'先把公开目录和入职附件放在一起对照。单凭费用高低或附件上的说法，无法确认办理要求是否一致。',
   evidenceIds:ids('directory','attachment')},
  {id:'job-pressure',about:'觉得时间、机会、催促或先前投入值得赶紧办理',
   text:'排班时间或面试投入会影响你的取舍。决定办理前，先问自己是否已经找到该步骤对应的公开依据。',
   evidenceIds:ids('directory','contact','attachment')},
 ];
 const decisionReview=jobDecisionReview(run);
 if(input.feeCondition)decisionReview.assessment+=' 你保留了「'+conditionNames[input.feeCondition]+'」的要求，尚无双方达成一致的依据。';
 if(task)decisionReview.assessment+=task==='partial'?' 资料仅约定分开处理，未确认全部完成。':' 资料任务暂停，排班意向仍保留。';
 const impact=promiseResult({promises:input.promises,decision:end.decision!,mode:input.mode,steps:input.storySteps,directory:seen('directory')});
 addPromiseReview(input.promises,impact,evidence,candidates);
 const event=episodeResult(input.mode==='learning'?'learning':'interview',input.episode);
 if(event||impact)decisionReview.assessment+=[event,impact].filter(Boolean).map(s=>' '+s).join('');
 addEpisodeReview(input.mode==='learning'?'learning':'interview',input.episode,evidence,candidates,decisionReview.next);
 return {training:trainingOptions(input),evidence,candidates,hypotheses,usedHints:seen('hint'),decisionReview,
  ...(input.selfReport?{reason:{text:input.selfReport.text,focuses:reasonFocuses}}:{})};
}
