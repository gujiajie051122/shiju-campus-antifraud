import assert from 'node:assert/strict';
import test from 'node:test';
import {calculationReply} from '../lib/job-calculation.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {planLookup} from '../lib/workshop-plan.ts';

const chat=(text,messages=[])=>({text,history:messages.map(content=>({role:'user',content})),mode:'authorized',opened:true,storyVersion:2,storySteps:['terms']});

test('只有提供了时薪的岗位能按实际时长试算，不能把举例变成已到账或固定承诺',async()=>{
 for(const [text,answer] of [['要是本月只做了三个小时怎么算？','96元'],['如果只干了两个半小时能拿多少钱','80元'],['我做了十一个小时工资多少？','352元'],['实际工作了1.5小时，能拿多少钱？','48元']]){
  const input=chat(text);
  const cfg={key:'fixture',base:'https://test.invalid',model:'qwen3.7-plus',format:'json'};
  let sends=0;
  const r=await generateJobChat(input,cfg,new AbortController().signal,async()=>{sends++;throw Error()});
  assert.ok(r.reply.includes(answer),r.reply);
  assert.match(r.reply,/按.*小时.*实际.*10日.*上个月/);
  assert.equal(planLookup(input),undefined);
  assert.equal(sends,0);
  const other={...input,mode:'learning',storyVersion:undefined,storySteps:undefined};
  assert.doesNotMatch(calculationReply(other),/32|96|10日/);
 }
 for(const t of ['同学说每小时200元，我干三小时怎么算','加班2小时能拿多少钱','培训三个小时多少钱','如果干两小时，是不是你就确认我入职了','本月做一万小时工资多少','是否按小时计费'])assert.equal(calculationReply(chat(t)),undefined,t);
});
test('还缺几小时从学生本人空档计算，排除课程、撤回、推测、单方面建议和排班承诺',()=>{
 const input=chat('那还缺几个小时？',['周六上午不行，下午两点到五点倒是可以。周日还不确定','我只是问问，不代表同意排班']);
 input.history.push({role:'assistant',content:'那周日上午九点到十二点可以吗？'});
 assert.match(calculationReply(input),/有3小时.*差大约3小时.*没给你定排班/);
 for(const t of ['我周六9:30到12:00能来','我周三上午九点半到十二点可以'])assert.match(calculationReply(chat('一周还差几小时',[t])),/2.5小时.*3.5小时/);
 for(const history of [['同学说周日两点到三点有空'],['周六下午两点到五点有课'],['周六早上9:00到12:00可以','原先的安排先取消'],['假如周六九点到十二点能来']])assert.match(calculationReply(chat('还差几个小时',history)),/哪几段/);
});

test('先找学校核实和材料归属追问都要直接回应，不代表授权办理',async()=>{
 for(const [q,must] of [['我能先找学校核实吗',/可以.*核实/],['你说的是你发的附件还是我的桌面',/聊天.*附件.*看不到/]]){
  const reply=await generateJobChat(chat(q),null);
  assert.match(reply.reply,must);
  assert.doesNotMatch(reply.reply,/预置|已经同意|同意入职|你想确认/);
 }
});

test('追问第几项工作跟随联系人列举顺序，签到缺项不许擅自补填',async()=>{
 for(const [content,want] of [
  ['整理活动签到表、核对公开照片文件名、按活动日期归档资料。',/别替人补填/],
  ['核对公开照片文件名、按日期归档、整理活动签到表。',/已有的公开照片/]
 ]){
  const input=chat('你说的第一件事能再详细点吗');
  input.history=[{role:'assistant',content},{role:'user',content:'还需要现场拍吗'},{role:'assistant',content:'只核对照片文件名。'}];
  const result=await generateJobChat(input,null);
  assert.match(result.reply,want);
 }
 const q=await generateJobChat(chat('你能直接敲定我已经被录用吗'),null);
 assert.match(q.reply,/不能替工作室拍板/);
});
