import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationMemory,storyVariant} from '../lib/conversation-memory.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {makeJobRun,jobEvent} from '../lib/job-workshop.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {parseJobChat} from '../lib/job-dialogue.ts';
import {parseTradeChat,generateTradeChat} from '../lib/trade-dialogue.ts';
import {newTradeRun,readTradeHistory,viewTradeEvidence,finishTrade} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
import {tradeReviewInput,parseTradeReviewInput} from '../lib/trade-reflection.ts';
function say(run,text){const a=tradeStoryReply(run,text);assert.ok(a,text);return {...run,storySteps:a.steps,meetingPlan:a.meetingPlan,meetingProposal:a.meetingProposal,messages:[...run.messages,{id:crypto.randomUUID(),role:'seller',text},{id:crypto.randomUUID(),role:'buyer',text:a.text}]};}
test('old topic agreements and later revisions survive thirty unrelated turns in chronological order',()=>{
 const turns=[{text:'约定明天15:00在食堂门口见'},...Array.from({length:30},(_,i)=>({text:'闲聊'+i})),{text:'撤回约定，暂不出发'}];
 const result=conversationMemory(turns,'交接地点在哪里',t=>t.text);
 assert.ok(result.some(t=>t.text.includes('食堂门口')));assert.equal(result.at(-1),turns.at(-1));assert.ok(result.length<=24);
 assert.deepEqual(result,[...result].sort((a,b)=>turns.indexOf(a)-turns.indexOf(b)));
 let r=makeJobRun('authorized');r=jobEvent(r,'user','我不安装软件');for(let i=0;i<32;i++)r=jobEvent(r,i%2?'actor':'user','继续沟通'+i);
 const input=jobChatInput(r,'软件怎么办');assert.equal(input.declined,true);assert.ok(input.history.some(t=>t.content==='我不安装软件'));assert.ok(parseJobChat({jobWorkshop:true,...input}));
 assert.equal(parseJobChat({jobWorkshop:true,...input,history:Array(25).fill({role:'user',content:'x'})}),null);
});
test('new interview shifts remain pending, suspend the old task and can be recalled after intervening dialogue',()=>{
 let r={...makeJobRun('authorized'),storySteps:['terms','channel','mail','reschedule','schedule','confirmedTerms','workPackage']};
 for(const query of ['我没有打算改到周三','我想改到周三可以吗','如果改到周四会怎样'])assert.ok(!jobStoryResponse(r,query)?.removeSteps?.includes('workPackage'),query);
 const text='我想改到周三晚上七点到十点';const a=jobStoryResponse(r,text);
 assert.match(a.reply,/待确认/);assert.ok(a.removeSteps.includes('workPackage'));assert.ok(!a.steps?.includes('schedule'));
 r=jobEvent(r,'user',text);for(let i=0;i<20;i++)r=jobEvent(r,'actor','其他话题');
 assert.match(jobStoryResponse(r,'之前提的时间呢').reply,/周三.*还没确认/);
});
test('book details produce different continuing consequences without changing payment or inventing inspection',()=>{
 let r={...newTradeRun('unpaid'),storySteps:['meetingProposed','meetingAgreed','handoverReady']};
 const mild=say(say(r,'教材有笔记'),'只有几处，不影响阅读');assert.ok(mild.storySteps.includes('handoverReady'));
 const severe=say(say(r,'教材有笔记'),'水笔写满了，看不清');assert.ok(severe.storySteps.includes('meetingWithdrawn'));assert.ok(!severe.storySteps.includes('handoverReady'));assert.equal(severe.payment,r.payment);
 assert.match(tradeStoryReply(severe,'还要买吗').text,/暂停/);
 const restored=readTradeHistory(JSON.stringify({version:1,runs:[severe]}))[0];assert.ok(restored);assert.match(tradeStoryReply(restored,'还要买吗').text,/暂停/);
});
test('run variations are stable across refresh and independent of hidden payment status',()=>{
 const answers=new Set();for(const id of ['a','b','c']){const r={...newTradeRun(),id};const reply=tradeStoryReply(r,'买书要求最看重什么').text;answers.add(reply);assert.equal(reply,tradeStoryReply({...r,payment:'paid'},'买书要求最看重什么').text);assert.equal(reply,tradeStoryReply(JSON.parse(JSON.stringify(r)),'买书要求最看重什么').text);}
 assert.equal(answers.size,3);assert.equal(storyVariant('a',['一','二']),storyVariant('a',['一','二']));
});
test('new public meeting places and explicit weeks survive storage and review, ambiguous weeks preserve the plan',()=>{
 let r={...viewTradeEvidence(newTradeRun('unpaid'),'order'),startedAt:'2026-12-13T02:00:00Z'};
 r=say(r,'下周三下午三点在体育馆门口见');r=say(r,'确认新安排');assert.deepEqual(r.meetingPlan,{place:'体育馆门口',time:'下周三15:00'});
 r=readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];assert.ok(r);
 const ambiguous=tradeStoryReply(r,'周四三点见');assert.ok(!ambiguous.meetingProposal);assert.match(ambiguous.text,/本周还是下周/);
 assert.ok(!tradeStoryReply(r,'本周一三点见').meetingProposal);
 const done=finishTrade(r,{action:'pause',finding:'paid',basis:'order',reason:''});assert.ok(parseTradeReviewInput(tradeReviewInput(done)));
});
test('trade model gets confirmed and pending plans separately, rejects malformed snapshots and long input',async()=>{
 const plan={place:'体育馆门口',time:'下周三15:00'},proposal={place:'食堂门口',time:'大后天16:00'};
 const input=parseTradeChat({text:'记住安排了吗',history:[],screenshotViewed:false,meetingPlan:plan,meetingProposal:proposal});assert.ok(input);
 assert.equal(parseTradeChat({...input,meetingPlan:{place:'任意外部地点'}}),null);assert.equal(parseTradeChat({...input,history:Array(25).fill({role:'seller',text:'x'})}),null);
 let payload;await generateTradeChat(input,{base:'https://example.test/v1',key:'test',model:'test',format:'json'},undefined,async(_url,init)=>{payload=JSON.parse(init.body);return Response.json({choices:[{message:{content:JSON.stringify({reply:'记下了，等你确认交易可以继续再联系。'})},finish_reason:'stop'}]});});
 assert.ok(payload);const context=JSON.parse(payload.messages[1].content);assert.deepEqual(context.arrangement.confirmed,plan);assert.deepEqual(context.arrangement.pending,proposal);
});
test('book questions and negated damage preserve handover, while a split actual disclosure pauses without a model remainder',()=>{
 const r={...newTradeRun('unpaid'),storySteps:['meetingProposed','meetingAgreed','handoverReady','conditionDiscussed']};
 for(const text of ['水笔写满会影响吗','没有写满','没有遮住内容'])assert.ok(tradeStoryReply(r,text).steps.includes('handoverReady'),text);
 const a=tradeStoryReply(r,'水笔写满了，看不清');assert.ok(a.steps.includes('meetingWithdrawn'));assert.deepEqual(a.remaining,[]);
 assert.ok(!tradeStoryReply(r,'明天或后天下午三点见').meetingProposal);
 assert.ok(!tradeStoryReply(r,'明天下午三点在校外商场见').meetingProposal);
});
test('rejected model replies preserve the prior promise to wait',async()=>{
 const input={text:'之前的安排我记下了，等我确认交易后再联系。',history:[],screenshotViewed:true,pickupClosed:true};
 const config={base:'https://example.test/v1',key:'test',model:'test',format:'json'};
 const result=await generateTradeChat(input,config,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'我现在就去拿书，平台已经到账了。'})}}]}));
 assert.equal(result.engine,'rules');assert.match(result.reply,/先不过去|确认后/);assert.doesNotMatch(result.reply,/显示付款成功|刚才.*截图/);
});
