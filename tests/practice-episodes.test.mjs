import assert from 'node:assert/strict';
import test from 'node:test';
import {openEpisode,respondToEpisode,scenarioExchange,pathFor,validEpisode,canExchange} from '../lib/practice-episodes.ts';
import {jobEvent,makeJobRun,isJobRun,finishJob} from '../lib/job-workshop.ts';
import {jobChatInput,jobTurnReply} from '../lib/job-conversation.ts';
import {newTradeRun,finishTrade,readTradeHistory} from '../lib/trade-simulation.ts';
import {jobReviewInput,jobReflectionContext,parseJobReviewInput} from '../lib/job-reflection.ts';
import {tradeReviewInput,tradeReflectionContext,parseTradeReviewInput} from '../lib/trade-reflection.ts';
import {conversationMemory,reactionGuide} from '../lib/conversation-memory.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {validateContextSelection} from '../lib/reflection-context.ts';

const runs=[makeJobRun('learning'),makeJobRun('authorized'),newTradeRun(),newTradeRun(undefined,'refund')];
const turn=r=>scenarioExchange(pathFor(r),r.episode);
const last=r=>(r.logs??r.messages).at(-1).text;
const restore=r=>{
 const copy=JSON.parse(JSON.stringify(r));
 if('logs' in r)assert.ok(isJobRun(copy));
 else assert.deepEqual(readTradeHistory(JSON.stringify({version:1,runs:[copy]}))[0],copy);
 return copy;
};
function review(r){
 const job='logs' in r;
 const done=restore(job?finishJob(r,'pause'):finishTrade(r,{finding:'unknown',action:r.scenario?'contactSupport':'pause',reason:''}));
 assert.equal(openEpisode(done,'standard'),done);
 assert.equal(respondToEpisode(done,'改选第一项'),undefined);
 const input=job?jobReviewInput(done):tradeReviewInput(done);
 assert.deepEqual((job?parseJobReviewInput:parseTradeReviewInput)(input),input);
 const context=(job?jobReflectionContext:tradeReflectionContext)(input);
 return {input,context,summary:context.evidence.find(e=>e.id==='episode-turns')?.text};
}
for(const original of runs)for(const id of ['test-a','test-b']){
 const initial={...original,id};
 test(pathFor(initial)+' · '+id+' preserves both standard endings and all four advanced paths',()=>{
  const prompts=new Set(),outcomes=new Set();
  for(const first of [0,1]){
   const standard=openEpisode(initial,'standard');
   const picked=turn(standard).options[first];
   const brief=respondToEpisode(standard,picked.say);
   assert.equal(last(brief),picked.reply);
   assert.equal(openEpisode(brief,'advanced'),brief);
   assert.ok(review(brief).summary.includes(picked.say));
   const advanced=openEpisode(initial,'advanced');
   assert.equal(review(advanced).summary,undefined);
   const next=restore(openEpisode(restore(respondToEpisode(advanced,picked.say)),'advanced'));
   prompts.add(last(next));
   for(const second of [0,1]){
    const choice=turn(next).options[second];
    const end=restore(respondToEpisode(next,choice.say));
    outcomes.add(last(end));
    assert.equal(end.episode.first,first);assert.equal(end.episode.second,second);
    assert.equal(last(end),choice.reply);
    for(const k of ['storySteps','orderViewed','payment','refundStatus','afterSaleViewed','schedulePlan','meetingPlan'])assert.deepEqual(end[k],initial[k]);
    const {context,summary}=review(end);
    for(const item of [picked,choice])assert.ok(summary.includes(item.say)&&summary.includes(item.reply));
    assert.ok(validateContextSelection({focusIds:['episode-choice'],factorId:'insufficient'},context));
    assert.deepEqual(context.hypotheses,[]);
   }
  }
  assert.equal(prompts.size,2);assert.equal(outcomes.size,4);
 });
}
test('revisions change the pending question and are visible after refresh without sending the transcript',()=>{
 let r=openEpisode(runs[1],'advanced');
 const options=turn(r).options;
 r=respondToEpisode(r,'我选第一项');
 const old=last(openEpisode(r,'advanced'));
 r=respondToEpisode(r,'改选第二项');
 for(let i=0;i<36;i++)r=jobEvent(r,i%2?'actor':'user','仅留本机'+i);
 r=restore(openEpisode(r,'advanced'));
 assert.notEqual(last(r),old);
 const chosen=turn(r).options[1];
 r=respondToEpisode(respondToEpisode(r,'选一'),'改选第二项');
 assert.ok(last(respondToEpisode(r,'还记得我选了什么吗？')).includes(chosen.say));
 assert.ok(last(respondToEpisode(r,'还记得我最初选了什么吗？')).includes(options[0].say));
 const {input,context,summary}=review(r);
 assert.ok(summary.includes(options[0].say)&&summary.includes(options[1].say)&&summary.includes('改为'));
 assert.doesNotMatch(JSON.stringify({input,context}),/仅留本机|我选第一项|改选第二项/);
});
test('hypotheticals, quoted answers, sarcasm and hesitation never decide a branch',()=>{
 for(const source of runs){
  const r=openEpisode(source,'advanced'),s=turn(r).options[0].say;
  for(const text of ['如果'+s,'我没说'+s,'“'+s+'”','有人说“'+s+'”','你说'+s+'吗','呵呵，'+s,'不是不想'+s,'能不能'+s,'算了','我选第一个吗？'])assert.equal(respondToEpisode(r,text),undefined,text);
  const wait=respondToEpisode(r,'别催了');
  assert.deepEqual(wait.episode,r.episode);
  assert.notEqual(last(wait),last(respondToEpisode(wait,'别催了')));
  assert.equal(respondToEpisode(wait,'选第一条').episode.first,0);
 }
});
test('strict shape and capacity checks protect old histories and final decisions',()=>{
 for(const invalid of [{second:0},{followup:true},{first:0,previousFirst:0},{previousSecond:1},{first:0,followup:true,second:3},{notes:'private'}]){
  const episode={level:'advanced',variant:0,...invalid};
  assert.equal(validEpisode(episode),false);
  assert.equal(parseJobReviewInput({...review(runs[0]).input,episode}),null);
  assert.equal(parseTradeReviewInput({...review(runs[2]).input,episode}),null);
 }
 const full={...runs[2],messages:Array(98).fill(runs[2].messages[0])};
 assert.equal(openEpisode(full,'standard'),full);
 assert.equal(canExchange(jobEvent(runs[0],'actor','好，那就聊到这里，我不再继续联系你。')),false);
});
test('memory retains an early related topic alongside the revised plan and recent turns',()=>{
 const turns=['室友只能陪同看书',...Array(27).fill('见面时间改到下午'), '先暂停见面',...Array(14).fill('聊聊别的')];
 const selected=conversationMemory(turns,'室友和见面时间呢？',t=>t);
 assert.ok(selected.includes(turns[0])&&selected.includes('先暂停见面')&&selected.length<=24);
 assert.notEqual(reactionGuide('delivery','等我',[]),reactionGuide('delivery','怎么证明',[]));
 assert.match(reactionGuide('refund','不是不想退',[]),/澄清/);
});
test('small-model duplicate selection is reduced to one verified option and invalid IDs still fail',async()=>{
 const {input,context}=review(respondToEpisode(openEpisode(runs[1],'standard'),'选一'));
 for(const id of ['episode-choice','invented']){
  const selection=await analyzeReflectionContext(input,context,{model:'test',base:'https://example.invalid',format:'schema',key:'test'},undefined,async(_url,init)=>{
   const props=JSON.parse(init.body).response_format.json_schema.schema.properties;
   assert.ok(props.focusIds.items.enum.includes('episode-choice'));
   assert.deepEqual(props.factorId.enum,['insufficient']);
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({focusIds:[id,id],factorId:'insufficient'})}}]});
  });
  assert.equal(selection.engine,id==='invented'?'rules':'model');
 }
});
test('specific questions about position or cancelled book receive grounded answers offline',async()=>{
 assert.match(jobTurnReply(jobChatInput(runs[0],'一周大概要做几个小时？')),/6|六/);
 assert.match(jobTurnReply(jobChatInput(runs[1],'你说的这份工作具体是什么岗位？')),/活动资料助理/);
 const out=await generateTradeChat({text:'你取消的是哪本教材？',scenario:'refund',screenshotViewed:false,history:[]},null);
 assert.match(out.reply,/大学英语/);
});

test('a buyer cannot claim receipt of the cancelled order or invent a textbook edition',async()=>{
 for(const [scenario,text,reply] of [['refund','那笔钱怎么样了？','我这边已经收到了退款。'],[undefined,'你说的是哪本教材？','高等数学，第十二版。']]){
  const result=await generateTradeChat({scenario,text,screenshotViewed:false,history:[]},{base:'https://example.invalid',model:'test',format:'schema',key:'test'},undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
  assert.equal(result.engine,'rules');
  assert.notEqual(result.reply,reply);
 }
});
