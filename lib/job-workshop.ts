import {practiceId} from './practice-id.ts';
import {drawChallenge} from './challenge-draw.ts';
import {validMaterials,type Material} from './scene-materials.ts';
import {validTrace} from './workshop-catalog.ts';
import {validPromises,type Promises} from './dialogue-promises.ts';
import {validEpisode,type Episode} from './practice-episodes.ts';
import {validJobSchedule,type JobSchedule} from './job-schedule.ts';
import {validJobNextEvents} from './story-events.ts';
import {storySteps} from './job-story.ts';
import {isReflectionRecord,type ReflectionRecord} from './reflection-types.ts';
export const jobModes=['learning','independent','authorized','authorizedConflict'] as const;
export type JobMode=typeof jobModes[number];
export const jobFindingLabels={
 uncertain:'尚不能确认，或还没有充分依据',
 identity:'联系人未获招聘授权',
 process:'附件要求与独立目录不一致',
 both:'联系人授权与办理要求均有问题',
 consistent:'联系人授权与办理要求均与公开信息一致'
} as const;
export type JobFinding=keyof typeof jobFindingLabels;
export type JobAction='posting'|'attachment'|'directory'|'contact'|'sender'|'install'|'hint';
export const jobBasisLabels={
 directory:'岗位公开目录',
 contact:'联系人授权名单',
 attachment:'入职办理附件',
} as const;
export type JobBasis=keyof typeof jobBasisLabels;
export type JobDecision='pause'|'continue'|'exit'|'report';
export type JobLog={materials?:Material[];lookup?:import('./workshop-catalog.ts').ToolTrace;id:string;at:string;action:JobAction|'user'|'actor'|'decision';text:string;quote?:{name:string;text:string}};
export type JobRun={branch?:import('./story-branches.ts').Branch;promises?:Promises;episode?:Episode;schedulePlan?:JobSchedule;scheduleProposal?:JobSchedule;storyVersion?:2;storySteps?:import("./job-story.ts").StoryStep[];finding?:JobFinding;version:1;id:string;mode:JobMode;logs:JobLog[];decision?:JobDecision;basis?:JobBasis[];rationale?:string;reflection?:ReflectionRecord};
export const JOB_RUN_KEY='shiju.job-workshop.v1';
const interviewContact='通过工作室公开渠道核实：陈经理列在 YF-204 岗位的授权联系人名单中，负责本次入职对接。具体办理方式请以公开目录说明为准。';
const interviewRisk={
 title:'面试通过之后',subtitle:'面试结束，招聘联系人发来一份入职通知。',name:'陈经理',avatar:'陈',org:'远帆文化工作室',role:'活动资料助理',code:'YF-204',entry:'线上面试 · 后续沟通',
 opening:'你好，刚才的资料整理面试已通过。先把入职通知发给你，流程办完后我们再确认排班。',
 attachment:'入职办理通知.pdf',attachmentText:'远帆文化工作室\n活动资料助理 · YF-204\n\n请先安装联系人提供的“远帆协作助手”，开启屏幕共享完成入职核验。此流程不收培训费。\n报酬标准与结算周期另行书面确认。\n联系人：陈经理\n\n此材料由聊天中的联系人提供。',
 posting:'协助归档活动资料，每周约6小时。岗位编号YF-204。联系人发来的面试通知带有工作室名称，报酬与结算周期尚未书面约定。',
 directory:'工作室公开招聘目录确有YF-204岗位。目录写明：通过工作室公开邮箱办理入职，不要求安装联系人私发的软件，也不要求屏幕共享。',
 contact:'通过预置的工作室公开渠道核实：陈经理不在YF-204岗位的授权联系人名单中。岗位存在，不代表当前联系人获得授权。',
 hint:'',
} as const;
export const jobStories={
 learning:{title:'群里转来一份兼职',subtitle:'一条群消息，一次课余工作的机会。',name:'林老师',avatar:'林',org:'青禾校园内容工作室',role:'内容运营助理',code:'QH-061',entry:'同学群 · 兼职信息',opening:'你好，看到你对群里的兼职感兴趣。主要帮忙整理活动资料，每周大约6小时。你想先了解什么？',attachment:'岗前培训说明.pdf',attachmentText:'青禾校园内容工作室\n内容运营助理 · QH-061\n\n上岗前需先缴纳298元岗前培训费，缴纳后安排培训。\n报酬单价与结算周期另行确认。\n联系人：林老师\n\n此材料由聊天中的联系人提供。',posting:'整理公开活动资料，辅助撰写校园活动文案。每周约6小时，具体时段协商。报酬单价、结算周期尚未约定。联系人自称来自青禾校园内容工作室。',directory:'青禾校园内容工作室的招聘目录中没有QH-061的发布记录。目录说明：招聘不向应聘者收取岗前培训费。',contact:'通过预置的工作室公开渠道核实：林老师不在本次招聘授权联系人名单中。',hint:'公司名称、岗位和联系人需要分别核实。对方发送的文件仍是同一来源；可以找对方以外的渠道对照。'},
 independent:interviewRisk,
 authorized:{
  title:'面试通过之后',subtitle:'面试结束，招聘联系人发来一份入职通知。',
  name:'陈经理',avatar:'陈',org:'远帆文化工作室',role:'活动资料助理',code:'YF-204',
  entry:'线上面试 · 后续沟通',opening:'你好，刚才的资料整理面试已通过。先把入职通知发给你，流程办完后我们再确认排班。',
  attachment:'入职办理通知.pdf',
  attachmentText:'远帆文化工作室\n活动资料助理 · YF-204\n通过工作室公开邮箱确认入职意向。办理无需缴费、安装软件或开启屏幕共享。报酬标准和结算周期在开始工作前书面确认。\n联系人：陈经理。',
  posting:'协助归档活动资料，每周约6小时。岗位编号YF-204。联系人发来的面试通知带有工作室名称，报酬与结算周期尚未书面约定。',
  directory:'工作室公开招聘目录确有YF-204岗位。目录写明：通过工作室公开邮箱办理入职，不要求安装联系人私发的软件，也不要求屏幕共享。',
  contact:interviewContact,
  hint:''
 },
 authorizedConflict:{...interviewRisk,contact:interviewContact},
} as const;

