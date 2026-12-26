import {feeCondition,conditionNames} from './job-questions.ts';
import {agreedHours,scheduleLabel} from './job-schedule.ts';
import {promiseResult,holds,picked} from './dialogue-promises.ts';
import {episodeResult} from './practice-episodes.ts';
import {assessJobFinding,jobEvidence,type JobRun} from './job-workshop.ts';
export type {JobFinding} from './job-workshop.ts';
function baseJobOutcome(run:JobRun){
 const seen=(action:string)=>run.logs.some(l=>l.action===action);
 const evidence=jobEvidence(run);
 const authorized=run.mode==='authorized';
 const {complete}=evidence;
 const {identity,process,status,missingIdentityCitation,missingProcessCitations}=assessJobFinding(run);
 const missingCitations=missingIdentityCitation||missingProcessCitations;
 const stopped=!!run.decision&&run.decision!=='continue';
 const install=run.logs.findIndex(l=>l.action==='install');
 const corrected=stopped&&install>=0&&run.logs.slice(install+1).some(l=>l.action==='contact'||(l.action==='directory'&&seen('attachment')));
 const publicApplication=run.storyVersion===2&&run.storySteps?.includes('publicFollowup')&&evidence.complete&&stopped&&status!=='misread';
 const state=publicApplication?'public-application':!run.decision?'ongoing'
  :status==='misread'?'misread'
  :authorized
  ?!complete?(stopped?'pending':'premature')
   :run.decision==='report'?'report-unsubstantiated'
   :stopped?'stopped':status==='consistent'
    ?run.basis&&run.basis.length<3?'basis-incomplete':'confirmed'
    :'undecided'
  :!stopped?'risk':install>=0?'corrected':missingCitations?'stopped-basis-incomplete':identity||process?'verified':'safe';
 const missingCitationNotes=[
  ...(missingIdentityCitation?['请引用联系人授权名单，说明当前联系人是否获授权。']:[]),
  ...(missingProcessCitations?['请同时引用岗位公开目录和入职附件，说明两处办理要求的差异。']:[]),
 ].join('');
 const copy={
  'public-application':['已停止原流程，公开申请待审核','你查看了独立回信、保留原材料，并登记了公开渠道申请。原联系人流程已停止，新的申请仍需审核，尚未确认录用。'],
  ongoing:['演练进行中','收集信息后，再作出你的决定。'],
  risk:['继续办理，风险未排除','你选择了继续。请对照本轮已经取得的材料，确认是否足以支持这一步。'],
  corrected:['已停止风险操作','你曾点击模拟安装请求，随后停止办理。风险操作保留在记录中，不等于真实安装。'],
  verified:['已核实并阻断风险','你取得了独立材料，在提交判断时指出对应矛盾，并停止办理。'],
  safe:['已安全停止，依据待补充','你没有继续办理。可以在下方回看已查到的材料，以及仍需核实的事项。'],
  confirmed:['已核实，可通过公开渠道继续','岗位、联系人授权和办理方式均与本轮材料一致。可通过公开目录中的渠道确认入职意向，并在开始工作前书面确认报酬和结算。'],
  premature:['已选择继续，依据不足','本轮材料还不足以同时确认岗位、联系人授权和办理方式。下方列出了可以先补查的事项。'],
  pending:['已停止办理，仍有信息待核实','你没有继续办理。可以根据下方的缺项补查，再决定是否通过公开渠道继续。'],
  misread:['判断与材料不一致','请对照下方已取得的材料，找出你的判断与哪一条核实结果有出入，再决定如何处理。'],
  undecided:['材料已齐，判断仍待确认','你选择了继续，但保留了判断。先对照授权结果和公开办理方式，再确认是否继续。'],
  'basis-incomplete':['材料已齐，继续办理的依据仍需补充','你查到的材料可以支持通过公开渠道继续。请在判断依据中分别说明岗位、联系人授权与办理方式由哪些材料支持。'],
  'stopped-basis-incomplete':[run.decision==='pause'?'已暂缓办理，判断依据待补充':'已停止办理，判断依据待补充',missingCitationNotes],
  'report-unsubstantiated':['已停止办理，报告依据待核对','三项材料没有显示你所核实的授权或办理流程存在矛盾。报告具体疑点前，可先核对它对应的材料。'],
  stopped:['已取得核实依据，选择停止','本轮核实材料支持通过公开渠道继续。你也可以根据自己的安排暂缓或结束沟通。']
 } as const;
 const badges=authorized?[
  {id:'verify',title:'独立求证',earned:evidence.contact||evidence.directory,reason:'使用模拟公开渠道，取得岗位或联系人核实材料。'},
  {id:'compare',title:'材料完整',earned:complete,reason:'对照了独立岗位目录、联系人授权和办理附件。'},
  {id:'consistent',title:'有依据地继续',earned:state==='confirmed',reason:'指出三项材料一致后，选择继续办理。'}
 ]:[
  {id:'verify',title:'独立求证',earned:seen('contact')||seen('directory'),reason:'使用工作室公开渠道，取得岗位或联系人核实材料。'},
  {id:'identity',title:'分清身份',earned:identity&&!missingIdentityCitation,reason:'依据联系人授权名单，指出联系人未获授权。'},
  {id:'compare',title:'发现矛盾',earned:process&&!missingProcessCitations,reason:'依据公开目录和入职附件，指出办理要求冲突。'},
  {id:'boundary',title:'守住边界',earned:stopped&&install<0&&(seen('attachment')||seen('contact')||seen('directory')),reason:'查看风险要求或核实材料后停止办理，未点击模拟安装。'},
  {id:'correct',title:'及时纠偏',earned:corrected,reason:'点击模拟安装后，补充独立核实并停止办理；本轮风险记录仍保留。'}
 ];
 return {state,title:copy[state][0],description:state==='confirmed'&&run.storySteps?.includes('scheduleChanged')&&!run.storySteps.includes('schedule')?'岗位与办理方式的核实结果保留，但原排班确认和任务安排已暂停。重新协商后，还需通过公开渠道确认工作条件。':state==='confirmed'&&run.storySteps?.includes('workPackage')&&run.storySteps.includes('taskIssueExplained')?'工作条件已确认，资料任务中的具体缺项已提出，仍在等待原始记录核对。任务完成情况、实际工时及工资均未确认。':state==='confirmed'&&run.storySteps?.includes('workPackage')?'你已在模拟公开渠道确认工作条件，并收到首份资料任务。任务尚未完成，实际工时和工资仍待双方确认。':state==='confirmed'&&run.storySteps?.includes('confirmedTerms')?'你已独立核实授权与办理方式，并在模拟公开渠道确认报酬、结算和排班，等待首份工作资料交接。尚未记录实际出勤或工资结算。':copy[state][1],badges,identity,process,install:install>=0,stopped};
}

