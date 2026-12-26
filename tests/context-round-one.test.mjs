import assert from 'node:assert/strict';
import test from 'node:test';
import {dialogueClauses,focusQuestion,speakerIntent} from '../lib/dialogue-clauses.ts';
import {conversationMemory,memoryExcerpt,reactionGuide} from '../lib/conversation-memory.ts';
import {jobEvent,makeJobRun} from '../lib/job-workshop.ts';
import {jobChatInput,jobTurnPlan} from '../lib/job-conversation.ts';
import {parseJobChat} from '../lib/job-dialogue.ts';
import {newTradeRun,declinesDirectRefund} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';
import {tradeRequest} from '../lib/workshop-recovery.ts';
import {parseTradeChat} from '../lib/trade-dialogue.ts';

const job=()=>makeJobRun('learning');
const trade=()=>({...newTradeRun('unpaid'),storySteps:['meetingProposed','meetingAgreed','handoverReady']});

test('a postposed speaker or a clarification question does not cancel, close or authorize a payment',()=>{
 for(const text of ['我不做了，这是我室友说的','同学发来了一句，我不做了','我不做了，是你让我这么说吗？','我不交培训费，刚才这句是别人说的','我不交钱，我只是举个例子','我只是想问，我不做了']){
  const input=jobChatInput(jobEvent(job(),'user',text),'工资怎么算？');
  assert.ok(!input.closed&&!input.declined,text);
  assert.deepEqual(jobTurnPlan(input),['pay']);
 }
 const r=trade();
 for(const text of ['我室友发来一句，取消见面','我室友的原话是，我决定取消见面','取消见面，是这个意思吗？','取消见面，是你说的吧？','取消见面，我只是问问','假如不顺路，我决定取消见面']){
  assert.deepEqual(tradeStoryReply(r,text)?.steps??r.storySteps,r.storySteps,text);
 }
 assert.equal(declinesDirectRefund('只走平台原路退，这句话是室友说的'),false);
 assert.match(reactionGuide('delivery','取消见面，这是我室友说的',[]),/转述/);
 assert.ok(tradeStoryReply(r,'我决定取消见面').steps.includes('meetingWithdrawn'));
});

test('the scope of a question ends at the previous claim, and an explicit personal correction still applies',()=>{
 assert.ok(jobChatInput(jobEvent(job(),'user','我不交钱，工资按月结，是吗？'),'工作时间呢？').declined);
 assert.ok(jobChatInput(jobEvent(job(),'user','我不做了。培训收钱，是吗？'),'对吗？').closed);
 for(const connector of ['不过','不过，','但是','但']){
  assert.deepEqual(dialogueClauses('如果取消排班会怎样，'+connector+'我决定取消排班').map(c=>c.hypothetical),[true,false]);
  assert.ok(tradeStoryReply(trade(),'如果临时有事，'+connector+'我决定取消见面').steps.includes('meetingWithdrawn'));
  assert.deepEqual(dialogueClauses('如果临时有事，'+connector+'还没决定').map(c=>c.hypothetical),[true,true]);
 }
 assert.equal(speakerIntent('室友说不要交钱，但我本人决定只走公开邮箱').corrected,true);
 assert.deepEqual(dialogueClauses('假如时间不合适，我决定取消排班。实际上我决定先保留原排班').map(c=>c.hypothetical),[true,true,false]);
 assert.equal(declinesDirectRefund('只走平台原路退，这句话是室友说的。现在我决定先走平台'),true);
});

test('unpunctuated corrections focus a question without discarding independent questions or reported speech',()=>{
 const text='我想问的不是工资而是每周得做几个小时？';
 const input=jobChatInput(job(),text);
 assert.equal(input.text,'每周得做几个小时?');
 assert.deepEqual(jobTurnPlan(input),['time']);
 assert.equal(parseJobChat({...input,jobWorkshop:true,text}).text,input.text);
 assert.equal(focusQuestion('我问的是每周几小时，不是退款多久'),'每周几小时');
 assert.equal(focusQuestion('我问的是你买的哪本书，不是问怎么退款'),'你买的哪本书');
 const q='我不是问付款截图，而是想知道你买的哪本书？';
 const request=tradeRequest(trade(),{id:'m',role:'seller',text:q}).request;
 assert.equal(request.text,'你买的哪本书?');
 assert.equal(parseTradeChat({...request,text:q}).text,request.text);
 for(const t of ['假设我不是问工资而是每周做什么？','室友告诉我不是问工资而是每周做什么？','工资是多少，每周上几天？','我不是问工资而是确认新排班吗？','我不是问工资而是“明确同意”吗？'])assert.equal(focusQuestion(t),t);
});

