import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {respondToEpisode,respondToFreeChat,scenarioExchange,openEpisode,pathFor} from '../lib/practice-episodes.ts';
import {visibleCards,materialTurn,validMaterials,photoFiles,attendance,present,signed,authoredCards} from '../lib/scene-materials.ts';
import {makeJobRun,isJobRun,jobEvent} from '../lib/job-workshop.ts';
import {newTradeRun,readTradeHistory} from '../lib/trade-simulation.ts';
import {unsupportedDelivery} from '../lib/dialogue-delivery.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {advanceJobEvent} from '../lib/story-events.ts';
import {briefTitle} from '../lib/job-materials.ts';

const runFor=s=>s==='delivery'?newTradeRun():s==='refund'?newTradeRun(undefined,'refund'):makeJobRun(s==='interview'?'authorized':s);
const records=r=>r.logs??r.messages;
const last=r=>records(r).at(-1);
const cards=r=>visibleCards(r,last(r));
function restore(r){
 if(r.logs){
  const result=JSON.parse(JSON.stringify(r));
  assert.ok(isJobRun(result));
  return result;
 }
 return readTradeHistory(JSON.stringify({version:1,runs:[r]}))[0];
}
function say(r,text,ids,quote){
 const out=respondToEpisode(r,text,quote);
 assert.ok(out,text);
 if(ids)assert.deepEqual(cards(out),ids,text);
 return restore(out);
}
function start(path,variant,level='advanced'){
 const run=runFor(path);
 // Pick a stable run that exercises the desired episode without modifying the script.
 for(let i=0;i<80;i++){
  const r=openEpisode({...run,id:'scene-'+i},level);
  if(r.episode.variant===variant)return r;
 }
 assert.fail('missing variant');
}
const cases=[
 ['learning',0,'poster',null,null,'copies','poster'],
 ['learning',1,null,'draft','rehearsal','draft','rehearsal'],
 ['interview',0,null,null,null,null,'agenda'],
 ['interview',1,null,'closing','sign','closing','sign'],
 ['delivery',0,'contents','contents',null,'practice','syllabus'],
 ['delivery',1,null,null,'roommate',null,'roommate'],
 ['refund',0,'spending','spending',null,'credit',null],
 ['refund',1,null,null,null,'cancel','cancel']
];
for(const [path,id,opening,a,b,aa,bb] of cases)test(path+' '+id+' | both branches, edits, advanced follow-ups and reload',()=>{
 const original=restore(start(path,id));
 if(opening)assert.ok(cards(original).includes(opening));
 for(const i of [0,1]){
  const first=scenarioExchange(path,original.episode).options[i];
  const chosen=say(original,first.say);
  assert.equal(chosen.episode.first,i);
  if([a,b][i])assert.ok(cards(chosen).includes([a,b][i]));
  const changed=say(chosen,i?'改选第一个':'改选第二个');
  assert.equal(changed.episode.first,1-i);
  if([b,a][i])assert.ok(cards(changed).includes([b,a][i]));
  const next=restore(openEpisode(chosen,'advanced'));
  if([aa,bb][i])assert.ok(cards(next).includes([aa,bb][i]),last(next).text);
  for(const j of [0,1]){
   const second=scenarioExchange(path,next.episode).options[j];
   const end=say(next,second.say);
   assert.equal(end.episode.second,j);
   assert.equal(last(end).text,second.reply);
   assert.equal(pathFor(end),path);
   if(path==='refund'&&id===0&&!i&&!j)assert.deepEqual(cards(end),['other']);
   if(!end.logs)assert.ok(!end.orderViewed&&!end.screenshotViewed&&!end.afterSaleViewed);
  }
 }
});

