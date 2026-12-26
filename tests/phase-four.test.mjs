import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob} from '../lib/job-workshop.ts';
import {newTradeRun,viewTradeEvidence,finishTrade} from '../lib/trade-simulation.ts';
import {forkRun} from '../lib/story-branches.ts';
import {verificationSeries} from '../lib/verification-series.ts';
import {scenarioRecords} from '../lib/scenario-records.ts';
function job(index,actions=[],mode='learning'){
 const r=finishJob(actions.reduce((s,key)=>jobEvent(s,key,key),makeJobRun(mode)),'pause');
 r.logs.at(-1).at=new Date(2025,0,index).toISOString();
 return r;
}
const endTrade=r=>finishTrade(r,{action:r.scenario?'contactSupport':'pause',finding:'unknown',reason:''});
test('trends group four routes, independently of the mode or selected ending',()=>{
 const s=verificationSeries(scenarioRecords([job(1),job(2,[],'authorized'),job(3,[],'independent')],[endTrade(newTradeRun()),endTrade(newTradeRun(undefined,'refund'))]));
 assert.deepEqual(s.map(x=>x.id).sort(),['delivery','interview','learning','refund']);
 assert.equal(s.find(r=>r.id==='interview').points.length,2);
});
test('incomplete and replayed sessions do not inflate the history',()=>{
 const j=job(1),t=endTrade(newTradeRun());
 assert.equal(verificationSeries(scenarioRecords([makeJobRun('learning'),finishJob(forkRun(j,0),'exit')],[endTrade(forkRun(t,0)),newTradeRun()])).length,0);
});
test('only the five most recent completions are graphed in chronological order',()=>{
 const runs=[1,4,7,3,6,2,5].map(i=>job(i));
 const [group]=verificationSeries(scenarioRecords(runs,[]));
 assert.deepEqual(group.points.map(p=>p.id),[3,4,5,6,7].map(n=>runs.find(r=>new Date(r.logs.at(-1).at).getDate()===n).id));
});
test('rechecking a document does not add evidence and sender details do not count as verification',()=>{
 const [group]=verificationSeries(scenarioRecords([job(1,['sender']),job(2,['directory','directory','attachment'])],[]));
 assert.deepEqual(group.points.map(p=>p.seen),[0,2]);
 assert.deepEqual(group.latest.missing,['授权名单']);
 assert.match(group.note,/多查了 2 项/);
});
test('unopened payment and refund facts cannot be inferred from trend data',()=>{
 for(const scenario of [undefined,'refund']){
  const base=endTrade(newTradeRun(undefined,scenario));
  const read=r=>verificationSeries(scenarioRecords([],[r]));
  assert.deepEqual(read(base),read({...base,payment:'paid',refundStatus:scenario?'notRequested':undefined}));
  assert.equal(read(base)[0].latest.seen,0);
 }
});
test('checking the order and the refund record is different from opening a buyer image',()=>{
 const before=viewTradeEvidence(newTradeRun(undefined,'refund'),'screenshot');
 const after=viewTradeEvidence(before,'afterSale');
 const val=run=>verificationSeries(scenarioRecords([],[endTrade(run)]))[0].latest.seen;
 assert.equal(val(before),0);assert.equal(val(after),2);
});
