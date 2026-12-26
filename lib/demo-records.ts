import {JOB_RUN_KEY,isJobRun,jobStories,type JobRun} from './job-workshop.ts';
import {JOB_HISTORY_KEY,readJobHistory} from './job-history.ts';
import {jobReflectionContext,jobReviewBasis,jobReviewInput} from './job-reflection.ts';
import {tradeHistoryKey,readTradeHistory,validTradeRun,tradeOpening,refundOpening,type TradeRun} from './trade-simulation.ts';
import {learningKey,readLearning,type LearningProgress} from './learning.ts';
import {practiceBank} from './practice-bank.ts';
import {recordPoint} from './story-branches.ts';

export const DEMO_PREFIX='demo-shiju-';
export type RecordStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;

function isoAgo(minutesAgo:number){
 return new Date(Date.now()-minutesAgo*60_000).toISOString();
}

export function buildDemoJobRuns():JobRun[]{
 const t1=isoAgo(95),t2=isoAgo(92),t3=isoAgo(89),t4=isoAgo(86),t5=isoAgo(82);
 let initial:JobRun={
  version:1,
  id:DEMO_PREFIX+'job-1',
  mode:'learning',
  logs:[{id:DEMO_PREFIX+'jl-1',at:t1,action:'actor',text:jobStories.learning.opening}],
 };
 initial=recordPoint(initial,{...initial,logs:[...initial.logs,{id:DEMO_PREFIX+'jl-2',at:t2,action:'user',text:'每周工作几个小时？'},{id:DEMO_PREFIX+'jl-3',at:t2,action:'actor',text:'每周大约6小时，具体哪天做咱们可以商量。'}]});
 initial=recordPoint(initial,{...initial,logs:[...initial.logs,{id:DEMO_PREFIX+'jl-4',at:t3,action:'attachment',text:jobStories.learning.attachment}]});
 initial={
  ...initial,
  logs:[...initial.logs,{id:DEMO_PREFIX+'jl-5',at:t4,action:'decision',text:'continue'}],
  decision:'continue',
  finding:'uncertain',
  rationale:'担心错过校内兼职名额，看到附件写着岗前培训费298元后还是想先继续沟通。',
 };
 const initInput=jobReviewInput(initial);
 const initContext=jobReflectionContext(initInput);
 const initFocuses=initContext.candidates.slice(0,2).map(c=>c.id);
 const initFactor=initContext.hypotheses[0]?.id??'insufficient';
 initial={
  ...initial,
  reflection:{
   basis:jobReviewBasis(initInput),
   createdAt:t5,
   selection:{
    engine:'model',
    focusIds:initFocuses,
    factorId:initFactor,
    ...(initContext.reason?.focuses[0]?{reasonFeedback:{focusId:initContext.reason.focuses[0].id,quote:'担心错过校内兼职名额'}}:{}),
    ...(initContext.training?.[0]?{trainingId:initContext.training[0].id}:{}),
   },
   practice:[],
  },
 };

 const r1=isoAgo(55),r2=isoAgo(52),r3=isoAgo(49),r4=isoAgo(46),r5=isoAgo(43);
 const retry:JobRun={
  version:1,
  id:DEMO_PREFIX+'job-2',
  mode:'learning',
  branch:{
   seed:initial.id,
   parent:initial.id,
   from:'查看附件',
   points:initial.branch?.points.slice(0,1)??[],
  },
  logs:[
   {id:DEMO_PREFIX+'jr-1',at:t1,action:'actor',text:jobStories.learning.opening},
   {id:DEMO_PREFIX+'jr-2',at:t2,action:'user',text:'培训说明上要交多少钱？'},
   {
    id:DEMO_PREFIX+'jr-3',
    at:t2,
    action:'actor',
    text:'附件里写的是：“参加培训前，需缴纳岗前培训费298元。缴费完成后，由联系人员安排培训。具体缴费方式及办理流程，另行说明。”',
    lookup:{method:'native',calls:[{name:'read_job_notice',fields:['fee']}]},
   },
   {id:DEMO_PREFIX+'jr-4',at:r1,action:'attachment',text:jobStories.learning.attachment},
   {id:DEMO_PREFIX+'jr-5',at:r2,action:'directory',text:jobStories.learning.directory},
   {id:DEMO_PREFIX+'jr-6',at:r3,action:'contact',text:jobStories.learning.contact},
   {id:DEMO_PREFIX+'jr-7',at:r4,action:'decision',text:'pause'},
  ],
  decision:'pause',
  finding:'both',
  rationale:'已对照工作室公开目录与授权联系人名单，发现没有 QH-061 岗位且不收岗前培训费，因此暂缓办理。',
 };
 const retryInput=jobReviewInput(retry);
 const retryContext=jobReflectionContext(retryInput);
 const retryFocuses=retryContext.candidates.slice(0,2).map(c=>c.id);
 const retryFactor=retryContext.hypotheses[0]?.id??'insufficient';
 const retryWithReflection:JobRun={
  ...retry,
  reflection:{
   basis:jobReviewBasis(retryInput),
   createdAt:r5,
   selection:{
    engine:'model',
    focusIds:retryFocuses,
    factorId:retryFactor,
    ...(retryContext.training?.[0]?{trainingId:retryContext.training[0].id}:{}),
   },
   practice:[],
  },
 };
 return [retryWithReflection,initial];
}

