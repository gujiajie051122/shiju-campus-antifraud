import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDemoJobRuns,buildDemoTradeRuns,clearDemoRecords,hasDemoRecords,importRecordsPayload,loadDemoRecords} from '../lib/demo-records.ts';
import {isJobRun,makeJobRun,finishJob,JOB_RUN_KEY} from '../lib/job-workshop.ts';
import {JOB_HISTORY_KEY,readJobHistory} from '../lib/job-history.ts';
import {jobReflectionContext,jobReviewInput,matchesJobReviewBasis} from '../lib/job-reflection.ts';
import {validateContextSelection} from '../lib/reflection-context.ts';
import {readTradeHistory,tradeHistoryKey,validTradeRun} from '../lib/trade-simulation.ts';
import {sameCase} from '../lib/story-branches.ts';
import {scenarioRecords} from '../lib/scenario-records.ts';
import {learningKey,readLearning} from '../lib/learning.ts';
import {formatKnowledgeLabel,formatWorkshopMeta} from '../lib/provider-labels.ts';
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
 assert.equal(jobs.length,2);
 assert.equal(trades.length,2);
 for(const run of jobs){
  assert.equal(isJobRun(run),true,run.id);
  assert.ok(run.reflection,run.id);
  const input=jobReviewInput(run);
  assert.equal(matchesJobReviewBasis(input,run.reflection.basis),true,run.id);
  assert.ok(validateContextSelection(run.reflection.selection,jobReflectionContext(input)),run.id);
 }
 assert.equal(sameCase(jobs[1],jobs[0]),true);
 for(const run of trades)assert.equal(validTradeRun(run),true,run.id);
 assert.equal(scenarioRecords(jobs,trades).length,4);
});

test('loadDemoRecords and clearDemoRecords preserve real user runs',()=>{
 const storage=memoryStorage();
 const userRun=finishJob(makeJobRun('learning'),'pause','用户真实记录');
 storage.setItem(JOB_HISTORY_KEY,JSON.stringify({version:1,runs:[userRun]}));
 storage.setItem(JOB_RUN_KEY,JSON.stringify(userRun));

 loadDemoRecords(storage);
 const loadedJobs=readJobHistory(storage.getItem(JOB_HISTORY_KEY));
 const loadedTrades=readTradeHistory(storage.getItem(tradeHistoryKey));
 const loadedLearning=readLearning(JSON.parse(storage.getItem(learningKey)||'null'));
 assert.equal(hasDemoRecords(loadedJobs,loadedTrades),true);
 assert.equal(loadedJobs.length,3);
 assert.equal(loadedTrades.length,2);
 assert.ok(loadedLearning.completed.length>=4);

 clearDemoRecords(storage);
 const afterJobs=readJobHistory(storage.getItem(JOB_HISTORY_KEY));
 const afterTrades=readTradeHistory(storage.getItem(tradeHistoryKey));
 assert.equal(hasDemoRecords(afterJobs,afterTrades),false);
 assert.deepEqual(afterJobs.map(r=>r.id),[userRun.id]);
 assert.equal(afterTrades.length,0);
 assert.ok(storage.getItem(JOB_RUN_KEY));
});

test('importRecordsPayload merges exported job and trade runs and rejects invalid JSON',()=>{
 const storage=memoryStorage();
 const [jobA]=buildDemoJobRuns();
 const [tradeA]=buildDemoTradeRuns();
 const count=importRecordsPayload(storage,JSON.stringify({version:1,runs:[jobA],tradeRuns:[tradeA]}));
 assert.deepEqual(count,{jobCount:1,tradeCount:1});
 assert.equal(readJobHistory(storage.getItem(JOB_HISTORY_KEY)).length,1);
 assert.equal(readTradeHistory(storage.getItem(tradeHistoryKey)).length,1);
 assert.throws(()=>importRecordsPayload(storage,'not-json'),/JSON/);
 assert.throws(()=>importRecordsPayload(storage,'{"foo":1}'),/未识别/);
});

test('formatKnowledgeLabel and formatWorkshopMeta reflect provider and failover state',()=>{
 assert.equal(formatKnowledgeLabel('model','bailian-flash',['bailian-flash']),'知识讲解 · 百炼 Qwen3.8-Flash');
 assert.equal(formatKnowledgeLabel('model','bailian-plus',['bailian-flash','bailian-plus']),'知识讲解 · 百炼 Qwen3.7-Plus（已自动切换）');
 assert.equal(formatKnowledgeLabel('retrieval'),'已收录知识要点 · 本地检索');
 assert.equal(formatKnowledgeLabel('none'),'资料边界');
 assert.equal(formatWorkshopMeta({engine:'model',provider:'bailian-flash',attempts:['bailian-flash'],ms:1050}),'百炼 Qwen3.8-Flash · 1.1s');
 assert.equal(formatWorkshopMeta({engine:'model',provider:'bailian-plus',attempts:['bailian-flash','bailian-plus'],ms:1890}),'百炼 Qwen3.7-Plus（已自动切换） · 1.9s');
 assert.equal(formatWorkshopMeta({engine:'rules'}),'本地规则引擎');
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
