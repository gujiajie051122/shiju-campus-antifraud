import {jobStories,type JobRun,type JobBasis} from './job-workshop.ts';
import {jobReflectionContext,jobReviewBasis,jobReviewInput} from './job-reflection.ts';
import {tradeOpening,refundOpening,type TradeRun} from './trade-simulation.ts';
import {readLearning,type LearningProgress} from './learning.ts';
import {practiceBank} from './practice-bank.ts';
import {recordPoint} from './story-branches.ts';

export const DEMO_PREFIX='demo-shiju-';
export type RecordStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;

// The only persisted value for a preview is a clock anchor in sessionStorage.
export const DEMO_KEY='shiju.sample-time.v2';
function sampleClock(anchor:number){
 return (minutesAgo:number)=>new Date(anchor-minutesAgo*60_000).toISOString();
}

export function buildDemoJobRuns(anchor=Date.now()):JobRun[]{
 const isoAgo=sampleClock(anchor);
 const first=4*24*60;
 const t1=isoAgo(first+95),t2=isoAgo(first+92),t3=isoAgo(first+89),t4=isoAgo(first+86),t5=isoAgo(first+82);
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
    engine:'rules',
    focusIds:initFocuses,
    factorId:initFactor,
   },
   practice:[],
  },
 };

 const r1=isoAgo(first+55),r2=isoAgo(first+52),r3=isoAgo(first+49),r4=isoAgo(first+46),r5=isoAgo(first+43);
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
    lookup:{method:'local',calls:[{name:'read_job_notice',fields:['fee']}]},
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
    engine:'rules',
    focusIds:retryFocuses,
    factorId:retryFactor,
   },
   practice:[],
  },
 };
 // One retry of the first case plus four separate decisions. Retries do not
 // contribute to the trend and each new case has a different evidence trail.
 const stages:{opened:JobBasis[];ask:string;reply:string;reason:string}[]=[
  {opened:['directory','attachment'],ask:'岗位编号在哪里看？',reply:'岗位说明上写的编号是 QH-061。',reason:'岗位目录里没有这个编号，培训说明却要求先交费，我会先暂停。'},
  {opened:['contact'],ask:'这份工作是你负责招聘吗？',reply:'群里这份兼职是我在对接。',reason:'授权名单里没有这名联系人，岗位和收费要求还没核对。'},
  {opened:['contact','attachment'],ask:'培训开始前要交多少钱？',reply:'附件里写的是 298 元。',reason:'联系人不在名单上，我先不交钱，再核实这份附件。'},
  {opened:['attachment','directory','contact'],ask:'附件和公开目录的收费说法一样吗？',reply:'我手里的附件写的是先缴 298 元，目录那边我还没核对。',reason:'目录里查不到岗位，公开说明不收费，联系人也没有授权。我会停止办理并报告。'},
 ];
 const extra=stages.map(({opened,ask,reply,reason},index):JobRun=>{
  const id=DEMO_PREFIX+'job-'+(index+3),start=(3-index)*24*60+7;
  const decision=index===3?'report':'pause';
  const story=jobStories.learning;
  return {id,version:1,mode:'learning',decision,rationale:reason,logs:[
   {id:id+'-open',at:isoAgo(start),action:'actor',text:story.opening},
   {id:id+'-ask',at:isoAgo(start-1),action:'user',text:ask},
   {id:id+'-answer',at:isoAgo(start-1),action:'actor',text:reply},
   ...opened.map((action,i)=>({id:id+'-'+action,at:isoAgo(start-2-i),action,text:story[action]})),
   {id:id+'-decision',at:isoAgo(start-5),action:'decision',text:decision}
  ]};
 });
 return [retryWithReflection,initial,...extra];
}

export function buildDemoTradeRuns(anchor=Date.now()):TradeRun[]{
 const isoAgo=sampleClock(anchor);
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
    lookup:{method:'local',calls:[{name:'read_buyer_receipt',fields:['order','amount']}]},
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

export function buildDemoLearning(anchor=Date.now()):LearningProgress{
 const isoAgo=sampleClock(anchor);
 const existing=readLearning({completed:['jobs','rewards','cost','identity']});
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
 return {...existing,practice};
}

export function isDemoId(id:string){
 return id.startsWith(DEMO_PREFIX);
}

export function loadDemoRecords(storage:RecordStorage,anchor=Date.now()){
 storage.setItem(DEMO_KEY,String(anchor));
}
export function clearDemoRecords(storage:RecordStorage){
 storage.removeItem(DEMO_KEY);
}
export function sampleRecords(raw:string|null){
 const anchor=Number(raw);
 if(!Number.isSafeInteger(anchor)||anchor<1||anchor>8_640_000_000_000_000)return;
 return {jobs:buildDemoJobRuns(anchor),trades:buildDemoTradeRuns(anchor),progress:buildDemoLearning(anchor)};
}
export function sampleSnapshot(){
 try{return sessionStorage.getItem(DEMO_KEY);}catch{return null;}
}
