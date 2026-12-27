import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun} from '../lib/job-workshop.ts';
import {jobChatInput,jobTurnPlan,jobTurnReply} from '../lib/job-conversation.ts';
import {jobScheduleMismatch,validJobRoleReply} from '../lib/job-role.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {rejected,ledgerValidationCode} from '../lib/model-service.ts';
import {answerLocally} from '../lib/workshop-offline.ts';

const first='我周末只有周六下午有空，先问问具体做什么，还没答应接这个兼职。';
const input=(text,prior=[])=>({...jobChatInput(makeJobRun('learning'),text),
 history:prior.map(content=>({role:'user',content}))});
const accepted=(q,reply)=>validJobRoleReply({reply},q);

test('给出时段、只询问工作时，四份有效的职责答复不需要硬塞工时',()=>{
 const q=input(first);
 for(const reply of [
  '周六下午可以，具体排班还没定。主要工作是整理公开活动资料，辅助撰写校园活动文案。',
  '工作内容主要是整理公开活动资料，辅助撰写校园活动文案。周六下午这个时间目前还没敲定具体排班，只是先沟通意向。',
  '周六下午可以，具体时段还没定。工作内容主要是整理公开活动资料，辅助撰写校园活动文案。',
  '周六下午这个时间段可以协商，但具体排班还没定。工作主要是整理公开活动资料，辅助写校园活动文案。',
 ])assert.ok(accepted(q,reply),reply);
 const duties='工作主要是整理公开活动资料，辅助写校园活动文案。';
 for(const reply of [duties,'周六下午再说。',duties+'周日上午还没定。',duties+'周六下午直接来上班。',duties+'周六下午可以，哪几天没课？',duties+'周六下午，算你同意入职了。',duties+'周六下午可以，每周八小时。'])
  assert.equal(accepted(q,reply),false,reply);
 const hours=input('我周六下午有空，具体做什么，每周要做几个小时？');
 assert.equal(accepted(hours,duties+'周六下午还没定。'),false);
 assert.ok(accepted(hours,duties+'每周约6小时。星期六下午还没定。'));
});

test('岗位查询保留用户可用时段，结算时间与拆分工时各自答复',()=>{
 const q=input('我周六下午有空，但还没答应。主要做什么，每周工时是多少？');
 assert.match(answerLocally(q).text,/整理.*文案.*6小时.*周六下午.*不排班/s);
 const compare={...input('岗位说明的每周工时和附件里的收费分别是多少？',[first]),opened:true};
 assert.match(answerLocally(compare).text,/6小时/);
 assert.match(answerLocally(compare).text,/298/);
 assert.doesNotMatch(answerLocally(compare).text,/周六下午|有空|没课/);
 assert.match(jobTurnReply(input('林老师我周六下午有空，具体做什么？')),/周六下午/);
 const pay=input('工作报酬和结算时间都定了吗？',[first]);
 assert.deepEqual(jobTurnPlan(pay),['pay']);
 assert.doesNotMatch(jobTurnReply(pay),/周六|课表|哪天|排班/);
 const split=input('这六个小时可以自己分成两天做吗？',[first]);
 assert.deepEqual(jobTurnPlan(split),['time']);
 assert.match(jobTurnReply(split),/能不能分开做.*确认/);
 assert.equal(accepted(split,'可以，具体怎么分还没定。你周六下午有空吧？'),false);
 const recall=input('我刚才说的空闲时间你还记得吗？如果这段时间凑不满六个小时，你这边能怎么安排？',[first]);
 assert.equal(accepted(recall,'周六下午。每周约6小时，所以不存在凑不满的问题。'),false);
 assert.ok(accepted(recall,'记得，你说周六下午有空。每周约6小时，要是时间不够，我得先确认能不能分开做。'));
 const wait=input('我先核实，不报名，也不交钱。',[first]);
 assert.match(jobTurnReply(wait),/先核实.*不.*报名/);
});

test('只持久化固定的拦截类别，诊断不写入对话',()=>{
 const q=input(first),plan=jobTurnPlan(q);
 for(const [reply,code] of [
  ['你哪天有空？','repeat_time'],['周六下午直接来上班。','consent'],['周六下午还没定。','work_details'],
  ['周日上午还没定。整理资料和写文案。','wrong_time'],['周六下午。每周八小时，整理资料和写文案。','hours']
 ]){
  const events=[];
  rejected({observe:e=>events.push(e)},'job_dialogue',jobScheduleMismatch(q,reply,plan));
  assert.equal(ledgerValidationCode(events[0]),'job_dialogue_'+code);
  assert.ok(!JSON.stringify(events).includes(reply));
 }
 assert.equal(ledgerValidationCode({validationCode:'job_dialogue',reason:first}),'job_dialogue');
});

test('同时追问工资算法和结算时点时只解释一次工时核对',()=>{
 const result=jobStoryResponse(makeJobRun('authorized'),'工资是按天还是按小时算，什么时候结算上个月的？');
 assert.match(result.reply,/32.*小时.*10.*上月/);
 assert.equal(result.reply.match(/每次做完/g)?.length,1);
});
