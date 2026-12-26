import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDemoJobRuns,buildDemoTradeRuns,clearDemoRecords,sampleRecords,DEMO_KEY,loadDemoRecords} from '../lib/demo-records.ts';
import {importRecordsPayload,allRecordsPayload} from '../lib/record-transfer.ts';
import {verificationSeries} from '../lib/verification-series.ts';
import {isJobRun,makeJobRun,finishJob,JOB_RUN_KEY} from '../lib/job-workshop.ts';
import {JOB_HISTORY_KEY,readJobHistory} from '../lib/job-history.ts';
import {jobReflectionContext,jobReviewInput,matchesJobReviewBasis} from '../lib/job-reflection.ts';
import {validateContextSelection} from '../lib/reflection-context.ts';
import {newTradeRun,readTradeHistory,tradeHistoryKey,validTradeRun} from '../lib/trade-simulation.ts';
import {sameCase} from '../lib/story-branches.ts';
import {scenarioRecords} from '../lib/scenario-records.ts';
import {learningKey,readLearning,quizItems} from '../lib/learning.ts';
import {formatKnowledgeLabel,formatWorkshopMeta,serviceNotice,savedReviewNotice} from '../lib/provider-labels.ts';
import {SECURITY_HEADERS,withSecurityHeaders} from '../lib/security-headers.ts';
import {jobActionReply} from '../lib/job-grounding.ts';
import {jobMaterialReply,briefTitle} from '../lib/job-materials.ts';
import {jobSourceAnswer,validSourceReply} from '../lib/job-source.ts';
import {jobTurnPlan} from '../lib/job-conversation.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {practiceBank} from '../lib/practice-bank.ts';

function memoryStorage(){
 const map=new Map();
 return {
  getItem:k=>map.get(k)??null,
  setItem:(k,v)=>{map.set(k,v);},
  removeItem:k=>{map.delete(k);},
 };
}

test('demo records pass every run, reflection and branch validator',()=>{
 const jobs=buildDemoJobRuns();
 const trades=buildDemoTradeRuns();
 assert.equal(jobs.length,6);
 assert.equal(trades.length,2);
 for(const run of jobs){
  assert.equal(isJobRun(run),true,run.id);
  if(!run.reflection)continue;
  assert.equal(run.reflection.selection.engine,"rules");
  const input=jobReviewInput(run);
  assert.equal(matchesJobReviewBasis(input,run.reflection.basis),true,run.id);
  assert.ok(validateContextSelection(run.reflection.selection,jobReflectionContext(input)),run.id);
 }
 assert.equal(sameCase(jobs[1],jobs[0]),true);
 for(const run of trades)assert.equal(validTradeRun(run),true,run.id);
 assert.equal(scenarioRecords(jobs,trades).length,8);
 assert.equal(JSON.stringify([jobs,trades]).includes('"method":"native"'),false);
 assert.equal(jobs.filter(j=>j.reflection).length,2);
});

test('the default demo trend compares five guided cases with different evidence, excluding the retry',()=>{
 const store=memoryStorage();
 loadDemoRecords(store);
 const {jobs,trades,progress}=sampleRecords(store.getItem(DEMO_KEY));
 const [group]=verificationSeries(scenarioRecords(jobs,trades));
 assert.equal(group.id,'learning');
 assert.deepEqual(group.points.map(p=>p.seen),[1,2,1,2,3]);
 assert.equal(new Set(group.points.map(p=>p.at.slice(0,10))).size,5);
 const [beforeLast]=verificationSeries(scenarioRecords(jobs.slice(0,-1),[]));
 assert.match(beforeLast.suggestion,/3 次漏查岗位目录/);
 assert.equal(progress.completed.length,4);
 assert.equal(Object.keys(progress.practice).length,3);
 assert.deepEqual(readLearning(progress),progress);
 assert.deepEqual(sampleRecords(store.getItem(DEMO_KEY)),{jobs,trades,progress});
 assert.equal(sampleRecords('broken'),undefined);
});