test('free handover | direct request, who shot it, form, missing counts, reopen earlier photo without changing the branch',()=>{
 let r=say(start('interview',1),'能把那两张照片发给我看看吗？',['closing']);
 assert.equal(r.episode.first,0);
 const first=last(r);
 r=say(r,'这两张能放大吗？',['closing']);
 r=say(r,'拍摄人分别是谁？',['closing']);
 for(const p of photoFiles)assert.ok(last(r).text.includes(p.author));
 r=say(r,'另一份呢？',['sign']);
 r=say(r,'签到人数和到场人数分别是多少？',['sign']);
 assert.match(last(r).text,/到场 4 人，签到 3 人/);
 r=say(r,'我没看到，再发一次',['sign']);
 for(let i=0;i<12;i++)r=jobEvent(jobEvent(r,'user','好'),'actor','嗯。');
 r=say(r,'发我吧',['closing'],{name:'陈经理',text:first.text});
 assert.equal(r.logs.at(-2).quote.text,first.text);
 assert.equal(r.episode.first,0);
 assert.deepEqual(r.storySteps,[]);
 assert.ok(!r.logs.some(l=>l.action==='attachment'));
});
test('repeating an exact option reopens the sample without changing the original answer',()=>{
 const r=start('interview',1);
 const chosen=say(r,'看照片样例',['closing']);
 const again=say(chosen,'看照片样例',['closing']);
 const alternative=say(again,scenarioExchange('interview',r.episode).options[1].say,['sign']);
 assert.deepEqual(alternative.episode,chosen.episode);
});
test('permission questions preview without answering, quoted and sarcastic lines do not select',()=>{
 const run=start('interview',1);
 for(const text of ['你说看照片样例吗','呵呵，看照片样例','如果看照片样例','能不能看照片样例'])assert.equal(respondToEpisode(run,text),undefined,text);
 const preview=restore(respondToFreeChat(run,'能不能看照片样例？'));
 assert.deepEqual(cards(preview),['closing']);
 assert.deepEqual(preview.episode,run.episode);
 assert.equal(say(preview,'看空白签到表',['sign']).episode.first,1);
 const agenda=say(start('interview',0),'先不登记参会',['agenda']);
 assert.deepEqual(say(agenda,'看看会后整理的要点',['agenda']).episode,agenda.episode);
});
test('old chat can recover attachments, reopening them does not require a new episode',()=>{
 const a=runFor('interview');
 const old={text:'样例里有两张同名照片，都是“闭幕式”，拍摄人不同。'};
 assert.deepEqual(visibleCards(a,old),['closing']);
 assert.deepEqual(visibleCards(a,{text:'好，刚才那条先放下。表头有“到场”和“签到”两列。有人到场却没签，两个数对不上。'}),['sign']);
 assert.equal(visibleCards(runFor('refund'),old).length,0);
 const r=say(start('interview',1,'standard'),'看空白签到表',['sign']);
 assert.equal(r.episode.first,1);
 assert.deepEqual(cards(say(r,'再发下照片样例')),['closing']);
});
test('free recruitment | forwarded image, cropped copies, rehearsal, inline writing brief and actual documents',()=>{
 let r=say(runFor('learning'),'把群里转的那张图发我',['poster']);
 r=say(r,'图片没看到，重发',['poster']);
 r=say(r,'我想核对照片说明',['rehearsal']);
 r=say(r,'看看彩排照片',['rehearsal']);
 r=say(r,'看一下校运会的素材');
 assert.ok(last(r).text.includes(briefTitle));
 r=say(r,'那报名链接呢');
 assert.ok(last(r).text.includes(briefTitle));
 r=say(r,'岗位说明和办理附件再发我一次',['posting','attachment']);
 assert.ok(!r.logs.some(l=>l.action==='attachment'||l.action==='posting'));
 assert.deepEqual(authoredCards('learning','又有人发了张一样的图，说是另一个班群的。'),['copies']);
});
test('actual work and formal documents require their story steps',()=>{
 let r=runFor('interview');
 assert.equal(visibleCards(r,{text:'书面条件确认单'}).length,0);
 const terms=jobStoryResponse(r,'请给我书面报酬和结算说明');
 assert.equal(terms.reply.split('按实际工时').length,2);
 assert.match(terms.reply,/32 元.*每月 10 日/);
 r={...r,storySteps:terms.steps};
 assert.deepEqual(visibleCards(r,{text:terms.reply}),['terms']);
 assert.ok(!cards(say(r,'看看正式资料包')).includes('pack'));
 r=advanceJobEvent({...r,storySteps:['terms','schedule','confirmedTerms']},'workPackage');
 assert.deepEqual(materialTurn(r,'看看资料包').materials,['pack']);
 assert.ok(!materialTurn(r,'看看补发的资料核对通知')?.materials);
 r=advanceJobEvent(r,'taskUpdate');
 assert.deepEqual(materialTurn(r,'把补发的资料核对通知发给我').materials,['dates']);
 const paused={...r,storySteps:['terms','scheduleChanged']};
 assert.deepEqual(visibleCards(paused,{text:'',materials:['pack','dates']}),[]);
});
test('trade | buyer attachments do not mutate seller evidence, book state, order or handover',()=>{
 let d=say(runFor('delivery'),'把付款截图发给我看看',['receipt']);
 d=say(d,'我没看到，再发一次',['receipt']);
 d=say(d,'课程书单发我',['syllabus']);
 d=say(d,'这学期的书单呢？',['syllabus']);
 assert.match(last(d).text,/没有.*新书单/);
 d=say(d,'把书单和付款截图都发我看看',['syllabus','receipt']);
 d=say(d,'把书的照片发我看看',['contents']);
 assert.match(last(d).text,/没有.*实拍图/);
 assert.ok(!d.screenshotViewed&&!d.orderViewed&&!d.meetingPlan&&d.payment==='unpaid');
});
test('refund | notification, ambiguous credit and actual code stay separate',()=>{
 let r=say(runFor('refund'),'把取消通知发我看看',['cancel']);
 const refused=say(r,'给我看看退款成功的截图',[]);
 assert.match(last(refused).text,/没收到退款.*取消通知/);
 assert.doesNotMatch(last(refused).text,/没发过/);
 assert.ok(!materialTurn(r,'把收款码发我看看'));
 assert.ok(!materialTurn(r,'把同额入账通知发我看看'));
 r.messages.push({id:crypto.randomUUID(),role:'buyer',text:'这是收款信息。',refundCode:true});
 r=say(r,'收款码再发我一次',['code']);
 assert.equal(r.messages.filter(m=>m.refundCode).length,1);
 assert.ok(!r.afterSaleViewed&&!r.screenshotViewed);
});
test('refusal, reports, hypothetical, cross-scene material ids and generated phantom attachments are blocked',()=>{
 for(const q of ['如果我看签到表呢','别给我看照片','不要发签到表','她说看照片样例','我没说要看签到表','我不想看照片','给我看看授权书','把你的个人照片发我','你先给我打钱']){
  assert.ok(!materialTurn(runFor('interview'),q),q);
 }
 for(const malformed of [['receipt'],['closing','closing'],['__proto__'],['https://example.invalid'],[]]){
  assert.equal(validMaterials(malformed,'interview'),false);
 }
 for(const text of ['给你看一下照片，图片如下。','签到表在下面。','两张照片我放这儿了，点开看。','我可以给你发照片。','我稍后贴出来一份书单。','请查收这份确认单。'])assert.ok(unsupportedDelivery(text),text);
});
test('review and cards use local images and consistent example data',()=>{
 assert.equal(present,4);assert.equal(signed,3);
 assert.equal(attendance.filter(row=>row[2]==='未签').length,present-signed);
 const files=[...photoFiles.map(p=>p.file),'rehearsal'].map(s=>'public/documents/'+s+'.webp');
 for(const path of files){
  assert.ok(existsSync(path));assert.equal(readFileSync(path).toString('ascii',8,12),'WEBP');
 }
 assert.notDeepEqual(readFileSync(files[0]),readFileSync(files[1]));
});
