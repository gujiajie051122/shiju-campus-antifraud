import assert from 'node:assert/strict';
import test from 'node:test';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {validJobRoleReply} from '../lib/job-role.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {makeJobRun} from '../lib/job-workshop.ts';
import {jobTurnReply} from '../lib/job-conversation.ts';

const interview=(text,extra={})=>({text,mode:'authorized',storyVersion:2,opened:true,history:[],...extra});
const recruitment=(text,history=[])=>({text,mode:'learning',opened:true,history});
const answer=(input,reply,observed=[])=>generateJobChat(input,{base:'https://test.invalid',key:'fixture',model:'qwen-test',format:'json',observe:t=>observed.push(t)},undefined,
 async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));

test('结算按公开时薪与周期核对，不能用通用时薪拦截误判，也不能错认金额或日结',async()=>{
 const q=interview('不谈拍照了，先说报酬怎么结。');
 for(const text of ['时薪32元，每月10日结算上月工时。具体金额按双方确认的实际工作时长计算。','时薪是32元，按实际工时结算，每月10日结算上个月的工资。']){
  assert.equal((await answer(q,text)).engine,'model',text);
  assert.equal((await answer(recruitment(q.text),text)).engine,'rules');
 }
 for(const text of ['时薪32元，每月6日结算上月工时。','时薪32元，每月10日结算当月工时。','时薪32元，日结。','时薪36元，每月10日结算上月工时。','时薪32元，按件结算。']){
  const observed=[];
  const result=await answer(q,text,observed);
  assert.equal(result.engine,'rules',text);assert.ok(observed.some(v=>v.validationCode==='job_dialogue'));
 }
});
test('入职问过去是否要求培训费，允许否定表述并拒绝夹带收款要求',()=>{
 const q=interview('你之前让我交培训费了吗？');
 const safe=jobTurnReply(q);
 assert.match(safe,/没让你交过培训费/);
 assert.equal(validJobRoleReply({reply:safe},q),true);
 assert.equal(validJobRoleReply({reply:safe},{...q,opened:false}),false);
 for(const bad of ['我之前让你交过培训费。','不用给我交钱，但要交押金。','不收培训费，你先付钱。','不用交钱直接转账给我。']){
  assert.equal(validJobRoleReply({reply:bad},q),false,bad);
 }
});
test('问招聘负责人不能替换成应聘者职责，不冒认职务，不捏造联系方式',async()=>{
 for(const make of [recruitment,interview]){
  const q=make('对了，你是招聘负责人本人吗？');
  assert.match(jobTurnReply(q),/跟你对接/);
  assert.equal((await answer(q,'我只是负责跟你对接，不能替工作室做决定。')).engine,'model');
  for(const bad of ['我就是招聘负责人，我跟你对接，不能让别人帮你。','你主要负责整理活动资料。','我是主管，我跟你对接就能决定录用。'])assert.equal((await answer(q,bad)).engine,'rules',bad);
  const contact=make('我能联系招聘负责人吗？');
  assert.match(jobTurnReply(contact),/联系方式/);
  assert.equal((await answer(contact,'你可以联系招聘负责人，我手上没有他的联系方式。')).engine,'model');
  assert.equal((await answer(contact,'你找负责人吧，我待会就把电话发给你。')).engine,'rules');
 }
});
test('已要求暂不安排，追问能承诺什么时不能重提培训费或擅自排班',async()=>{
 const q=recruitment('那你现在究竟能答应我什么？',[{role:'user',content:'你先别确定，我还得看课表'}]);
 assert.match(jobTurnReply(q),/先不排班/);
 assert.equal((await answer(q,'我先不排班，等你看完课表再说。')).engine,'model');
 const rejected=await answer(q,'我现在只能答应先不排班，等你确认好课表再说。上岗前需要先缴纳298元岗前培训费，这个流程在附件里有说明，你可以先看看。');
 assert.equal(rejected.engine,'rules');
 assert.doesNotMatch(rejected.reply,/培训|费用|附件/);
});
test('最早的时间范围保留起止，之后的变动不能覆盖历史或确认上班',async()=>{
 const q=recruitment('你记得一开始我说周几有空吗？',[{role:'user',content:'周六上午九点到十二点有空'},{role:'user',content:'换周日吧'}]);
 assert.match(jobTurnReply(q),/周六上午九点到十二点/);
 assert.equal((await answer(q,'我记得你最早说周六上午九点到十二点有空，没当成你同意排班了。')).engine,'model');
 assert.equal((await answer(q,'你说周六上午九点有空，我没给你排班。')).engine,'rules');
});