test('sample mode never writes personal learning, history or the active run, even with concurrent activity',()=>{
 const storage=memoryStorage(),job=finishJob(makeJobRun('learning'),'pause','真实记录');
 storage.setItem(JOB_RUN_KEY,JSON.stringify(job));
 storage.setItem(JOB_HISTORY_KEY,JSON.stringify({version:1,runs:[job]}));
 storage.setItem(learningKey,JSON.stringify({completed:['jobs'],answers:{}}));
 loadDemoRecords(storage);
 assert.equal(storage.getItem(tradeHistoryKey),null);
 assert.deepEqual(JSON.parse(storage.getItem(learningKey)).completed,['jobs']);
 const trade=newTradeRun();
 storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:[trade]}));
 storage.setItem(learningKey,JSON.stringify({completed:['jobs','rewards'],answers:{}}));
 clearDemoRecords(storage);
 assert.equal(sampleRecords(storage.getItem(DEMO_KEY)),undefined);
 assert.deepEqual(readJobHistory(storage.getItem(JOB_HISTORY_KEY)),[job]);
 assert.deepEqual(readTradeHistory(storage.getItem(tradeHistoryKey)),[trade]);
 assert.deepEqual(JSON.parse(storage.getItem(JOB_RUN_KEY)),job);
 assert.deepEqual(JSON.parse(storage.getItem(learningKey)).completed,['jobs','rewards']);
});

test('full backup restores all categories, rejects simulated histories, and preserves local duplicate decisions',()=>{
 const storage=memoryStorage();
 const job=finishJob(makeJobRun('learning'),'pause','真实记录'),trade=newTradeRun();
 const q=practiceBank[0],quizId=quizItems[0].id;
 const progress={completed:['jobs'],answers:{[quizId]:1},practice:{[q.id]:{answer:[0],review:false,at:new Date().toISOString()}}};
 const payload=allRecordsPayload([job,...buildDemoJobRuns()],[trade,...buildDemoTradeRuns()],progress);
 assert.equal(payload.runs.length,1);
 assert.equal(payload.tradeRuns.length,1);
 assert.deepEqual(importRecordsPayload(storage,JSON.stringify(payload)),{jobCount:1,tradeCount:1,lessons:1,answers:1,practice:1,skipped:0});
 assert.deepEqual(JSON.parse(storage.getItem(learningKey)),progress);
 assert.deepEqual(readTradeHistory(storage.getItem(tradeHistoryKey)),[trade]);
 const update=structuredClone(payload);
 update.runs[0].rationale='不要覆盖';
 update.practice[q.id].answer=[1];update.courseAnswers[quizId]=0;
 assert.equal(importRecordsPayload(storage,JSON.stringify(update)).skipped,5);
 assert.deepEqual(JSON.parse(storage.getItem(learningKey)),progress);
 assert.equal(readJobHistory(storage.getItem(JOB_HISTORY_KEY))[0].rationale,job.rationale);
 assert.throws(()=>importRecordsPayload(storage,JSON.stringify(buildDemoTradeRuns())));
});

test('filtered course and question exports restore independently and never reset existing progress',()=>{
 const storage=memoryStorage(),q=practiceBank[0];
 storage.setItem(learningKey,JSON.stringify({completed:['jobs'],answers:{}}));
 const courses={version:1,scope:'courses',lessons:[{id:'jobs',completed:false},{id:'rewards',completed:true}]};
 assert.equal(importRecordsPayload(storage,JSON.stringify(courses)).lessons,1);
 const questions={version:1,scope:'questions',practice:{[q.id]:{question:q.question,answer:[0],review:false,at:new Date().toISOString()}}};
 assert.equal(importRecordsPayload(storage,JSON.stringify(questions)).practice,1);
 const restored=JSON.parse(storage.getItem(learningKey));
 assert.deepEqual(restored.completed,['jobs','rewards']);
 assert.deepEqual(restored.practice[q.id].answer,[0]);
 assert.equal(restored.practice[q.id].question,undefined);
});

test('bad imports and quota failures do not leave a partial restore',()=>{
 const storage=memoryStorage(),job=makeJobRun('learning');
 const old=JSON.stringify({version:1,runs:[]});
 storage.setItem(JOB_HISTORY_KEY,old);
 const payload=allRecordsPayload([job],[newTradeRun()],{completed:['jobs'],answers:{}});
 for(const data of ['not-json','{"foo":1}',JSON.stringify({...payload,practice:{bad:{}}}),
  JSON.stringify({...payload,runs:[{...job,logs:[]}]}),JSON.stringify({...payload,lessons:[{id:'missing',completed:true}]})]){
  assert.throws(()=>importRecordsPayload(storage,data));
  assert.equal(storage.getItem(JOB_HISTORY_KEY),old);
 }
 const limited={...storage,setItem:(key,value)=>{if(key===learningKey)throw Error('quota');storage.setItem(key,value);}};
 assert.throws(()=>importRecordsPayload(limited,JSON.stringify(payload)),/导入未完成/);
 assert.equal(storage.getItem(JOB_HISTORY_KEY),old);
 assert.equal(storage.getItem(tradeHistoryKey),null);
 storage.setItem(learningKey,'broken');
 assert.throws(()=>importRecordsPayload(storage,JSON.stringify(payload)));
 assert.equal(storage.getItem(learningKey),'broken');
 assert.equal(storage.getItem(JOB_HISTORY_KEY),old);
});