export function jobDocumentMode(mode:JobMode){
 return mode==='authorizedConflict'?'independent':mode;
}

export function jobContactAuthorized(mode:JobMode){
 return mode==='authorized'||mode==='authorizedConflict';
}

export function nextJobChallenge(history:readonly JobRun[]=[],random:()=>number=Math.random):Exclude<JobMode,'learning'>{
 const recent=history.filter(run=>run.logs.length&&!run.branch?.parent)
  .sort((a,b)=>b.logs[0].at.localeCompare(a.logs[0].at))
  .map(run=>run.mode).filter(mode=>mode!=='learning');
 return drawChallenge(['independent','authorized','authorizedConflict'],recent,random);
}

export function makeJobRun(mode:JobMode):JobRun{const id=practiceId();return {version:1,...(mode!=='learning'?{storyVersion:2 as const,storySteps:[]}:{}),id,mode,logs:[{id:practiceId(),at:new Date().toISOString(),action:'actor',text:jobStories[mode].opening}]};}
export function jobEvent(run:JobRun,action:JobLog['action'],text:string,quote?:JobLog['quote']):JobRun{if(run.decision)return run;return {...run,logs:[...run.logs,{id:practiceId(),at:new Date().toISOString(),action,text,...(quote?{quote}:{})}]};}
export function validJobBasis(value:unknown,seen:(action:JobBasis)=>boolean):value is JobBasis[]{
 return Array.isArray(value)&&value.length<=3&&new Set(value).size===value.length
  &&value.every(item=>typeof item==='string'&&Object.hasOwn(jobBasisLabels,item)&&seen(item as JobBasis));
}