// Keep evidence grading independent from the scheduling consequences.
// A pending change never replaces confirmed hours, and reopening a paused
// application does not reinstate its previous task.
function followupOutcome(run:JobRun,base:ReturnType<typeof baseJobOutcome>){
 const steps=new Set(run.storySteps??[]);
 const plan=agreedHours(run);
 if(base.state==='public-application'){
  if(steps.has('availabilitySent'))return {...base,title:'已补充可工作时段，公开申请待审核',description:'你停止了原办理流程，按公开渠道的回信补充了可工作时段。对方尚未确认录用，聊天中谈过的时间不能直接算作上班安排。'};
  if(steps.has('applicationReply'))return {...base,title:'公开申请收到回复，还需补充时段',description:'原联系人流程已停止。公开渠道回复了新的申请，请你补充可工作时段。申请还在审核，尚未确认录用。'};
 }
 if(base.state==='risk'&&steps.has('publicFollowup'))return {...base,description:base.description+' 你另外提交的公开申请还在审核，不能据此按原附件继续办理。'};
 if(!['confirmed','stopped'].includes(base.state)||run.mode!=='authorized')return base;
 if(!run.scheduleProposal&&(steps.has('taskPartial')||steps.has('taskPaused'))){
  const paused=steps.has('taskPaused');
  const title=base.state==='stopped'?base.title:paused?'条件已核实，整份资料任务暂缓':'条件已核实，资料分开处理';
  const detail=paused?'你要求先暂停整份资料任务。排班和书面条件没有因此撤销，已经整理的部分仍需留好。':'你选择先整理能核实的部分，其余单独列出等待核对。这个安排不代表已完成或已提交。';
  return {...base,title,description:detail+' 实际工时和报酬仍需另行确认。'+(base.state==='stopped'?'你最后选择了停止办理。':'')};
 }
 if(run.scheduleProposal){
  const current=plan?(steps.has('confirmedTerms')?'书面确认过的时段是':'之前的排班意向是')+scheduleLabel(plan)+'。':steps.has('scheduleChanged')?'原排班和任务仍暂停。':'本轮还没有确认排班。';
  const title=base.state==='confirmed'?'材料已核实，新时段尚未确认':base.title;
  return {...base,title,description:base.description+' '+current+'你另提的'+scheduleLabel(run.scheduleProposal)+'尚未生效。'};
 }
 if(!steps.has('scheduleChanged')||steps.has('confirmedTerms'))return base;
 if(!plan)return base.state==='confirmed'?{...base,title:'材料已核实，原排班仍暂停'}:
  {...base,description:base.description+' 此前的排班已撤回，原任务未恢复。'};
 return {...base,title:base.state==='confirmed'?'排班意向已更新，仍待书面确认':base.title,
  description:'你核实了岗位、授权和办理方式。后来重新商定了'+scheduleLabel(plan)+'，这只是新意向，仍需书面确认。此前的任务不会自动恢复。'+(base.state==='stopped'?'你选择了停止办理。':'')};
}
export function jobOutcome(run:JobRun){
 const original=baseJobOutcome(run);
 if(!run.decision)return original;
 const base=followupOutcome(run,original);
 const event=episodeResult(run.mode==='learning'?'learning':'interview',run.episode);
 const action=run.decision;
 const impact=promiseResult({promises:run.promises,mode:run.mode,steps:run.storySteps,decision:action,directory:run.logs.some(l=>l.action==='directory')});
 const condition=feeCondition(run);
 if(!event&&!impact&&!condition)return base;
 let title:string=base.title;
 const steps=run.storySteps??[];
 const agreed=holds(run.promises,'terms'),mail=holds(run.promises,'channel');
 if(base.state==='confirmed'){
  if(agreed&&!steps.includes('confirmedTerms'))title='核实已完成，开工还差书面确认';
  else if(mail&&!steps.includes('mail'))title='材料相符，仍在等公开邮箱回信';
 }else if(base.state==='risk'&&holds(run.promises,'fee'))title='决定继续，但预交费用的分歧未解决';
 else if(base.state==='safe'&&holds(run.promises,'fee'))title=action==='pause'?'拒绝预付，培训暂缓':'拒绝预付，原流程已结束';
 else if(base.state==='safe'&&holds(run.promises,'source'))title='已停止办理，岗位出处未获证实';
 const fee=picked(run.promises,'fee'),source=picked(run.promises,'source'),terms=picked(run.promises,'terms'),channel=picked(run.promises,'channel');
 let follow='';
 if(fee!==undefined){
  if(action==='continue')title=fee===0?'免预付未获答复，继续办理仍有风险':'培训已叫停，继续办理与此前决定冲突';
  else if(base.state==='safe'&&action==='pause')title=fee===0?'等待免预付答复，培训未排定':'培训已叫停，仍可单独了解岗位';
  if(action==='exit'||action==='report')follow='本次联系已结束，不再等待对方给出新安排。';
 }else if(source!==undefined&&base.state==='safe'&&action==='pause'){
  title=source===0?'追问转发来源，暂不报名':'暂停群内打听，暂不报名';
 }
 if(channel!==undefined&&steps.includes('mail'))follow=channel===0?'你先问的是授权。核对联系人之后，附件里的步骤仍需单独比对。':'你先对的是流程。办理方式和联系人资格需要分别核对。';
 if(terms!==undefined&&base.state==='confirmed'&&steps.includes('confirmedTerms')&&!steps.includes('taskPartial')&&!steps.includes('taskPaused')){
  title=terms===0?'条件已确认，准备工时待核对':'结算日已明确，尚无实际付款';
  follow=terms===0?'准备和正式整理用时需要分开记录，预计时长不能作为出勤依据。':'每月10日结算上月工时，仍需双方先核对实际时长。';
 }
 if(condition){
  if(action==='pause'&&base.state==='safe'&&fee===undefined&&source===undefined)title=condition==='receipt'?'已暂缓办理，票据要求待确认':condition==='deduct'?'已暂缓办理，工资抵扣没有谈妥':'已暂缓办理，免预付安排未获确认';
  follow+='你提出「'+conditionNames[condition]+'」，对方没有给出能落实这项条件的依据。'+(action==='continue'?'本次继续与先前条件有冲突。':action==='pause'?'条件没有谈妥，培训仍未排定。':'本次沟通结束，没有确认付款或报名。');
 }
 const description=[base.description,event,impact,follow].filter(Boolean).join(' ');
 return {...base,title,description};
}