test('visitor labels describe the answer source without operational details',()=>{
 assert.equal(formatKnowledgeLabel('model'),'知识讲解 · AI 整理');
 assert.equal(formatKnowledgeLabel('retrieval'),'已收录知识要点');
 assert.equal(formatKnowledgeLabel('none'),'资料边界');
 assert.equal(formatWorkshopMeta({engine:'model',provider:'bailian-flash',attempts:['bailian-flash'],ms:1050}),'AI 回复');
 assert.equal(formatWorkshopMeta({engine:'model',provider:'bailian-plus',attempts:['bailian-flash','bailian-plus'],ms:1890}),'AI 回复');
 assert.equal(formatWorkshopMeta({engine:'rules',attempts:['bailian-plus'],ms:540}),'本地回复');
 assert.equal(formatWorkshopMeta(),'');
});
test('quota and stored warnings use visitor copy without echoing provider messages',()=>{
 const raw='百炼 Qwen3.7-Plus · 1.9s';
 const notice=serviceNotice({budgetCode:'provider_daily',warning:raw});
 assert.match(notice,/额度已用完.*零点恢复/);
 assert.equal(savedReviewNotice(notice),notice);
 assert.equal(serviceNotice({budgetCode:'constructor',warning:raw},'请重试'),'请重试');
 assert.equal(savedReviewNotice(raw),serviceNotice({warning:raw}));
 assert.doesNotMatch(savedReviewNotice(raw),/百炼|Qwen|1.9s/);
});

test('withSecurityHeaders adds hardening headers without overwriting existing ones',async()=>{
 const base=new Response('ok',{status:201,headers:{'Content-Type':'text/plain','X-Frame-Options':'DENY'}});
 const secured=withSecurityHeaders(base);
 assert.equal(secured.status,201);
 assert.equal(await secured.text(),'ok');
 assert.equal(secured.headers.get('X-Frame-Options'),'DENY');
 for(const [name,value] of SECURITY_HEADERS){
  if(name!=='X-Frame-Options')assert.equal(secured.headers.get(name),value,name);
 }
});

test('multi-turn dialogue regressions: repost source, priced work sample, trade echo and service-app source',async()=>{
 const repostInput={mode:'learning',opened:false,history:[],text:'不是你自己发的招聘图吗？怎么群里说是别人转的？'};
 assert.equal(jobActionReply(repostInput),undefined);
 assert.deepEqual(jobTurnPlan(repostInput),['messageSource']);
 assert.match(jobSourceAnswer(repostInput)??'',/不是我发的.*同学转的/);
 assert.equal(validSourceReply('图是我发的，但群里那条确实是别人转的。',repostInput),false);
 assert.equal(validSourceReply('群里那张图不是我发的，是同学转的，最早是谁发的我也没查到。',repostInput),true);
 const sampleReply=jobMaterialReply({mode:'learning',opened:true,history:[],text:'如果我不交这298元，能不能先看看工作样例？'});
 assert.ok(sampleReply&&sampleReply.includes(briefTitle));
 const tradeReply=await generateTradeChat(
  {
   screenshotViewed:true,pickupClosed:true,
   history:[{role:'seller',text:'我这边卖家订单还是待付款，今天先不交书，等我确认到账再约。'},{role:'buyer',text:'好的，那我等你确认到账后再联系你。'}],
   text:'你刚才明明说已经付款成功了，怎么现在又答应等我核实了？',
  },
  {base:'https://example.invalid',key:'test',model:'mock',format:'json',provider:'bailian'},
  new AbortController().signal,
  async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'我这边截图确实显示支付成功，但既然你说你那边还是待付款，我就先等你核实。'})}}]})
 );
 assert.equal(tradeReply.engine,'model');
 const serviceAppQuestions=practiceBank.filter(q=>q.id.startsWith('bank-service-app-'));
 assert.ok(serviceAppQuestions.length>0);
 assert.ok(serviceAppQuestions.every(q=>q.sourceId==='pressure-tactics'));
});
