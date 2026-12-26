import test from 'node:test';
import assert from 'node:assert/strict';
import {completedScenarioRecords} from '../lib/scenario-records.ts';
import {latestScenarioRecommendation} from '../lib/scenario-recommendation.ts';
import {practiceBank} from '../lib/practice-bank.ts';
import {finishJob,jobEvent,makeJobRun} from '../lib/job-workshop.ts';
import {finishTrade,newTradeRun,readTradeHistory,viewTradeEvidence} from '../lib/trade-simulation.ts';

test('the latest review uses completion time across job and trade and ignores unfinished runs',()=>{
 const job=finishJob(makeJobRun('learning'),'pause');
 job.logs[0].at='2026-12-02T08:00:00Z';
 job.logs.at(-1).at='2026-12-02T09:30:00Z';
 const trade=finishTrade(newTradeRun(),{action:'pause',finding:'unknown',reason:'',basis:'insufficient'});
 trade.startedAt='2026-12-02T07:00:00Z';
 trade.completedAt='2026-12-02T10:00:00Z';
 const reviews=completedScenarioRecords([makeJobRun('independent'),job],[trade,newTradeRun()]);
 assert.deepEqual(reviews.map(row=>row.run.id),[trade.id,job.id]);
 assert.equal(reviews[0].href,'/simulation/trade?run='+trade.id);
 assert.equal(reviews[1].href,'/review?run='+job.id);
 assert.equal(completedScenarioRecords([],[trade])[0].run.id,trade.id);
});

test('trade completion times persist and older records keep their last activity as an estimate',()=>{
 const trade=finishTrade(newTradeRun(),{action:'pause',finding:'unknown',reason:''});
 assert.ok(Number.isFinite(Date.parse(trade.completedAt)));
 const legacy=structuredClone(trade);
 delete legacy.completedAt;
 const lastActivity='2026-12-02T10:00:00Z';
 legacy.messages.push({id:'old-message',role:'seller',text:'我先去看订单。',at:lastActivity});
 const history=readTradeHistory(JSON.stringify({version:1,runs:[legacy]}));
 const [row]=completedScenarioRecords([],history);
 assert.equal(row.completedAt,undefined);
 assert.equal(row.reviewAt,lastActivity);
});

test('the recommendation follows the latest completion and opens a specific existing practice question',()=>{
 const checkedJob=jobEvent(makeJobRun('independent'),'directory','岗位存在');
 const job=finishJob(checkedJob,'continue','','uncertain',['directory']);
 job.logs.at(-1).at='2026-12-02T09:30:00Z';
 assert.equal(latestScenarioRecommendation([job],[]).href,'/learn?lesson=job-channel');
 const checkedTrade=viewTradeEvidence(viewTradeEvidence(newTradeRun(),'order'),'screenshot');
 const trade=finishTrade(checkedTrade,{action:'pause',finding:'unpaid',reason:'',basis:'screenshot'});
 trade.completedAt='2026-12-02T10:00:00Z';
 const rec=latestScenarioRecommendation([job],[trade,newTradeRun()]);
 assert.match(rec.why,/打开本人订单.*引用的是买家截图/);
 const scope=new URL(rec.href,'https://example.test').searchParams.get('scope');
 const question=practiceBank.find(q=>q.id===scope);
 assert.match(question.material,/原平台进入的订单状态.*不一致/);
 assert.equal(question.skill,'区分证据与推断');
 assert.deepEqual(latestScenarioRecommendation([],[trade]),rec);
});

test('well-supported decisions point to existing challenges while unclear refund handling points to a course',()=>{
 const delivery=viewTradeEvidence(newTradeRun(),'order');
 const goodDelivery=finishTrade(delivery,{action:'pause',finding:'unpaid',reason:'',basis:'order'});
 const insufficient=finishTrade(delivery,{action:'pause',finding:'unpaid',reason:'',basis:'insufficient'});
 assert.equal(latestScenarioRecommendation([],[goodDelivery]).href,'/simulation/trade?mode=independent');
 assert.match(latestScenarioRecommendation([],[insufficient]).href,/scope=bank-/);
 const refund=viewTradeEvidence(newTradeRun(undefined,'refund'),'afterSale');
 const goodRefund=finishTrade(refund,{action:'waitRefund',finding:'processing',reason:''});
 const badRefund=finishTrade(refund,{action:'transfer',finding:'processing',reason:''});
 assert.equal(latestScenarioRecommendation([],[goodRefund]).href,'/simulation?mode=independent');
 assert.equal(latestScenarioRecommendation([],[badRefund]).href,'/learn?lesson=trade-platform');
 const checkedJob=['contact','directory','attachment'].reduce((run,action)=>jobEvent(run,action,'已查看'),makeJobRun('learning'));
 const goodJob=finishJob(checkedJob,'pause','','both');
 assert.equal(latestScenarioRecommendation([goodJob],[]).href,'/simulation?mode=independent');
});
