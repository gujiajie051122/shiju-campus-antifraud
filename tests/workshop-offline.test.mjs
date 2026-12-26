import assert from 'node:assert/strict';
import test from 'node:test';
import {answerLocally,explainLocally} from '../lib/workshop-offline.ts';
import {makeJobRun} from '../lib/job-workshop.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {newTradeRun} from '../lib/trade-simulation.ts';
import {tradeRequest} from '../lib/workshop-recovery.ts';
import {episodeDiscussion,respondToFreeChat} from '../lib/practice-episodes.ts';
import {validTrace} from '../lib/workshop-catalog.ts';

const trade=(text,run=newTradeRun())=>tradeRequest(run,{role:'seller',id:'sample',text,at:new Date().toISOString()}).request;
test('offline user action keeps the ambiguity and does not record an episode choice',()=>{
 const run=respondToFreeChat(newTradeRun(),'说说你室友一起看书的事');
 const before=JSON.stringify(run);
 const turn=episodeDiscussion(run,'那如果我选第一种，你会怎么做？');
 const reply=explainLocally(turn);
 assert.equal(reply.meta.engine,'rules');
 assert.match(reply.text,/室友陪我.*我本人能取书/);
 assert.equal(JSON.stringify(run),before);
 assert.equal(run.episode.first,undefined);
});
test('offline labels the result as local and does not claim image recognition',()=>{
 const input=trade('这张图里能看到付款记录吗？');
 assert.throws(()=>answerLocally({...input,image:'data:image/png;base64,AAAB'}),/Offline image/);
 const response=answerLocally(trade('上课不方便接电话，你平时怎么联系我？'));
 assert.match(response.text,/发消息/);
 assert.deepEqual(response.meta,{engine:'rules'});
 assert.equal(response.attachment,undefined);
});
test('offline response preserves buyer perspective and does not approve delivery',()=>{
 const answer=answerLocally(trade('你明明说付了款，怎么现在又答应等我核实了？'));
 assert.match(answer.text,/我.*付款提示/);
 assert.match(answer.text,/看不到|没法知道/);
 assert.doesNotMatch(answer.text,/先拿书|你已经收到/);
 const refund=answerLocally(trade('你收到退款了吗？',newTradeRun(undefined,'refund')));
 assert.match(refund.text,/没收到|没看到|未到账/);
 assert.equal(refund.attachment,undefined);
});
test('offline job and material answers are sourced from the current run',()=>{
 const run=makeJobRun('learning');
 const duties=answerLocally(jobChatInput(makeJobRun('authorized'),'我还要自己跑去活动现场拍照吗？'));
 assert.match(duties.text,/公开照片文件名/);
 const requested=answerLocally(jobChatInput(run,'岗位说明上写的每周工时是多少？'));
 assert.match(requested.text,/六|6/);
 assert.equal(requested.lookup?.method,'local');
 assert.ok(validTrace(requested.lookup,'job'));
});
