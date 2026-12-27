import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lessons} from '../lib/learning.ts';
import {makeJobRun,finishJob} from '../lib/job-workshop.ts';
import {jobReviewInput,jobReflectionContext,jobReviewBasis} from '../lib/job-reflection.ts';
import {saveAnswer} from '../lib/review-journey.ts';
import {practiceRows} from '../lib/coaching-plan.ts';
import {sampleRecords} from '../lib/demo-records.ts';
import {scenarioRecords} from '../lib/scenario-records.ts';
import {courseSuggestion,decisionSaved,questionSuggestion,recordedReflectionStatus,reflectionAction,runSuggestion} from '../app/components/records-view.ts';

const samples=sampleRecords(String(Date.UTC(2026,0,15,8)));

test('演示记录筛选到交易或空列表时不再指向求职重试',()=>{
 const rows=scenarioRecords(samples.jobs,samples.trades).map(row=>({...row,href:'/review?sample='+row.run.id}));
 assert.equal(runSuggestion(rows).href,'/review?sample=demo-shiju-job-2');
 const trade=rows.filter(row=>row.scenario==='trade'&&row.mode==='independent');
 assert.equal(runSuggestion(trade).href,trade[0].href);
 assert.equal(runSuggestion([]),undefined);
});

test('未完成的求职和交易分别续接原会话，重试复盘链接保留轮次',()=>{
 const job=makeJobRun('learning');
 const trade={...samples.trades[0],id:'example-refund',decision:undefined,completedAt:undefined};
 assert.equal(runSuggestion(scenarioRecords([job],[])).href,'/simulation?run='+job.id);
 assert.equal(runSuggestion(scenarioRecords([],[trade])).href,'/simulation/trade?run=example-refund');
 const retry={...samples.jobs.find(r=>r.branch?.parent),id:'retry-a'};
 assert.equal(runSuggestion(scenarioRecords([retry],[])).href,'/review?run=retry-a');
});

test('课程全部完成后不重推第一课，材料待复习也能进入复习列表',()=>{
 const ids=lessons.map(l=>l.id);
 assert.equal(courseSuggestion(ids.slice(1)).href,'/learn?lesson='+ids[0]);
 assert.equal(courseSuggestion(ids).href,'/simulation');
 assert.equal(questionSuggestion(0,0).href,'/learn?tab=quiz');
 assert.equal(questionSuggestion(0,1).href,'/learn?tab=quiz&scope=wrong');
 assert.match(questionSuggestion(1,1).why,/客观错题.*材料题/);
});

test('同 ID 的旧草稿或不同决定不能当成本轮已保存',()=>{
 const draft=makeJobRun('learning');
 const done=finishJob(draft,'pause','核对群内招聘要求');
 assert.equal(decisionSaved(done,[]),false);
 assert.equal(decisionSaved(done,[draft]),false);
 assert.equal(decisionSaved(done,[finishJob(draft,'pause','核对群内招聘要求')]),false);
 assert.equal(decisionSaved(done,[structuredClone(done)]),true);
});

test('仅保存练习不提示 AI 重试，降级后可重试且不展示诊断信息',()=>{
 const input=jobReviewInput(finishJob(makeJobRun('learning'),'pause'));
 const context=jobReflectionContext(input);
 const topic=context.training[0];
 const [row]=practiceRows(topic.id,[],topic.focusId);
 const practice=saveAnswer(undefined,jobReviewBasis(input),context,topic.id,row.item.id,0);
 assert.equal(reflectionAction(practice),'生成AI复盘');
 assert.match(recordedReflectionStatus(practice),/AI 未生成/);
 const fallback={...practice,selection:{...practice.selection,warning:'diagnostic-example'}};
 assert.equal(reflectionAction(fallback),'重试AI复盘');
 assert.equal(recordedReflectionStatus(fallback),'本地摘要 · 已保存');
 const ai={...practice,selection:{...practice.selection,engine:'model'}};
 assert.equal(recordedReflectionStatus(ai),'AI整理 · 已保存');
});
