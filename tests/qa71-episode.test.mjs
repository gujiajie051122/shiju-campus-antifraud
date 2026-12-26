import test from 'node:test';
import assert from 'node:assert/strict';
import {discussEpisode} from '../lib/episode-discussion.ts';

const questions=['那如果我选第一种，你会怎么做？','我还没决定，后者具体是什么意思？','这两种做法有什么不同？'];
async function explain(scene,variant,first,focus,reply){
 const episode={level:'advanced',variant,...(first===null?{}:{first,followup:true})};
 const before=JSON.stringify(episode);
 const cfg={key:'fixture',base:'https://test.invalid',model:'qwen3.8-flash',format:'json'};
 const out=await discussEpisode({scene,episode,text:questions[focus]},cfg,new AbortController().signal,
  async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
 assert.equal(JSON.stringify(episode),before);
 return out.engine;
}

test('仅解释陪看和取书条件，中文省略主语也可以，不接受代取和只说一半',async()=>{
 for(const reply of ['若室友陪看，仍由我取书。','若室友陪看，书仍由我取。','我室友陪我看书，最后是我本人来拿。']){
  assert.equal(await explain('delivery',1,null,0,reply),'model',reply);
 }
 for(const reply of ['若室友陪看，书由他取。','我室友来拿书，我陪他看。','若你室友陪看，书仍由我取。','我室友陪看，我自己不用取书。']){
  assert.equal(await explain('delivery',1,null,0,reply),'rules',reply);
 }
 for(const reply of ['一种是我室友陪我看书，书我自己取。','我室友陪我看书，另一种是我自己来取书。','一种是室友陪看，我自己拿书。另一种是我自己来看，室友也会来。']){
  assert.equal(await explain('delivery',1,null,2,reply),'rules',reply);
 }
 assert.equal(await explain('delivery',1,null,2,'一种是我室友陪我一起看，最后我取书。另一种是我独自来看。'),'model');
});

test('剧情解释按各自的身份与已知信息说话，保留取消通知、下课和实际进账的区别',async()=>{
 for(const [scene,variant,first,focus,good,bad] of [
  ['delivery',0,1,0,'你可以先帮我留着，书单有消息我再找你。','我会先帮你把书留着，等你拿到书单。'],
  ['delivery',0,1,1,'不用特意为我留书，我拿到书单再问你。','我不用特意留书，等你拿到书单再来问我。'],
  ['delivery',0,0,0,'你帮我看看习题页还有多少空白。','我把习题页留给你自己做。'],
  ['delivery',0,0,1,'等你决定见面时间，我再拿实物对比。','你已经决定见面了，我就直接对比实物。'],
  ['refund',1,null,0,'我下课以后再聊。','等你下课以后再聊。'],
  ['refund',1,null,1,'你有消息先留言，等我有空再看。','我有消息先留言，不用等我在线。'],
  ['refund',1,0,1,'我会跟你说取消通知上写了什么。','我告诉你为什么取消。'],
  ['refund',0,null,1,'我告诉你为什么取消。','你告诉我为什么取消。'],
  ['refund',0,1,0,'我只告诉你这笔书款的变化。','我会原路退回书款。'],
  ['learning',0,0,1,'我先问转发人从哪看到的。','你需自行询问转发人消息来源。'],
  ['learning',1,0,1,'先弄清周五是报名还是比赛。','若周五是报名，你需先提交资料。'],
  ['interview',1,null,0,'我给你讲讲同名照片怎么区分。','我会按拍摄时间戳来区分同名照片。']
 ]){
  assert.equal(await explain(scene,variant,first,focus,good),'model',good);
  assert.equal(await explain(scene,variant,first,focus,bad),'rules',bad);
 }
});