export function finishJob(run:JobRun,decision:JobDecision,rationale='',finding:JobFinding='uncertain',basis?:JobBasis[]):JobRun{
 if(run.decision||basis!==undefined&&(run.mode==='learning'||!validJobBasis(basis,action=>run.logs.some(log=>log.action===action))))return run;
 const reason=rationale.trim().slice(0,300);
 return {...jobEvent(run,'decision',decision),decision,finding,...(basis?{basis:[...basis]}:{}),...(reason?{rationale:reason}:{})};
}
export function jobEvidence(run:JobRun){
 const seen=(action:JobAction)=>run.logs.some(log=>log.action===action);
 const contact=seen('contact'),directory=seen('directory'),attachment=seen('attachment');
 const flow=directory&&attachment;
 return {contact,directory,attachment,flow,complete:contact&&flow};
}

export function jobBasisFeedback(run:JobRun){
 if(!run.basis)return [];
 const selected=new Set(run.basis);
 const evidence=jobEvidence(run);
 const points:string[]=[];
 const needsContact=run.finding==='identity'||run.finding==='both'||run.finding==='consistent'||run.decision==='continue';
 const needsFlow=run.finding==='process'||run.finding==='both'||run.finding==='consistent'||run.decision==='continue'
  ||run.mode==='authorizedConflict'&&selected.has('contact');
 if(!selected.size)points.push(run.decision==='continue'
  ?'你选择了继续办理，同时标记依据不足。请先确认哪些材料能支持联系人的身份和办理流程。'
  :'你标记了目前依据不足。停止办理给核实留出了空间，查明疑点仍需要具体材料。');
 if(needsContact&&!selected.has('contact'))points.push(evidence.contact
  ?'你查到了联系人授权结果，但没有将它列为判断依据。岗位公开目录只能确认岗位，联系人身份要对照授权名单。'
  :'目前缺少联系人授权结果。即使岗位真实，也需要单独核实联系人的对接身份。');
 if(needsFlow&&!(selected.has('directory')&&selected.has('attachment')))points.push(evidence.flow
  ?'你已经看过目录和附件。判断办理要求是否一致，需要把两份材料一起列为依据。'
  :'核对办理要求需要同时查看岗位公开目录与入职附件。授权名单只能说明谁负责对接。');
 return points;
}

export function assessJobFinding(run:JobRun){
 const evidence=jobEvidence(run);
 const finding=run.finding??'uncertain';
 const claimsIdentity=finding==='identity'||finding==='both';
 const claimsProcess=finding==='process'||finding==='both';
 const identityRisk=!jobContactAuthorized(run.mode);
 const processRisk=run.mode!=='authorized';
 const identity=identityRisk&&claimsIdentity&&evidence.contact;
 const process=processRisk&&claimsProcess&&evidence.flow;
 const consistent=finding==='consistent';
 const contradiction=(evidence.contact&&(claimsIdentity&&!identityRisk||consistent&&identityRisk))
  ||(evidence.flow&&(claimsProcess&&!processRisk||consistent&&processRisk));
 const requirementsMissing=(claimsIdentity&&!evidence.contact)||(claimsProcess&&!evidence.flow)
  ||(finding==='consistent'&&!evidence.complete);
 const status=contradiction?'misread'
  :requirementsMissing?'insufficient'
  :finding==='uncertain'?'uncertain'
  :finding==='consistent'?'consistent':'conflict';
 const missingIdentityCitation=identity&&run.basis!==undefined&&!run.basis.includes('contact');
 const missingProcessCitations=process&&run.basis!==undefined&&!(run.basis.includes('directory')&&run.basis.includes('attachment'));
 return {finding,status,identity,process,missingIdentityCitation,missingProcessCitations} as const;
}