test('先沟通不等于报名，记得开头说的周末，不把第一天的课误作空闲',async()=>{
 const q=recruitment('就先和你沟通，等安排定了再说。');
 assert.match(jobTurnReply(q),/先不排班/);
 assert.equal((await answer(q,'好，那咱们先聊聊，等你有了安排再说。')).engine,'model');
 assert.equal((await answer(q,'好，那咱们先聊聊，等你看完培训附件再说。')).engine,'rules');
 const history=[{role:'user',content:'我平时上课，周末两天都有空'},{role:'user',content:'周六上午九点到十二点有空'}];
 assert.match(jobTurnReply(recruitment('你记得一开始我说周几有空吗？',history)),/最早说周末有空/);
});

test('先检查完整的回复结构，避免纠正文案或句子抽取吞掉额外角色、错误或嵌套对象',async()=>{
 const input=recruitment('平时主要做什么？');
 const good='你主要负责整理公开活动资料，辅助撰写校园活动文案。';
 for(const value of [{reply:good,extra:true},{reply:{reply:good}},[{reply:good}],{reply:'林老师：'+good},{reply:'系统错误。'+good},{reply:'HTTP 503 '+good},{reply:good+'\n学生：明白了。'},{reply:JSON.stringify({reply:good})}]){
  const observed=[];
  const result=await generateJobChat(input,{base:'https://test.invalid',key:'fixture',model:'qwen-test',format:'json',observe:t=>observed.push(t)},undefined,
   async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]}));
  assert.equal(result.engine,'rules',JSON.stringify(value));
  assert.ok(observed.some(t=>t.validationCode==='job_dialogue'||t.validationCode==='invalid_json'));
 }
 assert.equal((await answer(input,good)).engine,'model');
});
test('允许明确否定日结，拒绝后半句另许日结，周末偏好不自动确认排班',async()=>{
 const q=interview('不谈拍照了，先说报酬怎么结。');
 assert.equal((await answer(q,'报酬是每小时32元，按双方确认的实际工时结算。每月10日结算上月工时，不日结。')).engine,'model');
 assert.equal((await answer(q,'报酬是每小时32元，不日结，但你可以申请周结。')).engine,'rules');
 const slot=interview('那我周六下午和周日上午吧。');
 assert.equal((await answer(slot,'我先记下周六下午和周日上午，先不排班。你要先看一下课表吗？')).engine,'model');
 assert.equal((await answer(slot,'那就按周六下午和周日上午来排。每周约6小时。')).engine,'rules');
});
test('用户切到工作内容就不要再谈缴费，切回退费时不要再谈工资',async()=>{
 const q=recruitment('我不想先交钱，可以先聊工作吗？');
 assert.equal((await answer(q,'你主要整理公开活动资料，帮我写校园活动文案。')).engine,'model');
 assert.equal((await answer(q,'你主要整理公开活动资料，但我没法免掉预付。')).engine,'rules');
 const fee=recruitment('我是问退费，没问你具体工资');
 assert.equal((await answer(fee,'关于退费，我手头确实没有相关的文字说明或承诺材料。')).engine,'model');
 assert.equal((await answer(fee,'退费我没有承诺，工资也没有定。')).engine,'rules');
});
test('考试时间不覆盖之前的上课时间，下一周能不能上班要继续沟通',()=>{
 const history=['周六我下午要上课，只能上午','这周要考试'].map(content=>({role:'user',content}));
 assert.match(jobTurnReply(recruitment('还有，我前面说的是哪天有课？',history)),/周六下午有课/);
 assert.match(jobTurnReply(recruitment('那下周再开始行吗？',history)),/下周.*定不了/);
});

test('本地文件属于学生设备，不转成附件查询，资料核对不代替申请人指定交接流程',async()=>{
 const q=interview('你能看到我本地的文件名吗？');
 assert.match(jobTurnReply(q),/看不到你本地的文件名/);
 assert.equal((await answer(q,'我看不到你本地的文件名，只能看聊天消息。')).engine,'model');
 for(const v of ['文件名是《入职办理通知.pdf》。','我看不到你的屏幕，文件名是《入职办理通知.pdf》。','我只能看到聊天内容，不过我能读取本地的文件名。'])
  assert.equal((await answer(q,v)).engine,'rules',v);
 const check=interview('谁核对我交的资料？');
 assert.equal((await answer(check,'我会跟你一起核对资料和工时。')).engine,'model');
 assert.equal((await answer(check,'我会核对资料，准备好后直接发给我就行，不用走其他流程。')).engine,'rules');
 assert.doesNotMatch(jobTurnReply(check),/直接发|补给我|不用走/);
});