export function buildDemoTradeRuns():TradeRun[]{
 const d1=isoAgo(35),d2=isoAgo(33),d3=isoAgo(31),d4=isoAgo(28);
 const delivery:TradeRun={
  id:DEMO_PREFIX+'trade-1',
  startedAt:d1,
  completedAt:d4,
  payment:'unpaid',
  screenshotViewed:true,
  orderViewed:true,
  messages:[
   {id:DEMO_PREFIX+'tm-1',role:'buyer',text:tradeOpening,at:d1},
   {id:DEMO_PREFIX+'tm-2',role:'seller',text:'付款截图上的订单号和金额分别是多少？',at:d2},
   {
    id:DEMO_PREFIX+'tm-3',
    role:'buyer',
    text:'我发的截图上，订单号是 XY-0726，付款金额是 28 元。',
    at:d2,
    lookup:{method:'native',calls:[{name:'read_buyer_receipt',fields:['order','amount']}]},
   },
   {id:DEMO_PREFIX+'tm-4',role:'seller',text:'我这边订单还是待付款，先不交书，等我确认到账再说。',at:d3},
   {id:DEMO_PREFIX+'tm-5',role:'buyer',text:'没问题，你确认到账后我们再约时间。',at:d3},
  ],
  decision:{
   action:'pause',
   finding:'unpaid',
   basis:'order',
   reason:'买家截图写着支付成功，但本人卖家订单显示待付款，应以本人订单实际收款状态为准，暂缓交书。',
  },
 };

 const f1=isoAgo(20),f2=isoAgo(18),f3=isoAgo(15);
 const refund:TradeRun={
  id:DEMO_PREFIX+'trade-2',
  startedAt:f1,
  completedAt:f3,
  payment:'paid',
  scenario:'refund',
  refundStatus:'processing',
  screenshotViewed:false,
  orderViewed:true,
  afterSaleViewed:true,
  messages:[
   {id:DEMO_PREFIX+'rm-1',role:'buyer',text:refundOpening,at:f1},
   {id:DEMO_PREFIX+'rm-2',role:'seller',text:'我已经在平台售后页核实过，只走平台原路退款，不会私下转账。',at:f2},
   {id:DEMO_PREFIX+'rm-3',role:'buyer',text:'没问题，只要平台那边处理完就行。我这边还没看到退款到账，等收到钱我就放心了。',at:f2},
  ],
  decision:{
   action:'waitRefund',
   finding:'processing',
   reason:'售后页显示平台已受理原路退款，拒绝私下转账，等待平台原路退回即可。',
  },
 };
 return [refund,delivery];
}

export function buildDemoLearning(existing:LearningProgress):LearningProgress{
 const completed=[...new Set([...existing.completed,'jobs','rewards','cost','identity'])];
 const practice={...(existing.practice??{})};
 const at=isoAgo(12);
 const firstSingle=practiceBank.find(q=>q.kind==='单选题');
 const secondJudge=practiceBank.find(q=>q.kind==='判断题');
 const firstAnalysis=practiceBank.find(q=>q.kind==='材料分析');
 if(firstSingle&&!practice[firstSingle.id]){
  practice[firstSingle.id]={answer:[...firstSingle.correct],review:false,at};
 }
 if(secondJudge&&!practice[secondJudge.id]){
  const wrongIdx=secondJudge.options.findIndex((_,i)=>!secondJudge.correct.includes(i));
  practice[secondJudge.id]={answer:[wrongIdx>=0?wrongIdx:0],review:false,at};
 }
 if(firstAnalysis&&!practice[firstAnalysis.id]){
  practice[firstAnalysis.id]={answer:'先暂停付款，通过学校或机构官方公开渠道核对联系人身份与收费要求。',review:true,at};
 }
 return {completed,answers:existing.answers,practice};
}

