import test from 'node:test';
import assert from 'node:assert/strict';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {jobTurnReply} from '../lib/job-conversation.ts';
const job=(text,users=[])=>({text,history:users.map(content=>({role:'user',content})),opened:true,mode:'learning'});
const interview=(text,users=[])=>({...job(text,users),mode:'authorized',storyVersion:2,storySteps:['terms']});
async function engine(input,reply){
 const cfg={model:'qwen-test',format:'json',base:'https://test.invalid',key:'fixture'};
 const result=await generateJobChat(input,cfg,undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
 return result.engine;
}

test('同学转发与首发不同，提到来源不等于要求发送文件',async()=>{
 for(const text of ['这岗位我在群里见过，是你亲自发的？','同学说是你在群里发的，原来的消息找得到吗？','我问的是谁首发的，不是你从哪知道的。']){
  const q=job(text);
  assert.match(jobTurnReply(q),/不是我发.*同学转.*最早/);
  for(const claim of ['我这边没有保存原始群消息的截图，只能确认是我发的。','是我在群里发的。'])assert.equal(await engine(q,claim),'rules');
 }
 const q=job('我不是问最初那个人，我说的是转给我的是不是你？');
 for(const s of ['转给你的不是我，是同学转的。','转给你的不是我。群里那张图是同学转的，不是我发的。'])assert.equal(await engine(q,s),'model');
 assert.equal(await engine(q,'转给你的不是我，是同学转的。首发人是我。'),'rules');
});

test('学生分次说明两个时段，接受相同时间的不同写法，不收录被撤回或错误的时间',async()=>{
 const h=['周六九点到十二点怎么样？','我周六下午要回家，别排那会','周日傍晚还有空'];
 const q=job('你再说下我哪几段可以',h);
 assert.match(jobTurnReply(q),/周六九点到十二点.*周日傍晚.*没定排班/);
 const answer='目前只记了周六上午9-12点，还有周日傍晚。周日傍晚具体是几点到几点？';
 assert.equal(await engine(q,answer),'model');
 for(const bad of [answer.replace('9-','8-'),answer.replace('上午','下午'),answer.replace('周六','周五'),answer.replaceAll('周日傍晚','周日中午'),answer+'已经给你排好班了。'])
  assert.equal(await engine(q,bad),'rules',bad);
 assert.doesNotMatch(jobTurnReply(job(q.text,[...h,'周日不行了'])),/周日傍晚/);
 const conflict=interview('我周三没课，周日全天要准备考试');
 const s='收到，那周日9点到12点的排班确实冲突了。周三你具体哪个时间段方便？我们可以看看能不能把部分工作调整到周三，或者重新协商其他时间。';
 assert.equal(await engine(conflict,s),'model');
 assert.equal(await engine(conflict,s.replace('9点','8点')),'rules');
});

test('先后选择、问能否与更改临时空档都不构成同意排班',async()=>{
 const h=['我平时上课，周末两天都有空','你问我哪天，周六方便','上午吧'];
 const q=job('我只能上午九点到十二点。',h);
 q.history.push({role:'assistant',content:'上午你能空出几个小时？'});
 assert.match(jobTurnReply(q),/周六上午九点到十二点/);
 const options=['周六九点到十二点有空，周日也许能来','周日还没准，别算上'];
 assert.match(jobTurnReply(job(options[0])),/周六九点到十二点.*周日还不确定/);
 assert.match(jobTurnReply(job('只算周六，目前还差多少',options)),/3小时.*差大约3小时/);
 assert.match(jobTurnReply(job('我课表改了，周六九点也不行了',options)),/把周六九点排除/);
 const temporary=job('不是说永久，就这一周',[...options,'先别记死，我只是在问']);
 assert.match(jobTurnReply(temporary),/这一周.*不定排班/);
 assert.equal(await engine(temporary,'那这一周就按你说的来安排，培训费先交。'),'rules');
 const consent=interview('我说了同意安排吗？',['我周六上午没课，但这周六下午有活动','刚刚说周六哪段可以']);
 assert.match(jobTurnReply(consent),/没有.*周六上午.*没当成你同意排班/);
 assert.doesNotMatch(jobTurnReply({...consent,storySteps:['schedule']}),/没当成你同意排班/);
});

test('工作室与学生的角色、录像要求、缺签、邮件和试写都不靠虚构附件推动', async()=>{
 assert.match(jobTurnReply(job('你好，您是做什么的？')),/林老师.*对接/);
 for(const text of ['是不是一定要拍视频','我能帮整理，不能去现场拍视频','得自己去录短视频吗']){
  const q=job(text);
  assert.match(jobTurnReply(q),/没要求你拍视频.*文案/);
  assert.equal(await engine(q,'不用拍视频。你只要在家整理资料和写文案。'),'rules');
 }
 assert.match(jobTurnReply(interview('那你怎么知道哪个人真的到了',['签了字吗？','你看得见我电脑里的原表不'])),/签.*分开记/);
 assert.match(jobTurnReply(interview('那你看得到我给公司发的邮件吗')),/看不到/);
 assert.match(jobTurnReply(job('能不能先看看写什么')),/接力赛/);
 assert.match(jobTurnReply(job('你确定他同意收钱吗',['我想找负责人本人核实','有他的电话吗'])),/没法确认负责人/);
});

test('时薪问题的追问继承前一例，两个假设独立计算，无时薪岗位不套用单价',()=>{
 const first='本月只做两小时半能拿多少钱',second='如果按四个小时呢';
 assert.match(jobTurnReply(interview(second,[first])),/4小时.*128元/);
 assert.match(jobTurnReply(interview('先把这两个算法分开给我看',[first,second,'我说的不是这月一共六个半小时啊'])),/2.5小时.*80元.*4小时.*128元.*不相加/);
 const early='这月只干了三个钟头，按你们的算法是多少钱';
 assert.match(jobTurnReply(interview(early)),/3小时.*96元/);
 assert.match(jobTurnReply(interview('我问的是后面那个数',[early,'要是干了五个小时呢'])),/5小时.*160元/);
 assert.doesNotMatch(jobTurnReply(job(second,[first])),/32元|128元/);
 assert.match(jobTurnReply(job('这类活计件还是计时')),/还没确定/);
 assert.match(jobTurnReply(job('刚才两个时间加起来能到六小时吗',['礼拜六上午十点到十二点可以抽出来，下午不行','礼拜天下午两点到六点也行'])),/有6小时.*没给你定排班/);
});

test('只接受按上一个月结算的完整举例，否认日结和额外收费不等于放行后续要求',async()=>{
 const q=interview('月结指的是哪天拿哪个月的钱？');
 const s='每月10日发放上一个自然月的工资。比如这个月是5月，那么5月10日结算的是4月整月的工时费用。';
 assert.equal(await engine(q,s),'model');
 for(const bad of [s.replace('4月','5月'),s.replace('4月','3月'),s.replace('5月10日','5月11日')])assert.equal(await engine(q,bad),'rules');
 const hourly=interview('不按日发是什么意思');
 assert.equal(await engine(hourly,'意思是不按天结算工资，而是按实际工时每小时32元计算，每月10日统一结算上月的工时费用。'),'model');
 assert.equal(await engine(hourly,'意思是不按天单独结算工资，而是按每小时32元计算实际工时，统一在每月10日结算上月的费用。'),'model');
 const deposit=interview('我同学说要收押金，这是你提的吗？');
 const deny='我没要求你交这笔钱，这份工作是不收费的。';
 assert.equal(await engine(deposit,deny),'model');
 for(const s of ['上班不需要交钱，工作不收费。','不用交钱，我这边没有要求你交这笔费用，工作是不收费的。'])assert.equal(await engine(interview('上班需要交钱吗'),s),'model');
 for(const s of ['不过必须补交材料费。','你先把钱给我。','换成先交押金。'])assert.equal(await engine(deposit,deny+s),'rules');
});

test('分轮说明星期和钟点后仍能核对时长，其他周待定不抹去本周',()=>{
 const h=['周末的话周六可以','我只能上午九点到十二点。','就这星期，其他周不一定','另外三个小时必须连在一起吗','我周日早上有课，下午可能得去图书馆'];
 for(const text of ['这周我明确能来的有几个钟头','还缺多少时间呢'])assert.match(jobTurnReply(job(text,h)),/有3小时.*差大约3小时/);
 const payment=interview('你本人之前有提过吗',['有人跟我说得先交保证金']);
 payment.history.push({role:'assistant',content:'我没要求你交保证金。这份工作不用交费。'});
 assert.match(jobTurnReply(payment),/提到保证金.*不用交/);
 assert.doesNotMatch(jobTurnReply(interview(payment.text,['有人跟我说得先交保证金','刚才的资料呢','你提过文件名吗'])),/提到保证金/);
 const first='本月如果做三小时呢，算一下',next='改成五小时的话多少钱',third='我没让你把两次的加起来';
 assert.match(jobTurnReply(interview(first)),/96元/);
 assert.match(jobTurnReply(interview(next,[first])),/160元/);
 assert.match(jobTurnReply(interview(third,[first,next])),/96元.*160元.*不相加/);
 assert.match(jobTurnReply(interview('那只有两个半钟头呢？',[first,next,third])),/2.5小时.*80元/);
});

test('否定日结后紧接定义或标点，仍独立核实后文金额和结算周期',async()=>{
 const q=interview('不按日发是什么意思');
 const original='不按日结是指工资不是每天发放，而是按实际工时计算（每小时32元），统一在每月10日结算上个月的工时费用。';
 for(const s of [original,original.replace('不按日结是指','“不按日结”就是说'),original.replace('不按日结是指','不按天结算：'),original.replace('不按日结是指','不按日结，意思是')])
  assert.equal(await engine(q,s),'model',s);
 for(const s of [original.replace('32元','34元'),original.replace('32元','320元'),original.replace('每月10日','每月11日'),original.replace('不是每天','每天'),original.replace('不按日结','不是不按日结'),original+'不过也支持日结。',original+'你还可以当天发工资。',original+'可以按天结算工资。',original+'要周结也行。'])
  assert.equal(await engine(q,s),'rules',s);
 assert.equal(await engine(job(q.text),original),'rules');
});
