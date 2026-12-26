import test from 'node:test';
import assert from 'node:assert/strict';
import {jobChatInput,jobTurnPlan,jobTurnReply} from '../lib/job-conversation.ts';
import {makeJobRun,jobEvent,isJobRun,finishJob} from '../lib/job-workshop.ts';
import {jobReviewInput} from '../lib/job-reflection.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {validJobRoleReply} from '../lib/job-role.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {requestJobWorkshopReply} from '../lib/workshop-chat-client.ts';
import {unsupportedDelivery} from '../lib/dialogue-delivery.ts';
import {legacyMaterialRepair,briefTitle,briefTask,briefFacts} from '../lib/job-materials.ts';
const old=['行的','那我先发个往期校运会的链接给你。你按里面的要求写三个标题发我看看？','可以','好，链接我私聊发你。你看完发三个标题过来就行。','发我吧','发你私聊了，记得查收。写完直接发我这儿就行。'];
const restore=(n=6)=>old.slice(0,n).reduce((r,text,i)=>jobEvent(r,i%2?'actor':'user',text),makeJobRun('learning'));
const brief=t=>{for(const line of [briefTitle,briefTask,briefFacts])assert.ok(t.includes(line),t);assert.doesNotMatch(t,/https?:|请查收|记得查收|已发送|已发给|私聊发你/)};
const config={base:'https://example.invalid',format:'json',model:'mock',key:'test-only'};
const mock=reply=>async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});
test('screenshot: a promise without a delivery cannot pass validation at any of the three turns',async()=>{
 for(const i of [1,3,5]){
  const input=jobChatInput(restore(i-1),old[i-1]);
  assert.ok(unsupportedDelivery(old[i]));
  assert.equal(validJobRoleReply({reply:old[i]},input),false);
  const result=await generateJobChat(input,config,undefined,mock(old[i]));
  assert.notEqual(result.engine,'model');
  assert.notEqual(result.reply,old[i]);
  if(i>1)brief(result.reply);
 }
});
test('a model cannot substitute a fictional task in the real onboarding attachment',()=>{
 const input=jobChatInput(makeJobRun('learning'),'可以');
 for(const reply of ['行，那你先看下附件里的往期活动案例和简单要求。看完把标题发我，我来评估下。','你去附件里找往期活动案例。','写完把标题发给我审核。','入职前需要先试写。'])
  assert.equal(validJobRoleReply({reply},input),false,reply);
 const delivered=jobEvent(restore(),'actor',jobTurnReply(jobChatInput(restore(),'发我吧')));
 brief(jobTurnReply(jobChatInput(delivered,'没收到啊')));
 for(const q of ['我没看到授权证明','还没收到合同'])assert.notDeepEqual(jobTurnPlan(jobChatInput(restore(),q)),['material']);
});
test('legacy transcript gets a visible brief on reload without altering historical messages',()=>{
 const r=JSON.parse(JSON.stringify(restore())),saved=JSON.stringify(r);
 const note=legacyMaterialRepair(r.logs);
 assert.equal(note.id,r.logs.at(-1).id);brief(note.note);
 assert.equal(saved,JSON.stringify(r));
 assert.ok(isJobRun(r));
 assert.equal(legacyMaterialRepair(jobEvent(makeJobRun('learning'),'user',old[1]).logs),undefined);
 assert.equal(legacyMaterialRepair(jobEvent(r,'actor','每周大约六小时。').logs).id,note.id);
 assert.equal(legacyMaterialRepair(jobEvent(r,'actor',note.note).logs),undefined);
});
test('acceptance, resend and missing-message follow-ups deliver the complete exercise locally',async()=>{
 for(const [n,qs] of [[2,['可以','行的','好的','发我吧']],[4,['发我吧','你发哪了','链接呢','发给我看看']],[6,['没收到啊','没看到','私聊在哪','你根本没发啊','再发一次','能发个校运会链接吗']]]){
  for(const q of qs){
   const input=jobChatInput(restore(n),q);
   assert.deepEqual(jobTurnPlan(input),['material'],q);
   const text=await requestJobWorkshopReply(input,new AbortController().signal);
   brief(text);assert.equal(text,jobTurnReply(input));
   const direct=await generateJobChat(input,null);assert.equal(direct.reply,text);
   assert.ok(validJobRoleReply({reply:text},input));
  }
 }
});
test('link claims are rejected across both roles, while the existing private attachment and missing proof remain valid',async()=>{
 for(const text of ['链接我发你了','你去私信里看看','我马上给你发个附件。','已发，查收。','刚给你发过去了。','文件我已经私信你，看看吧','文档已发。','邮件发到你邮箱了','我一会儿发给你','发你私聊了','点开下面的链接填写','加我微信，我把链接给你','我先发一张截图']){
  assert.ok(unsupportedDelivery(text),text);
  assert.equal(validJobRoleReply({reply:text},jobChatInput(makeJobRun('learning'),'行的')),false);
 }
 for(const line of ['私聊里那份材料是我发给你的。','附件是我发的。','我这边没有能发给你的收款信息。','群里那张图是同学转的。','你发的图上写着待付款。'])assert.equal(unsupportedDelivery(line),false,line);
 const buyer=await generateTradeChat({text:'还有别的证据吗',history:[],screenshotViewed:true},config,undefined,mock('我私聊发你，记得查收。'));
 assert.notEqual(buyer.engine,'model');
});
test('the trial is optional, accepts drafts and cannot create a job or verification event',async()=>{
 let r=makeJobRun('learning');
 const say=async q=>{
  const text=await requestJobWorkshopReply(jobChatInput(r,q),new AbortController().signal);
  r=jobEvent(jobEvent(r,'user',q),'actor',text);
  return text;
 };
 brief(await say('我想试写标题'));
 assert.match(await say('一定要写三个标题吗？'),/不用/);
 assert.match(await say('给个例子'),/比如/);
 assert.match(await say('周五校运会接力赛正式开赛'),/时间还没定/);
 const revision=await say('四人一队，校运会接力赛报名开始了');
 assert.match(revision,/写清.+4×100/);assert.doesNotMatch(revision,/从四人组队写起/);
 assert.match(await say('四人一队，校运会4×100米接力赛报名开始了'),/这样就行/);
 assert.match(await say('1. 校运会接力赛开放报名\n2. 寻找接力队友\n3. 四人组队报名校运会'),/三个/);
 assert.match(await say('不写了'),/放下/);
 assert.ok(isJobRun(r));assert.deepEqual(jobTurnPlan(jobChatInput(r,'那工资怎么算？')),['pay']);
 assert.ok(!r.decision&&!r.promises&&!r.storySteps);
 assert.doesNotMatch(JSON.stringify(jobReviewInput(finishJob(r,'pause'))),/接力赛/);
});
test('normal questions and file requests do not manufacture a trial or send anything',()=>{
 for(const q of ['可以','行的','发我吧','工资怎么算？','我没说要试写标题','如果我试写标题呢？','那私聊的文件是谁发的？'])assert.ok(!jobTurnReply(jobChatInput(makeJobRun('learning'),q)).includes(briefTitle),q);
 for(const q of ['工资怎么发','怎么给你交钱','如果我不写会怎样','你们是什么工作室'])assert.notDeepEqual(jobTurnPlan(jobChatInput(restore(),q)),['material']);
 assert.ok(!jobTurnReply(jobChatInput(makeJobRun('authorized'),'给个标题练习')).includes(briefTitle));
});

