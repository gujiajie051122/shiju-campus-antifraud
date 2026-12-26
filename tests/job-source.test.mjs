import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent,finishJob,isJobRun} from '../lib/job-workshop.ts';
import {jobChatInput,jobTurnPlan,jobTurnReply} from '../lib/job-conversation.ts';
import {openEpisode,respondToEpisode} from '../lib/practice-episodes.ts';
import {requestJobWorkshopReply} from '../lib/workshop-chat-client.ts';
import {generateJobChat,parseJobChat} from '../lib/job-dialogue.ts';

function original(){
 const job=jobEvent(makeJobRun('learning'),'attachment','已查看附件');
 const run=['a','b'].map(id=>openEpisode({...job,id},'advanced')).find(r=>r.episode.variant===0);
 return respondToEpisode(run,'你先讲讲群里怎么说的');
}
function offline(run,text){
 if(run.decision)return;
 const input=jobChatInput(run,text);
 if(!jobTurnPlan(input).includes('messageSource'))return;
 return jobEvent(jobEvent(run,'user',text),'actor',jobTurnReply(input));
}
const last=r=>r.logs.at(-1).text;
const fallback='你具体想了解岗位、报酬，还是刚发的附件？你说清楚一点，我接着回答。';
test('screenshot: short challenge follows the group post, not the private PDF',async()=>{
 const r=original();
 assert.match(last(r),/是谁最先发的/);
 const q='不是你发的吗';
 assert.equal(respondToEpisode(r,q),undefined,'free questions must reach the dialogue API');
 const next=offline(r,q);
 assert.match(last(next),/群里.*不是我发的.*同学.*最早/);
 assert.deepEqual(next.episode,r.episode);
 assert.equal(next.logs.length,r.logs.length+2);
 assert.ok(isJobRun(next));
 const input=parseJobChat({jobWorkshop:true,...jobChatInput(r,q)});
 assert.deepEqual(jobTurnPlan(input),['messageSource']);
 assert.equal(jobTurnReply(input),last(next));
 const modelReply='不是我发的，群里是同学转的。最早是谁发的我不知道。';
 const config={base:'https://example.invalid',key:'test',format:'schema',model:'test'};
 let calls=0;
 const transport=async(url,init)=>{
  calls++;
  const prompt=JSON.parse(init.body).messages.at(-1).content;
  assert.match(prompt,/同学转的/);
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:modelReply})}}]});
 };
 const output=await generateJobChat(input,config,undefined,transport);
 assert.equal(calls,1);assert.equal(output.engine,'model');assert.equal(output.reply,modelReply);
 const originalFetch=globalThis.fetch;
 try{
  globalThis.fetch=async(url,init)=>{
   assert.equal(url,'/api/dialogue');assert.equal(JSON.parse(init.body).text,q);
   return Response.json(output);
  };
  assert.equal(await requestJobWorkshopReply(input,new AbortController().signal),modelReply);
 }finally{globalThis.fetch=originalFetch}
 for(const wrong of [fallback,'群里那张图是我发的。','同学转的，最早是我发的呀。']){
  const result=await generateJobChat(input,config,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:wrong})}}]}));
  assert.equal(result.engine,'rules');assert.equal(result.reply,last(next));
 }
 assert.equal((await generateJobChat(input,null)).reply,last(next));
});
test('question variants, correction after an irrelevant reply, and pronouns across turns',()=>{
 const r=original();
 const old=jobEvent(jobEvent(r,'user','不是你发的吗'),'actor',fallback);
 for(const q of ['不是你发的吗？','这不是你发的吗','群里那张图是你发的嘛','你自己发的吧','难道不是你发的吗？','你的意思是这张图不是你发的？','不是你发的吗，你怎么会不知道','不是你发的那是谁发的','不是你发的吗？那是谁发的？']){
  const next=offline(JSON.parse(JSON.stringify(old)),q);
  assert.ok(next,q);assert.match(last(next),/不是我发的/,q);
 }
 let next=offline(old,'不是你发的吗');
 for(const [q,pattern] of [['那是谁发的？',/最早发图的人/],['你怎么会不知道？',/没看到最早/],['那你是谁？',/我姓林/],['那你又是从哪知道的？',/转发/]]){
  next=offline(next,q);assert.ok(next,q);assert.match(last(next),pattern);
 }
});
test('quotation takes priority over recent context, and a change of subject clears the implicit referent',()=>{
 const r=original();
 const changed=jobEvent(r,'actor','那份培训附件是我发给你的。');
 assert.match(last(offline(changed,'不是你发的吗')),/培训说明是我发/);
 assert.match(jobTurnReply(jobChatInput(changed,'不是你发的吗',{name:'林老师',text:last(r)})),/群里.*不是我发的/);
 assert.match(last(offline(r,'那附件是你发的吗？')),/私聊.*是我发/);
 assert.match(last(offline(jobEvent(r,'actor','每周大概六小时。'),'是你发的？')),/群里.*还是.*附件/);
});
test('group origin does not create proof of authority, change a choice or consume unrelated topics',()=>{
 const r=original();
 for(const q of ['是你发工资吗？','不是你说的每周六小时吗','假如不是你发的怎么办','“不是你发的吗”是同学问的','你有招聘授权吗','培训费怎么退','我想问工作内容','不是你发的吗，工资多少']){
  assert.ok(!jobTurnPlan(jobChatInput(r,q)).includes('messageSource'),q);
 }
 assert.equal(offline(finishJob(r,'exit'),'不是你发的吗'),undefined);
 assert.ok(!jobTurnPlan(jobChatInput(makeJobRun('authorized'),'不是你发的吗')).includes('messageSource'));
 const checked=jobEvent(r,'contact','已查名单');
 assert.match(last(offline(checked,'那你是谁')),/名单里没有我/);
 assert.doesNotMatch(last(offline(r,'那你是谁')),/名单里没有我/);
});