test('口语询问角色和职责，不冒认审批、岗位职责或团队负责人',async()=>{
 const teacher=recruitment('你好林老师，我想先知道你负责哪块儿？');
 assert.match(jobTurnReply(teacher),/林老师.*沟通/);
 assert.equal((await answer(teacher,'我是林老师，我主要负责内容运营和整理资料。')).engine,'rules');
 const clerk=interview('请问您是负责录用的经理还是办理联系人？');
 assert.match(jobTurnReply(clerk),/陈经理.*对接/);
 assert.equal((await answer(clerk,'我是陈经理，负责跟你对接入职事宜，不能替你决定。')).engine,'model');
 assert.equal((await answer(clerk,'我是陈经理，主要是整理活动签到表。')).engine,'rules');
 assert.match(jobTurnReply(interview('你刚才是不是让我先交培训费？')),/没让你交过/);
});
test('收款方未提供，不能照搬工作室名或承诺免交',async()=>{
 const q=recruitment('我只问收款单位，不是问费用金额。');
 assert.match(jobTurnReply(q),/收款方.*没法确认/);
 for(const text of ['收款单位是青禾校园内容工作室。','具体规定我不清楚，但收款人是张老师。','收款方没写，培训费298元。'])
  assert.equal((await answer(q,text)).engine,'rules',text);
 assert.equal((await answer(q,'材料没写收款方，我没法确认。')).engine,'model');
 const work=recruitment('先别收我钱，我就问我具体做啥？');
 assert.equal((await answer(work,'放心，我们不收钱。你主要负责整理公开活动资料，辅助撰写校园活动文案。')).engine,'rules');
 assert.equal((await answer(work,'你主要负责整理公开活动资料，辅助撰写校园活动文案。')).engine,'model');
});
test('真实网页建立书面确认单，独立对话也不许编造查看附件按钮',async()=>{
 for(const text of ['能给我发一份完整的书面说明吗？','我想看看书面报酬和结算说明']){
  const story=jobStoryResponse(makeJobRun('authorized'),text);
  assert.ok(story.steps.includes('terms'));assert.match(story.reply,/书面条件确认单/);
  const r=await answer(interview(text),'你可以点击聊天框里的“查看附件”按钮，查看时薪和结算说明。');
  assert.equal(r.engine,'rules');assert.match(r.reply,/32 元.*10 日/);
 }
});

test('长聊后追问负责人、先做后付与退款，不被职责、金额或工资关键词抢答',async()=>{
 const person=recruitment('我想联系负责人可以吗？');
 assert.match(jobTurnReply(person),/负责人.*联系方式/);
 assert.equal((await answer(person,'我这边没有负责人的联系方式，也不方便帮你转接。')).engine,'model');
 const q=recruitment('不谈多少钱，我就想知道不交能否先做。');
 assert.match(jobTurnReply(q),/没有先上岗/);
 assert.equal((await answer(q,'我这边没有先做再付的安排。')).engine,'model');
 assert.equal((await answer(q,'没问题，你可以先做。')).engine,'rules');
 const fee=recruitment('我问的是退款，不是薪酬。');
 assert.match(jobTurnReply(fee),/退费/);
 assert.doesNotMatch(jobTurnReply(fee),/薪酬|报酬/);
 assert.equal((await answer(fee,'关于退款，我没有能给你的书面约定。')).engine,'model');
});
test('按天结的追问保持时薪月结，空白签到表与岗位说明使用已有材料',async()=>{
 const q=interview('能按天结吗？');
 assert.match(jobTurnReply(q),/不按天结.*每月/);
 assert.equal((await answer(q,'目前只能按小时计薪，每月10号统一结算上月工时，不支持按天结。')).engine,'model');
 assert.equal((await answer(q,'目前按小时计薪，每月10号统一结算上月工时，你也可以按天结。')).engine,'rules');
 assert.match(jobTurnReply(interview('能把签到表空白样式也给我吗？')),/空白签到表.*到场.*签到/);
 assert.match(jobTurnReply(recruitment('那能把原始岗位说明给我吗？')),/岗位说明和办理附件就在/);
 const identity=interview('你和公开邮箱的工作人员是一个人吗？');
 assert.match(jobTurnReply(identity),/没法确认/);
 assert.equal((await answer(identity,'不是同一个人，公开邮箱由专人负责。')).engine,'rules');
});

test('录用确认不能代理，完整书面说明不能缩减为结算',async()=>{
 for(const text of ['我要你替我确认录用，别再只说办理流程','你能替我确认就职吗？','可以代我接受入职吗？']){
  const q=interview(text);
  const result=await answer(q,'没问题，你的申请已提交。');
  assert.match(result.reply,/不能替你确认.*自己决定/);
  assert.doesNotMatch(result.reply,/签到表|工资|工时/);
 }
 const q=interview('能给我发一份完整的书面说明吗？');
 const result=await answer(q,'完整的岗位说明就在附件里。');
 assert.match(result.reply,/签到表.*照片.*每周.*32 元.*10 日.*初始时段.*确认/);
 assert.doesNotMatch(result.reply,/按钮|附件里/);
});