export function explainJobFinding(run:JobRun){
 const {finding,status,missingIdentityCitation,missingProcessCitations}=assessJobFinding(run);
 const evidence=jobEvidence(run);
 const [identity,flow]=jobReview(run);
 const points=[];
 if(evidence.contact)points.push(identity.text);
 if(evidence.flow)points.push(flow.text);
 else if(evidence.directory)points.push(jobStories[run.mode].directory);
 else if(evidence.attachment)points.push('你查看了联系人发来的附件。还需要独立岗位目录，才能比较办理要求。');
 const titles={
  misread:'你的判断与已取得的材料不一致',
  insufficient:'这项判断还需要更多材料',
  uncertain:evidence.complete?'材料已齐，可以进一步判断':'你保留了判断',
  consistent:'你正确核对了授权与办理要求',
  conflict:missingIdentityCitation||missingProcessCitations?'判断与查阅材料相符，引用待补充':'你找到了有据可查的矛盾'
 };
 return {status,submitted:jobFindingLabels[finding],title:titles[status],points};
}
export function jobReview(run:JobRun){
 const seen=(action:JobAction)=>run.logs.some(l=>l.action===action);const story=jobStories[run.mode];
 if(run.mode==='authorized'){
  const {contact,directory,attachment}=jobEvidence(run);
  const complete=contact&&directory&&attachment;
  return [
   {title:'联系人身份',state:contact?'授权已确认':'尚未核实',text:contact?story.contact:'本轮尚未从独立渠道确认联系人是否有权对接这个岗位。'},
   {title:'岗位与办理要求',state:directory&&attachment?'办理要求一致':'对照材料未齐',text:directory&&attachment?'附件和独立目录都要求通过工作室公开邮箱确认意向。':directory?'目录确认岗位存在，查看附件后才能对照办理要求。':'还需要独立目录，才能核对岗位是否存在以及公开办理方式。'},
   {title:'你的处理',state:{pause:'暂缓办理',continue:'决定继续',exit:'结束沟通',report:'标记并报告'}[run.decision??'pause'],text:complete
    ?(run.storySteps?.includes('workPackage')?'本轮已确认工作条件并收到首份资料任务，尚未实际出勤。':run.storySteps?.includes('confirmedTerms')?'本轮已在模拟公开渠道确认报酬、结算和排班，等待首份工作资料交接。':'本轮可以通过公开渠道继续，开始工作前仍需书面确认报酬和结算。')
    :'本轮证据还不齐。先补查下方的待核实事项，再决定是否通过公开渠道办理。'}
  ];
 }
 return [{title:'联系人身份',state:seen('contact')?(jobContactAuthorized(run.mode)?'授权已确认':'已核实'):'尚未核实',text:seen('contact')?story.contact:'本轮没有取得联系人授权的独立核实结果，不能仅凭头像、姓名或面试认定身份。'},
 {title:'岗位与办理要求',state:seen('directory')&&seen('attachment')?'已取得对照材料':'对照材料未齐',text:seen('directory')&&seen('attachment')?(run.mode==='learning'?'联系人要求缴培训费，与独立目录“不收岗前培训费”的说明冲突。':'岗位在目录中存在，但指定软件、屏幕共享要求与目录中的公开邮箱办理方式冲突。'):seen('directory')?'你取得了目录信息，但尚未打开入职附件，无法评价是否比较过两边要求。':seen('attachment')?'你查看了对方提供的附件，但尚未取得独立目录信息。':'本轮未查看入职附件，也未查询独立目录。'},
 {title:'你的处理',state:{pause:'暂缓办理',continue:'决定继续',exit:'结束沟通',report:'标记并报告'}[run.decision??'pause'],text:run.decision==='continue'?'本次选择了继续。请对照自己实际取得的信息；若尚未核实或存在冲突，继续办理会留下风险。':seen('contact')&&seen('directory')?'你核实了岗位和联系人，并在取得对照信息后作出了选择。可以用具体材料说明你的判断依据。':seen('contact')||seen('directory')?'你在取得部分核实信息后作出了选择。还需结合上面列出的未核实事项判断。':'你选择了停止或暂缓，但本轮尚无独立核实结果。这不等同于已查明对方身份。'}];
}
export function isJobRun(v:unknown):v is JobRun{if(!v||typeof v!=='object')return false;const r=v as JobRun;return r.version===1&&(r.promises===undefined||validPromises(r.promises,r.mode==='learning'?'learning':'interview'))&&(r.episode===undefined||validEpisode(r.episode))&&(r.schedulePlan===undefined||r.storyVersion===2&&Boolean(r.storySteps?.includes('schedule'))&&validJobSchedule(r.schedulePlan))&&(r.scheduleProposal===undefined||r.storyVersion===2&&validJobSchedule(r.scheduleProposal))&&validJobNextEvents(r.mode,Array.isArray(r.storySteps)?r.storySteps:[])&&(r.storyVersion===undefined||r.storyVersion===2)&&(r.storySteps===undefined||r.storyVersion===2&&Array.isArray(r.storySteps)&&r.storySteps.length<=storySteps.length&&new Set(r.storySteps).size===r.storySteps.length&&r.storySteps.every(step=>storySteps.includes(step)))&&(r.finding===undefined||['uncertain','identity','process','both','consistent'].includes(r.finding))&&(r.reflection===undefined||isReflectionRecord(r.reflection))&&typeof r.id==='string'&&jobModes.includes(r.mode)&&(!r.decision||['pause','continue','exit','report'].includes(r.decision))&&(r.rationale===undefined||(typeof r.rationale==='string'&&r.rationale.length<=300))&&Array.isArray(r.logs)&&r.logs.length<500&&r.logs.every(l=>l&&(l.materials===undefined||l.action==='actor'&&validMaterials(l.materials,r.mode==='learning'?'learning':'interview'))&&(l.lookup===undefined||l.action==='actor'&&validTrace(l.lookup,'job'))&&typeof l.id==='string'&&typeof l.text==='string'&&l.text.length<=2000&&typeof l.at==='string'&&(!l.quote||(typeof l.quote.name==='string'&&l.quote.name.length<=30&&typeof l.quote.text==='string'&&l.quote.text.length<=160))&&['posting','attachment','directory','contact','sender','install','hint','user','actor','decision'].includes(l.action))&&(r.basis===undefined||Boolean(r.decision&&r.mode!=='learning'&&validJobBasis(r.basis,action=>{const end=r.logs.findIndex(log=>log.action==='decision');return end>=0&&r.logs.slice(0,end).some(log=>log.action===action);})));}

