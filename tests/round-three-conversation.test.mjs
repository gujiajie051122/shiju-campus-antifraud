import test from 'node:test';
import assert from 'node:assert/strict';
import {discussEpisode} from '../lib/episode-discussion.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {makeJobRun} from '../lib/job-workshop.ts';

const signal=new AbortController().signal;
function fixture(reply){
 const codes=[];
 const cfg={key:'test',base:'https://test.invalid',model:'qwen3.8-flash',format:'json',observe:event=>{if(event.validationCode)codes.push(event.validationCode)}};
 const send=async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});
 return {codes,cfg,send};
}
const input={scene:'delivery',episode:{level:'advanced',variant:1},text:'那如果我选第一种，你会怎么做？'};
test('看书和取书分开核对，假设不授权室友代领',async()=>{
 for(const [reply,code] of [
  ['我室友陪你一起看，取书你自己来。','episode_pickup_role'],
  ['我室友陪我看书，最后他帮我拿书。','episode_pickup_role'],
  ['我室友陪我一起看书。','episode_pickup_terms'],
  ['我室友陪我一起看，取书不用我自己来。','episode_pickup_terms']
 ]){
  const {cfg,send,codes}=fixture(reply);
  const result=await discussEpisode(input,cfg,signal,send);
  assert.equal(result.engine,'rules',reply);
  assert.match(result.reply,/室友.*陪我.*看书.*取书.*我自己/);
  assert.deepEqual(codes,[code],reply);
 }
 assert.equal(input.episode.first,undefined);
});
test('买家只解释当前做法，保留本人取书及单独来看两种可能',async()=>{
 for(const [text,reply] of [
  [input.text,'如果这样，我室友就陪我来看书，最后还是我本人取书。'],
  ['后者呢？','我自己来看，室友不过来。'],
  ['两种做法有什么区别？','一种是我室友陪我一起看书，我自己来拿。另一种我自己来，室友不过来。']
 ]){
  const {cfg,send}=fixture(reply);
  const result=await discussEpisode({...input,text},cfg,signal,send);
  assert.equal(result.engine,'model',reply);
  assert.equal(result.reply,reply);
 }
});
test('拍照职责应说明照片文件名，不能附加免到岗承诺',async()=>{
 const q=jobChatInput(makeJobRun('authorized'),'我还要自己跑去活动现场拍照吗？');
 for(const [reply,accept] of [
  ['不用你拍照。你只需要核对已有公开照片的文件名。',true],
  ['你不用到活动现场拍照，只核对公开照片文件名。',true],
  ['不用你拍照，你也无需去活动现场，核对照片文件名就好。',false],
  ['不用拍照，不过要自己带相机。',false],
  ['不用拍照，在家核对照片文件名就好。',false]
 ]){
  const {cfg,send,codes}=fixture(reply);
  const result=await generateJobChat(q,cfg,signal,send);
  assert.equal(result.engine,accept?'model':'rules',reply);
  assert.deepEqual(codes,accept?[]:['job_photo_duty']);
 }
});