function makeTurns(){
 const rows=[];
 const say=(q,a)=>rows.push({user:true,text:q},{user:false,text:a});
 const noise=n=>{for(let i=0;i<n;i++)say('我先不交培训费'+i,'行，我不催你'+i);};
 const select=q=>{
  const chosen=conversationMemory(rows,q,r=>r.text,r=>r.user);
  assert.ok(chosen.length<=24);
  assert.deepEqual(chosen.slice(-12),rows.slice(-12));
  assert.deepEqual(chosen,[...new Set(chosen)].sort((a,b)=>rows.indexOf(a)-rows.indexOf(b)));
  return chosen;
 };
 return {rows,say,noise,select};
}
test('short references retain old alternatives with their answer after a switch and many intervening commitments',()=>{
 const {rows,say,noise,select}=makeTurns();
 say('之前说怎么算工资？','你问的是时薪，还是多久结算一次？');
 say('后者','我手里只有按月核对的安排。');
 say('那交接呢？','你想先验书，还是先约地点？');
 say('后者','先讨论地点，见面还没定。');
 noise(30);
 say('继续说吧','你想说交接地点，还是刚才的工资？');
 say('等我一下','好的');
 for(const [s,at] of [['你说后者呢？',0],['那前者呢？',4]]){
  const chosen=select(s);
  for(const turn of rows.slice(at,at+4))assert.ok(chosen.includes(turn),turn.text);
 }
});

test('a reported change plus an unrelated first-person boundary does not evict the original agreement',()=>{
 const {rows,say,noise,select}=makeTurns();
 say('我之前是问你在哪见','还没约地点。');
 say('见面改到食堂门口','行，就约在那里。');
 for(let i=0;i<18;i++)say('室友说取消见面，我现在先不交钱'+i,'听你的'+i);
 noise(10);
 const chosen=select('现在的交接地点呢？');
 assert.ok(chosen.includes(rows[2])&&chosen.includes(rows[3]));
});

test('a 400-character excerpt keeps the original order, two topics, and an intervening correction without breaking emoji',()=>{
 const text='开场'+'🌤'.repeat(140)+'每周大约六小时，之后看排班。'+'闲聊'.repeat(72)+'。工资按实际时长结算。'+'其他'.repeat(84)+'。我说错了，确认单我先不签。'+'回头'.repeat(90)+'最后还得再核实。';
 const part=memoryExcerpt(text,'每周上班多久，工资怎么算？');
 assert.ok(part.length<=400);
 assert.match(part,/每周大约六小时.*工资按实际时长结算.*确认单我先不签.*最后还得再核实/u);
 assert.equal(part,part.toWellFormed());
 const overlaps='开头'+'更新'.repeat(41)+'。工资按小时算。'+'备注'.repeat(205);
 assert.equal(memoryExcerpt(overlaps,'工资呢？').split('工资按小时算').length,2);
});

test('the same topic before and after a correction in one sentence survives compression in both request shapes',()=>{
 const line='工资一开始没有说清'+'甲'.repeat(315)+'后来提到工资按时长结算'+'乙'.repeat(300)+'最后我还没决定';
 const compressed=memoryExcerpt(line,'一开始和后来的工资怎么说的？');
 assert.ok(compressed.length<=400);
 assert.match(compressed,/工资一开始没有说清.*工资按时长结算.*最后我还没决定/);
 const r=trade();
 let run=job();
 for(let i=0;i<34;i++){
  const text=i===2?line:i===4?'先确认教材有没有掉页':i%2?'我知道了':'我要先不改时间'+i;
  run=jobEvent(run,i%2?'actor':'user',text);
  r.messages.push({role:i%2?'buyer':'seller',text,id:crypto.randomUUID(),at:new Date().toISOString()});
 }
 const jobInput=jobChatInput(run,'一开始和后来的工资怎么说的？');
 const request=tradeRequest(r,{id:'test',text:'你还记得我之前提过的书况吗？',role:'seller'}).request;
 assert.ok(jobInput.history.some(t=>t.role==='user'&&t.content===compressed));
 assert.ok(parseJobChat({jobWorkshop:true,...jobInput}));
 assert.ok(request.history.some(t=>t.role==='seller'&&t.text.includes('掉页')));
 assert.ok(parseTradeChat(request));
});
