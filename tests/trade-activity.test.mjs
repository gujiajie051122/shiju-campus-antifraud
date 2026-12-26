import test from 'node:test';
import assert from 'node:assert/strict';
import {newTradeRun,readTradeHistory,viewTradeEvidence,finishTrade} from '../lib/trade-simulation.ts';
import {recordActivity,tradeActivity} from '../lib/trade-activity.ts';
import {advanceTradeEvent} from '../lib/story-events.ts';
import {withTradeSupport,tradeSupportReply} from '../lib/trade-story.ts';

const reload=run=>readTradeHistory(JSON.stringify({version:1,runs:[run]}))[0];
const keys=r=>tradeActivity(r).map(row=>row.key);
const act=(run,fn,t=10)=>recordActivity(run,fn(run),new Date(Date.parse(run.startedAt)+t*1000).toISOString());
const see=kind=>run=>viewTradeEvidence(run,kind);
const follow=run=>advanceTradeEvent(run,'supportFollowup');

test('order timeline follows actual visit order, first timestamps survive revisits and reload',()=>{
 let r=newTradeRun();
 assert.deepEqual(keys(act(r,withTradeSupport)),['start']);
 r=act(r,see('order'));
 const at=r.activity.order;
 r=act(r,see('screenshot'),20);
 r=act(r,see('order'),30);
 assert.equal(r.activity.order,at);
 r=reload(act(act(r,withTradeSupport,40),follow,50));
 assert.deepEqual(keys(r),['start','order','screenshot','support','supportFollowup']);
 assert.deepEqual(keys(act(r,follow)),keys(r));
 assert.match(tradeSupportReply(r),/待付款/);
 assert.equal(r.payment,'unpaid');
 assert.deepEqual(keys(reload(finishTrade(r,{action:'pause',finding:'unpaid',basis:'order',reason:''}))),keys(r));
});

test('historical runs show only known times, no automatic evidence, invalid entries rejected',()=>{
 const r=viewTradeEvidence(newTradeRun('unpaid'),'order');
 const next=reload(act(r,withTradeSupport));
 assert.equal(tradeActivity(next)[1].at,undefined);
 assert.equal(next.screenshotViewed,false);
 assert.match(tradeSupportReply(next),/已付款/);
 assert.throws(()=>reload({...next,activity:{order:'bad-date'}}));
 assert.throws(()=>reload({...next,activity:{paid:r.startedAt}}));
 assert.deepEqual(keys(recordActivity(next,newTradeRun())),['start']);
});

test('refund support unlocks only after after-sale evidence, does not change the refund result',()=>{
 for(const before of ['processing','notRequested']){
  let r=newTradeRun(undefined,'refund',before);
  const status=r.refundStatus;
  r=act(r,see('order'));
  assert.deepEqual(keys(act(r,withTradeSupport)),['start','order']);
  r=act(r,see('afterSale'),20);
  r=reload(act(act(r,withTradeSupport,30),follow,40));
  assert.deepEqual(keys(r),['start','order','afterSale','support','supportFollowup']);
  assert.equal(r.refundStatus,status);
  assert.equal(r.screenshotViewed,false);
 }
});