test('reposted job details stay separate from later private fees and optional practice',async()=>{
 const input={mode:'learning',opened:true,history:[]};
 for(const text of ['你先讲讲群里怎么说的','群里那张图上具体写了什么？','同学群里的招聘消息怎么写的？']){
  const first=await generateJobChat({...input,text},config,undefined,mock('群里让你交298元。'));
  assert.match(first.reply,/六小时/);assert.doesNotMatch(first.reply,/298|缴费/);
  assert.match(jobTurnReply({...input,text:'不是你发的吗？',history:[{role:'assistant',content:first.reply}]}),/同学转/);
 }
 for(const text of ['如果我不交培训费，能先看看工作样例吗？','能给我发一份文案样稿吗？','我还没交钱， 能先看看 工作样例 吗？'])brief(jobTurnReply({...input,text}));
 assert.doesNotMatch(jobTurnReply({...input,text:'我没说要看工作样例'}),/标题练习/);
});
test('interview photo examples remain viewable off the opening branch',async()=>{
 const {visibleCards}=await import('../lib/scene-materials.ts');
 const text=jobTurnReply({mode:'authorized',opened:true,history:[],text:'看照片样例'});
 assert.deepEqual(visibleCards(makeJobRun('authorized'),{text}),['closing']);
});
test('waiting for seller verification keeps the buyer as the one who waits',async()=>{
 const input={text:'我还没确认到账，能等我一下吗？',history:[],screenshotViewed:true};
 const result=await generateTradeChat(input,config,undefined,mock('你可以等一下。'));
 assert.match(result.reply,/我先不过去/);
});

test('job duties after hours: answer the new question even when a provider misses it',async()=>{
 const history=[{role:'user',content:'每周工作几个小时？'},{role:'assistant',content:'每周大概6小时左右，具体哪天做可以咱们再商量。'}];
 const input={mode:'learning',opened:true,history};
 for(const text of ['是做哪方面的工作？','主要做哪些事','具体是干啥的？','平常要干什么？','哪一类兼职？']){
  const q={...input,text};
  assert.deepEqual(jobTurnPlan(q),['work']);
  const result=await generateJobChat(q,config,undefined,mock('你具体想问哪一项？'));
  assert.match(result.reply,/整理公开活动资料/);
  assert.doesNotMatch(result.reply,/小时|具体想/);
 }
 for(const text of ['哪个工作室？','工作时间几点？','那工资怎么结？'])
  assert.ok(!jobTurnPlan({...input,text}).includes('work'));
 assert.deepEqual(jobTurnPlan({...input,text:'岗位主要做什么，工资怎么算？'}),['work','pay']);
});