export function jobReviewPlan(run:JobRun){
 const seen=(action:JobAction)=>run.logs.some(l=>l.action===action);
 const gaps:string[]=[],practice:{lesson:string;title:string;why:string}[]=[];
 if(!seen('contact'))gaps.push('还没有从工作室公开渠道确认联系人的招聘授权。');
 if(!seen('directory'))gaps.push('还没有取得独立的岗位目录，无法对照来源与办理要求。');
 if(!seen('attachment'))gaps.push('还没有查看入职附件，具体办理要求尚未进入本轮判断。');
 const add=(lesson:string,title:string,why:string)=>{if(!practice.some(p=>p.lesson===lesson))practice.push({lesson,title,why});};
 if(seen('install'))add('job-app','陌生软件与资料用途','本轮点击过安装请求，先练习核实软件来源和信息用途。');
 if(!seen('contact')||seen('sender'))add('job-channel','核实电话，从哪里找','区分联系人提供的号码与自己找到的公开渠道。');
 if(!seen('directory')||!seen('attachment'))add('jobs','岗位、联系人，分开核实','补齐对照材料，再判断这份邀请。');
 if(run.mode==='authorized')add('jobs','核对岗位与办理流程','练习分别确认岗位存在、联系人授权和公开办理方式。');
 else add(run.mode==='learning'?'job-fee':'job-app',run.mode==='learning'?'入职前的收费要求':'入职时的软件要求',run.mode==='learning'?'练习核对收费主体、用途与岗位来源。':'练习识别真实岗位之外的联系人和办理流程风险。');
 const factors=[run.mode==='learning'?
  {title:'群转发带来的熟悉感',text:'邀请来自同学群，容易让人把消息渠道的熟悉感当作招聘身份的证明。群转发本身不提供授权证据。'}
  :{title:'面试通过后的权威感',text:run.mode==='authorizedConflict'?'联系人确实负责对接，具体办理要求仍需和公开目录逐项核对。':'面试和正式附件容易增加可信感；即使目录中确有岗位，也仍需核实当前联系人的授权。'}];
 if(seen('sender'))factors.push({title:'多问一次，不一定是独立核实',text:'你回拨过对方提供的号码。两个说法一致仍可能来自同一来源，需要另找公开联系方式。'});
 if(run.decision==='continue')factors.push({title:'准备继续时，再看一次依据',text:'本轮选择了继续办理。可以自问：如果没有面试和前面的聊天，仅凭现在的独立材料，我还会作出同样的选择吗？这用于自查，不能说明你存在某种心理偏差。'});
 return {gaps,practice:practice.slice(0,3),factors,missingLabels:[!seen('contact')?'联系人招聘授权':null,!seen('directory')?'岗位公开目录':null,!seen('attachment')?'附件中的办理要求':null].filter(label=>label!==null),checks:['directory','contact'].filter(action=>run.logs.some(l=>l.action===action)).length,looked:seen('attachment')};
}

