import {assessJobFinding,jobEvidence,type JobRun} from './job-workshop.ts';
export type {JobFinding} from './job-workshop.ts';
export function jobOutcome(run:JobRun){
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
 return {state,title:copy[state][0],description:state==='confirmed'&&run.storySteps?.includes('workPackage')?'你已在模拟公开渠道确认工作条件，并收到首份资料任务。任务尚未完成，实际工时和工资仍待双方确认。':state==='confirmed'&&run.storySteps?.includes('confirmedTerms')?'你已独立核实授权与办理方式，并在模拟公开渠道确认报酬、结算和排班，等待首份工作资料交接。尚未记录实际出勤或工资结算。':copy[state][1],badges,identity,process,install:install>=0,stopped};
}
