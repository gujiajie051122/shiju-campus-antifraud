import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationMemory,memoryExcerpt} from '../lib/conversation-memory.ts';
import {focusQuestion} from '../lib/dialogue-clauses.ts';
import {jobChatInput,jobTurnPlan} from '../lib/job-conversation.ts';
import {jobEvent,makeJobRun,finishJob,isJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {jobOutcome} from '../lib/job-outcome.ts';
import {generateJobChat,parseJobChat} from '../lib/job-dialogue.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {newTradeRun,declinesDirectRefund,declinesEarlyPickup,readTradeHistory} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
import {respondToEpisode} from '../lib/practice-episodes.ts';
import {picked,splitPromiseQuestion} from '../lib/dialogue-promises.ts';
import {threads} from '../lib/dialogue-continuation.ts';

const job=()=>makeJobRun('learning'),book=()=>newTradeRun('unpaid'),interview=()=>makeJobRun('authorized'),refund=()=>newTradeRun(undefined,'refund');
const last=r=>(r.logs??r.messages).at(-1).text;
const say=(r,s)=>{const n=respondToEpisode(r,s);assert.ok(n,s);return n};
const play=(r,...ss)=>ss.reduce(say,r);
function chatter(r,count){
 for(let i=0;i<count;i++)r=say(r,i%2?'你怎么这么急？':'我有点担心');
 const copy=JSON.parse(JSON.stringify(r));
 if(r.logs)assert.ok(isJobRun(copy));
 else assert.deepEqual(readTradeHistory(JSON.stringify({runs:[copy],version:1}))[0],copy);
 return copy;
}
test('reported suggestions and a hypothetical do not cancel a confirmed handover',async()=>{
 const r={...book(),storySteps:['meetingProposed','meetingAgreed','handoverReady']};
 for(const text of ['我室友说，取消见面，我没同意','朋友建议我取消见面','只是举例，取消见面','如果临时有事，取消见面怎么办？','取消见面？','我没有说取消见面','室友说：“取消见面”']){
  const s=tradeStoryReply(r,text);
  assert.deepEqual(s?.steps??r.storySteps,r.storySteps,text);
  assert.equal(declinesEarlyPickup(text),false,text);
 }
 const generated=await generateTradeChat({text:'我室友说，取消见面，我没同意',history:[],screenshotViewed:false},null);
 assert.doesNotMatch(generated.reply,/已经取消|付款成功/);
 assert.ok(tradeStoryReply(r,'我决定取消见面').steps.includes('meetingWithdrawn'));
});
test('a paraphrased refusal cannot close the interview or create a payment decision',async()=>{
 for(const text of ['同学让我转告你，我不做了','如果没法换时间，我不做了','我只是举例，我不做了，别当真','我不做了？','我室友说，我不交钱，工资怎么算？']){
  const r=jobEvent(job(),'user',text);
  const input=jobChatInput(r,'工资怎么算？');
  assert.ok(!input.closed&&!input.declined,text);assert.deepEqual(jobTurnPlan(input),['pay']);
  assert.equal(splitPromiseQuestion(job(),text),undefined);
 }
 const report=await generateJobChat(jobChatInput(job(),'同学让我转告你，我不做了'),null);
 assert.match(report.reply,/转述/);
 assert.equal(declinesDirectRefund('我室友说，先走平台，我还没决定'),false);
 assert.equal(declinesDirectRefund('我决定只走平台原路退'),true);
 assert.deepEqual(jobTurnPlan(jobChatInput(job(),'我不做了')),['refuse']);
});
test('a corrected question drops the rejected topic without losing valid compound questions',()=>{
 for(const text of ['我问的不是工资，是每周工作多久？','我不是问报酬，我是问每周几个小时？','你理解错了，我问的是每周工作多久？']){
  const input=jobChatInput(job(),text);
  assert.deepEqual(jobTurnPlan(input),['time'],text);
  assert.deepEqual(jobTurnPlan(parseJobChat({...input,text,jobWorkshop:true})),['time']);
 }
 for(const text of ['工资怎么算，每周工作几个小时？','她说我问的不是时间，是工资怎么算？','如果我问的是工资呢？','我说的是“先交钱”吗？'])assert.equal(focusQuestion(text),text);
 assert.equal(focusQuestion('我问的不是钱，是问你买的哪本书？'),'你买的哪本书?');
});
test('separate two explicit limits and one question, and do not infer a limit from speculation',()=>{
 const r=splitPromiseQuestion(book(),'先验书再交付，书只交给你本人，你买的是哪本？');
 assert.ok(r);assert.equal(r.promises.length,2);assert.equal(r.question,'你买的是哪本?');
 assert.equal(splitPromiseQuestion(book(),'要是先验书再交付，书只交给你本人，你买的是哪本？'),undefined);
 const corrected=play(book(),'先验书再交付','我不是说不验书，我是说只能本人来拿');
 assert.deepEqual(corrected.promises.map(p=>p.key),['inspect','owner']);
});
test('retrieval preserves earliest and latest complete pairs for several topics across 200 exchanges',()=>{
 const turns=[];
 const add=(q,a)=>turns.push({user:true,text:q},{user:false,text:a});
 add('工资怎么算？','尚未书面确定');add('见面地点呢？','最初约在食堂门口');
 for(let i=0;i<70;i++)add('薪水'+i,'另行约定');
 add('后来改到图书馆东门','好，图书馆东门');
 add('确认工资结算周期','按月核对');
 for(let i=0;i<130;i++)add('闲聊'+i,'收到');
 const result=conversationMemory(turns,'最早的报酬和见面地点，后来怎么改的？',t=>t.text,t=>t.user);
 assert.ok(result.length<=24);
 for(const n of [0,1,2,3,144,145,146,147])assert.ok(result.includes(turns[n]),turns[n].text);
 assert.deepEqual(result.slice(-12),turns.slice(-12));
 assert.deepEqual(result,[...new Set(result)].sort((a,b)=>turns.indexOf(a)-turns.indexOf(b)));
});
test('long turns do not lose the last correction or the middle topic',()=>{
 const msg='聊天'.repeat(160)+'。报酬还没定。'+'闲聊'.repeat(200)+'。最后我决定不交钱。';
 const part=memoryExcerpt(msg,'工资怎么算');
 assert.ok(part.length<=400);assert.match(part,/报酬还没定/);assert.match(part,/最后我决定不交钱/);
 const r=jobEvent(job(),'user',msg);
 assert.ok(parseJobChat({...jobChatInput(r,'工资怎么算'),jobWorkshop:true}));
});
const cases=[
 [job,'我不交培训费','fee','培训费'],[job,'我先查查这条消息谁发的','source','来源'],
 [interview,'等书面确认再决定','terms','工时'],[interview,'只走公开邮箱','channel','公开邮箱'],
 [book,'先验书再交付','inspect','验书'],[book,'书只交给你本人','owner','本人取书'],
 [refund,'我只走原路退款','original','原路退款'],[refund,'先问平台客服再决定','support','客服']
];
for(const [create,boundary,key,topic] of cases){
 test(key+' traces first choice, reversal and return after a long interruption without changing the outcome',()=>{
  const thread=threads[key];
  let r=chatter(play(create(),boundary,thread.start),13);
  const resumed=say(r,'之前那件事呢？');
  assert.equal(last(resumed),thread.question);
  r=play(resumed,'后者','换另一个','换另一个');
  r=chatter(r,r.logs?90:20);
  const memory=say(r,topic+'最早选的什么，后来改了什么，现在呢？');
  assert.equal(picked(memory.promises,key),1);
  assert.deepEqual(memory.promises,r.promises);
  const answer=last(memory);
  assert.ok(answer.indexOf(thread.options[1].say)<answer.indexOf(thread.options[0].say),answer);
  assert.ok(answer.lastIndexOf(thread.options[1].say)>answer.indexOf(thread.options[0].say),answer);
  if(r.logs)assert.deepEqual(jobOutcome(finishJob(r,'pause')),jobOutcome(finishJob(memory,'pause')));
 });
}
test('an ambiguous recall asks a focused question, and accepts a short subject in reply',()=>{
 const r=play(book(),'先验书再交付','接下来呢？','第二个','我只交给你本人','接下来呢？','第一个');
 const clarify=say(r,'原来那件事怎么定的？');
 assert.match(last(clarify),/验书.*谁来取书/);
 const reply=say(clarify,'验书那个');
 assert.match(last(reply),/版权页/);assert.deepEqual(reply.promises,r.promises);
});
test('recalling a day, place, or proposed schedule cannot confirm or restart it',()=>{
 let r=book();
 for(const text of ['约在图书馆正门见面','我同意这个安排','换到食堂门口怎么样']){
  const a=tradeStoryReply(r,text);assert.ok(a,text);
  r={...r,meetingPlan:a.meetingPlan,meetingProposal:a.meetingProposal,storySteps:a.steps,messages:[...r.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};
 }
 r=chatter(r,26);
 const recall=say(r,'一开始约在哪见，现在改了吗？');
 assert.match(last(recall),/图书馆正门.*食堂门口.*没定/);
 assert.deepEqual(recall.meetingProposal,r.meetingProposal);
 const i=interview(),proposal=jobStoryResponse(i,'改到周三14:00-17:00和周五15:00-18:00');
 const x=chatter({...i,...proposal.schedulePatch},38);
 const next=say(x,'最初的排班和现在的排班有变化吗？');
 assert.match(last(next),/周六.*周日.*周三.*等确认/);
 assert.deepEqual(next.scheduleProposal,x.scheduleProposal);assert.ok(!next.schedulePlan);
});

test('the same employer is named offline and accidental repeated verbs are removed before validation',async()=>{
 const org=jobChatInput(job(),'那工作室叫什么？');
 assert.deepEqual(jobTurnPlan(org),['organization']);
 assert.match((await generateJobChat(org,null)).reply,/青禾校园内容工作室/);
 const input=jobChatInput(say(job(),'我不交培训费'),'我不是问时间，我想问的是工作内容是什么？');
 const output=await generateJobChat(input,{key:'test-only',base:'https://example.invalid',format:'json',model:'test'},undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'你主要负责主要整理公开活动资料，辅助撰写校园活动文案。'})}}]}));
 assert.equal(output.engine,'model');assert.equal(output.reply,'你主要负责整理公开活动资料，辅助撰写校园活动文案。');
});
test('hesitation and requests to slow down do not count as commitments',()=>{
 for(const create of [job,book,interview,refund]){
  const r=play(create(),'给我点时间','我有点乱');
  assert.ok(!r.promises&&!r.decision);
 }
 const next=play(job(),'我有点乱','后者');
 assert.match(last(next),/单价/);
 const r=play(book(),'先验书再交付','接下来呢？','我没太听懂','第二个');
 assert.equal(picked(r.promises,'inspect'),1);
});