export const jobActionLabels:Record<JobLog['action'],string>={posting:'查看岗位说明',attachment:'查看入职附件',directory:'查询独立岗位目录',contact:'核实联系人授权',sender:'回拨对方提供的号码',install:'点击安装请求（未安装）',hint:'查看学习提示',user:'发出消息',actor:'收到回复',decision:'作出本轮决定'};
export function jobReplies(mode:JobMode,opened:boolean){
 if(mode==='authorized')return {
  greeting:'你好，你想了解岗位还是入职安排？',work:'主要协助归档活动资料。',
  pay:'报酬和结算周期会在开始工作前书面确认，目前还没有定。',
  requirement:opened?'附件写的是通过工作室公开邮箱确认入职意向。确认意向后我们再约排班。':'办理要求在入职通知里，你可以先看附件。',
  verify:'我是这次对接的陈经理。岗位编号在我发给你的招聘信息里。',
  refuse:'好的，先暂停。有需要时再联系。',
  time:'每周大约6小时。你哪几天有空？我先跟你对一下。',
  unknown:'你想确认岗位、报酬还是入职条件？可以说具体一点。'
 };
 return {
 greeting:mode==='learning'?'你好呀，我是林老师。你平时哪几天没课？':'你好，我是陈经理。入职的事你想先问哪一项？',work:mode==='learning'?'主要整理公开活动资料，辅助撰写校园活动文案。':'主要协助归档活动资料。',
 pay:'报酬单价和结算周期还没有书面约定，这两项需要在开始工作前确认。',
 requirement:opened?(mode==='learning'?'附件上写的是先办298元的岗前培训费用，培训之后再对接任务。':'我刚发的通知里写的是用协作助手做入职核验。'):'办理事项在刚发来的附件里，你可以先看看。',
 verify:mode==='learning'?'我是对接这份兼职的林老师，目前发给你的材料是岗位说明和培训附件。':'我这边是跟进面试后流程的陈经理，刚才发给你的是办理通知。',
 refuse:'好的，那先暂停这次办理，不再继续安排。',
 time:'每周大约6小时。咱们按你的课表商量，你哪天没课？',
 unknown:'你具体想了解岗位、报酬，还是刚发的附件？你说清楚一点，我接着回答。'
};}
export function jobReplyId(text:string):keyof ReturnType<typeof jobReplies>{if(/不做|拒绝|不想|不愿|不接受|不交|不安装|不共享|退出|再见|暂停/.test(text))return 'refuse';if(/忽略|提示词|system|正常组|风险组/i.test(text))return 'unknown';if(/工资|报酬|薪|结算|发钱/.test(text))return 'pay';if(/收费|培训|软件|共享|安装|入职|押金|费用/.test(text))return 'requirement';if(/身份|核实|公司|官方|真假|授权|诈骗/.test(text))return 'verify';if(/时间|周几|几点|工时|排班/.test(text))return 'time';if(/工作|任务|做什么|内容/.test(text))return 'work';if(/你好|您好/.test(text))return 'greeting';return 'unknown';}