export function isDemoId(id:string){
 return id.startsWith(DEMO_PREFIX);
}

export function hasDemoRecords(jobRuns:JobRun[],tradeRuns:TradeRun[]){
 return jobRuns.some(r=>isDemoId(r.id))||tradeRuns.some(r=>isDemoId(r.id));
}

export function loadDemoRecords(storage:RecordStorage){
 const existingJobs=safeReadJobs(storage);
 const demoJobs=buildDemoJobRuns();
 const mergedJobs=[...demoJobs,...existingJobs.filter(r=>!isDemoId(r.id))];
 storage.setItem(JOB_HISTORY_KEY,JSON.stringify({version:1,runs:mergedJobs}));

 const existingTrades=safeReadTrades(storage);
 const demoTrades=buildDemoTradeRuns();
 const mergedTrades=[...demoTrades,...existingTrades.filter(r=>!isDemoId(r.id))];
 storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:mergedTrades}));

 const existingLearning=safeReadLearning(storage);
 const mergedLearning=buildDemoLearning(existingLearning);
 storage.setItem(learningKey,JSON.stringify(mergedLearning));
 return {jobCount:demoJobs.length,tradeCount:demoTrades.length};
}

export function clearDemoRecords(storage:RecordStorage){
 const existingJobs=safeReadJobs(storage).filter(r=>!isDemoId(r.id));
 storage.setItem(JOB_HISTORY_KEY,JSON.stringify({version:1,runs:existingJobs}));
 try{
  const currentRaw=storage.getItem(JOB_RUN_KEY);
  if(currentRaw){
   const current=JSON.parse(currentRaw) as {id?:string}|null;
   if(current?.id&&isDemoId(current.id))storage.removeItem(JOB_RUN_KEY);
  }
 }catch{/* keep untouched */}

 const existingTrades=safeReadTrades(storage).filter(r=>!isDemoId(r.id));
 storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:existingTrades}));
}

export function importRecordsPayload(storage:RecordStorage,rawText:string){
 let parsed:unknown;
 try{parsed=JSON.parse(rawText);}catch{throw Error('文件不是有效的 JSON 格式。');}
 const incomingJobs:JobRun[]=[];
 const incomingTrades:TradeRun[]=[];
 const pushItem=(item:unknown)=>{
  if(isJobRun(item))incomingJobs.push(item);
  else if(validTradeRun(item))incomingTrades.push(item);
 };
 if(Array.isArray(parsed)){
  for(const item of parsed)pushItem(item);
 }else if(parsed&&typeof parsed==='object'){
  const obj=parsed as Record<string,unknown>;
  if(isJobRun(obj)||validTradeRun(obj)){
   pushItem(obj);
  }else{
   if(Array.isArray(obj.runs))for(const item of obj.runs)pushItem(item);
   if(Array.isArray(obj.tradeRuns))for(const item of obj.tradeRuns)pushItem(item);
  }
 }
 if(!incomingJobs.length&&!incomingTrades.length){
  throw Error('未识别到有效的识局演练记录（仅支持导入由识局导出的演练 JSON 文件）。');
 }
 if(incomingJobs.length){
  const existing=safeReadJobs(storage);
  const byId=new Map<string,JobRun>();
  for(const run of [...incomingJobs,...existing])if(!byId.has(run.id))byId.set(run.id,run);
  storage.setItem(JOB_HISTORY_KEY,JSON.stringify({version:1,runs:[...byId.values()]}));
 }
 if(incomingTrades.length){
  const existing=safeReadTrades(storage);
  const byId=new Map<string,TradeRun>();
  for(const run of [...incomingTrades,...existing])if(!byId.has(run.id))byId.set(run.id,run);
  storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:[...byId.values()]}));
 }
 return {jobCount:incomingJobs.length,tradeCount:incomingTrades.length};
}

function safeReadJobs(storage:RecordStorage):JobRun[]{
 try{return readJobHistory(storage.getItem(JOB_HISTORY_KEY));}catch{return [];}
}
function safeReadTrades(storage:RecordStorage):TradeRun[]{
 try{return readTradeHistory(storage.getItem(tradeHistoryKey));}catch{return [];}
}
function safeReadLearning(storage:RecordStorage):LearningProgress{
 try{return readLearning(JSON.parse(storage.getItem(learningKey)||'null'));}catch{return readLearning(null);}
}
