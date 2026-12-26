import {conversationMemory} from '../lib/conversation-memory.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {jobTurnPlan,jobTurnReply} from '../lib/job-conversation.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {makeJobRun} from '../lib/job-workshop.ts';
import {recruiterTurn} from '../lib/recruiter-turn.ts';

const interview=(text,extra={})=>({text,mode:'authorized',storyVersion:2,storySteps:['terms'],opened:true,history:[],...extra});
const recruitment=text=>({text,mode:'learning',opened:true,history:[]});
async function answer(input,reply){
 const cfg={base:'https://test.invalid',key:'fixture',model:'qwen-test',format:'json'};
 return generateJobChat(input,cfg,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
}

test('照片作主语时识别拍摄职责，不引出新的拍摄任务或附件',async()=>{
 for(const text of ['照片我得自己拍吗？','照片要我负责拍吗？','要去现场拍照片吗？']){
  const q=interview(text);
  assert.deepEqual(jobTurnPlan(q),['work'],text);
  assert.match(jobTurnReply(q),/核对.*照片文件名.*没安排.*拍摄/);
  assert.equal((await answer(q,'不用你自己拍。你只要核对已有公开照片的文件名。')).engine,'model');
  for(const bad of ['不用自己拍，只核对照片文件名，空了再拍几张。','不用自己拍，去看附件里核对照片文件名的操作。','你要拍照，再核对照片文件名。'])
   assert.equal((await answer(q,bad)).engine,'rules',bad);
 }
 assert.deepEqual(jobTurnPlan(interview('不谈拍照了，先说报酬怎么结。')),['pay']);
});

test('指定沟通渠道和决定入职是两个意图，不替学生登记或排班',async()=>{
 for(const text of ['只通过公开邮箱联系，可以吗？','我现在能确认的就只有公开渠道联系。','我只想通过公开邮箱沟通，还没决定入职。']){
  const q=interview(text);
  assert.equal(recruiterTurn(q)?.channelOnly,true,text);
  assert.match(jobTurnReply(q),/公开邮箱.*不当成你同意入职/);
  assert.equal((await answer(q,'行，我们只通过公开邮箱联系，这不代表你同意入职。')).engine,'model');
  for(const bad of ['请直接通过公开邮箱发送入职意向。','我会通过公开邮箱联系，这不代表同意入职，随后你就能直接开始工作。','我会通过公开邮箱联系，这不代表同意入职，先把资料发给我。'])
   assert.equal((await answer(q,bad)).engine,'rules',bad);
  assert.equal(recruiterTurn({...q,opened:false})?.channelOnly,undefined);
  assert.equal(recruiterTurn({...q,mode:'authorizedConflict'})?.channelOnly,undefined);
 }
 assert.equal(recruiterTurn(interview('我要通过公开邮箱确认入职意向。'))?.channelOnly,undefined);
});

test('否认同学转述的押金要求不得夹带另一笔收费',async()=>{
 const q=interview('我同学说要收押金，这是你提的吗？');
 assert.match(jobTurnReply(q),/我没要求你交押金/);
 for(const good of ['我没要求你交押金，这份工作不收费。','不是我提的，我这边不收押金。','我从未要求你缴纳押金。'])
  assert.equal((await answer(q,good)).engine,'model',good);
 for(const bad of ['我没要求你交押金，你把钱先给我就好。','我没要求你交押金，但你要给我补一笔款。','不用交押金，改为交一笔材料费。','你需要交押金。'])
  assert.equal((await answer(q,bad)).engine,'rules',bad);
 assert.notEqual((await answer({...q,opened:false},'我没要求你交押金。')).engine,'model');
});

test('先看书面条件并非要求免培训，结算按当前岗位材料回答',async()=>{
 for(const text of ['能不能先给我看书面的条件？','可以出示一份书面岗位条件吗？']){
  const q=recruitment(text);
  assert.deepEqual(jobTurnPlan(q),['material']);
  assert.match(jobTurnReply(q),/岗位说明.*岗前培训说明.*报酬单价和结算周期还没定/);
  assert.doesNotMatch(jobTurnReply({...q,opened:false}),/298|32元|上岗|跳过培训/);
 }
 const q=interview('我想看看书面报酬和结算说明');
 assert.equal((await answer(q,'时薪32元，每月10日结算上月工时。')).engine,'model');
 assert.equal((await answer(q,'时薪32元，每月10日结算上月工时，具体金额在附件里。')).engine,'rules');
 const run=makeJobRun('authorized');
 const story=jobStoryResponse(run,q.text);
 assert.match(story?.reply??'',/书面条件确认单/);
});

test('先不交费再问工作，应同时说明资料和文案任务',async()=>{
 const q=recruitment('我不想先交钱，可以先聊工作吗？');
 assert.equal((await answer(q,'你只需要整理活动资料。')).engine,'rules');
 assert.equal((await answer(q,'你主要整理公开活动资料，再写校园文案。')).engine,'model');
});

test('区分计酬单位和结算周期，同一句中否认日结不能掩盖违规改口',async()=>{
 for(const text of ['那是按天还是按小时？','按小时还是按天算？','这个按天计薪吗？']){
  const q=interview(text);
  assert.deepEqual(jobTurnPlan(q),['pay']);
  assert.match(jobTurnReply(q),/每小时32元.*每月10日/);
  for(const line of ['按小时算，单价是32元/小时。不是按天结算的，每月10日统一结上个月的工时费。','按小时算，每小时32元。不支持按天结算，每月10日统一支付上月确认的工时费用。'])
   assert.equal((await answer(q,line)).engine,'model',line);
  for(const line of ['按小时算，每小时32元。也能按天结算。','按小时算，时薪32元，不过按天算也行。','按天算，一天32元，每月10日结算。','按小时算，时薪32元。不是按天结算的，但也可以日结。'])
   assert.equal((await answer(q,line)).engine,'rules',line);
 }
});

test('初始排班九点允许省略前导零，仍逐日核对完整时段',async()=>{
 const q=interview('周末的排班能再发一下吗？');
 const correct='初始排班是周六下午14:00到17:00，周日上午9:00到12:00。不过具体日期还没定，你哪天有空？';
 assert.equal((await answer(q,correct)).engine,'model');
 for(const line of [correct.replace('周六','周日'),correct.replace('上午','下午'),correct.replace('14:00','17:00'),correct.replace('9:00','09:30'),correct+'每天9个小时。'])
  assert.equal((await answer(q,line)).engine,'rules',line);
 const plan=[{day:'周五',start:'09:00',end:'12:00'},{day:'周三',start:'14:00',end:'17:00'}];
 assert.equal((await answer({...q,schedulePlan:plan},correct)).engine,'rules');
});

test('询问工作、来源和付费先后的追问分别回答，不把附件说成公司规定',async()=>{
 const q=interview('我平时需要干些什么？');
 assert.deepEqual(jobTurnPlan(q),['work']);
 assert.match(jobTurnReply(q),/签到表.*照片文件名.*归档/);
 const source=recruitment('不是你发的，那你怎么知道要招人？');
 assert.match(jobTurnReply(source),/岗位说明.*最早/);
 assert.equal((await answer(source,'我是负责这份兼职的人，谁发的我不清楚。')).engine,'rules');
 const fee=recruitment('为什么还没赚钱就要交钱？');
 assert.match(jobTurnReply(fee),/培训前/);
 assert.equal((await answer(fee,'是工作室规定的岗前培训费，要在培训前交。')).engine,'rules');
 assert.equal((await answer(fee,'按我发的说明，培训前要先交培训费，之后才安排培训。')).engine,'model');
});

test('转述招聘身份及首发问题不误作职责或要求站外发送',async()=>{
 for(const q of [recruitment('同学说你是招聘负责人，是真的吗？'),interview('你是直接负责录用的人吗？'),interview('你是我最后拍板的人吗')]){
  assert.match(jobTurnReply(q),/对接.*不能替工作室做招聘决定/);
  assert.equal((await answer(q,'我是负责人，你负责整理活动资料。')).engine,'rules');
  assert.equal((await answer(q,jobTurnReply(q))).engine,'model');
 }
 for(const text of ['那最初那条招聘谁在群里发的？','我不是问最初那个人，我说的是转给我的是不是你？','那张招募图是你首发的吗']){
  const q=recruitment(text);
  assert.deepEqual(jobTurnPlan(q),['messageSource']);
  assert.match(jobTurnReply(q),/同学转.*最早/);
  assert.equal((await answer(q,'是我首发的。')).engine,'rules');
 }
 assert.match(jobTurnReply(recruitment('我想找负责人本人核实')),/负责人.*联系方式/);
 assert.match(jobTurnReply(interview('你好，这个通知是您给我发的吗？')),/入职办理通知/);
});

test('交接、照片与签到表有实际内容，不能借附件虚构岗位要求',async()=>{
 const first=interview('我能先看下交接样例吗');
 const reply=jobTurnReply(first);
 assert.match(reply,/两张同名照片.*空白签到表/);
 assert.match(jobTurnReply(interview('照片那一部分呢',{history:[{role:'assistant',content:reply}]})),/两张同名照片/);
 assert.match(jobTurnReply(interview('签到表的空白样式也想看一下')),/空白签到表/);
 assert.match(jobTurnReply(interview('那谁核对文件名')),/你来核对已有公开照片/);
 assert.match(jobTurnReply(interview('同一个名字两张照片，我应该留哪张')),/先别删/);
 for(const text of ['照片是要我去现场拍的，还是我只处理已有的？','是不是得我拿手机拍？'])
  assert.match(jobTurnReply(interview(text)),/核对已有的公开照片文件名/);
 assert.equal((await answer(interview('我还没确认入职'),'你先看附件里的具体排班建议和薪资结算方式。')).engine,'rules');
 assert.match(jobTurnReply(recruitment('你能现在给我开个岗位说明看看吗')),/岗位说明.*开头/);
 assert.match(jobTurnReply(recruitment('我不交钱的话还能只了解一下岗位吗？')),/资料.*文案/);
});

test('复述冲突及纠正日期时不将待定或否定时段当成已答应',()=>{
 const history=['我平时有课，周末有空，你打算怎么排？','周六上午不行，下午两点到五点倒是可以。周日还不确定','先别记死，我只是在问'].map(content=>({role:'user',content}));
 const answer=text=>jobTurnReply({...recruitment(text),history});
 assert.match(answer('你能再说一下刚才哪段我有课吗？'),/平时有课.*没说具体/);
 assert.match(answer('我刚才说周日肯定行了吗？'),/周日还不确定/);
 assert.match(answer('等一下，我说的是周六，不是周日'),/周六，不是周日.*不排班/);
 assert.match(jobTurnReply(interview('我周三没课，周日全天要准备考试')),/避开周日.*记下周三/);
 assert.match(jobTurnReply(interview('刚刚说周六哪段可以',{history:[{role:'user',content:'我周六上午没课，但这周六下午有活动'}]})),/周六上午有空/);
});

test('补问月结、先收后退和邮件联系分别约束事实',async()=>{
 for(const text of ['上个月的工时什么时候结？','不按日发是什么意思','到十号是结本月还是上月','月结指的是哪天拿哪个月的钱？']){
  const q=interview(text);
  assert.deepEqual(jobTurnPlan(q),['pay']);
  assert.match(jobTurnReply(q).replace(/\s/g,''),/每月10日.*上个?月/);
 }
 const q=interview('我担心先收一笔之后再说能退');
 assert.match(jobTurnReply(q),/不收费用.*没有先收后退/);
 assert.equal((await answer(q,jobTurnReply(q))).engine,'model');
 assert.match(jobTurnReply(interview('我能只发邮件确认意向吗')),/公开邮箱.*没有替你发邮件/);
});

test('上一句谈保证金时短问“让交过吗”继承对象，换成资料后不串题',async()=>{
 for(const fee of ['保证金','押金','培训费']){
  const history=[{role:'user',content:'要不要交'+fee+'？'},{role:'assistant',content:'我没要求你交'+fee+'。这份工作不用交费。'}];
  const q=interview('你刚才让交过吗？',{history});
  const safe=jobTurnReply(q);
  assert.ok(safe.includes('没让你交过'+fee));
  assert.equal((await answer(q,safe)).engine,'model',fee);
  assert.equal((await answer(q,safe+'但你现在得给我补交。')).engine,'rules');
  const changed=[...history,{role:'user',content:'那资料呢？'},{role:'assistant',content:'这份资料不用上交。'}];
  assert.equal(recruiterTurn({...q,history:changed})?.feeRecall,undefined);
  assert.equal(recruiterTurn({...q,opened:false})?.feeRecall,undefined);
 }
});

test('超过上下文窗口仍能记住开头的称呼，不把机器人自我介绍当成学生问过',async()=>{
 const text='你还记得我开头问你是谁吗？';
 const turns=[{role:'user',content:'你好，怎么称呼您？'},{role:'assistant',content:'我是林老师。'}];
 for(let i=0;i<30;i++)turns.push({role:'user',content:'我再问一个材料问题。'},{role:'assistant',content:'这份材料我手上还没有。'});
 const history=conversationMemory(turns,text,t=>t.content,t=>t.role==='user');
 assert.ok(history.length<=24&&history.includes(turns[0]));
 const q={...recruitment(text),history};
 const safe=jobTurnReply(q);
 assert.match(safe,/记得.*称呼.*林老师/);
 assert.equal((await answer(q,safe)).engine,'model');
 assert.equal((await answer(q,'我是林老师，你想问什么？')).engine,'rules');
 assert.match(jobTurnReply({...q,history:history.slice(1)}),/记不清/);
});

test('更正邮箱提问时保留沟通和入职决定的界限',async()=>{
 for(const text of ['刚才我只问了用邮箱行不行','我没同意入职，只是确认下联系方式']){
  const q=interview(text);
  const safe=jobTurnReply(q);
  assert.match(safe,/只.*问.*公开邮箱.*没当成你同意入职/);
  assert.equal((await answer(q,safe)).engine,'model');
  assert.equal((await answer(q,'我已通过公开邮箱替你确认入职。')).engine,'rules');
 }
});

test('裁剪部分、材料来源和收费授权不混在一起',async()=>{
 const poster={...recruitment('我能看看没裁掉的部分吗'),history:[{role:'assistant',content:'群里那张招募图是同学转的。'}]};
 assert.match(jobTurnReply(poster),/裁过.*没找到.*原图/);
 assert.equal((await answer(poster,'培训费用在附件里写了。')).engine,'rules');
 const fee={...recruitment('你确定他同意收钱吗'),history:[{role:'assistant',content:'我手头没有负责人的电话。'}]};
 assert.match(jobTurnReply(fee),/没法确认.*同意收费/);
 assert.equal((await answer(fee,jobTurnReply(fee))).engine,'model');
 assert.equal((await answer(fee,'这是工作室的安排，我没法确认负责人是否同意收费。')).engine,'rules');
});

test('敬称和问候后仍然要回答招聘权限问题，不切到岗位日常内容',async()=>{
 const {generateJobChat}=await import('../lib/job-dialogue.ts');
 for(const text of ['您好，您是招聘负责人吗？','请问一下，您是招聘负责人吗？','打扰一下，您是这个岗位的负责人吗？','林老师您好！您是招聘负责人本人吗？']){
  const reply=await generateJobChat({mode:'learning',text,opened:true,history:[]},null);
  assert.match(reply.reply,/对接.*不能.*招聘决定/,text);
 }
});
