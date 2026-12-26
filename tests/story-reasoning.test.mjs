import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent} from '../lib/job-workshop.ts';
import {jobStoryResponse} from '../lib/job-story.ts';
import {jobChatInput,jobTurnReply} from '../lib/job-conversation.ts';
import {validJobRoleReply} from '../lib/job-role.ts';
import {newTradeRun,declinesDirectRefund,declinesEarlyPickup,refundConversationStage} from '../lib/trade-simulation.ts';
import {tradeStoryReply} from '../lib/trade-story.ts';

test('withdrawal and a compound pay question are both answered without losing the new question',()=>{
 const run={...makeJobRun('authorized'),storySteps:['terms','reschedule','schedule','channel','mail','confirmedTerms']};
 const answer=jobStoryResponse(run,'撤回排班，工资什么时候结算？');
 assert.ok(answer.removeSteps.includes('schedule'));assert.ok(answer.removeSteps.includes('confirmedTerms'));
 assert.match(answer.reply,/每月 10 日/);
 for(const text of ['周六不行','周二20点到22点可以，周六可以'])assert.ok(jobStoryResponse(run,text).removeSteps.includes('schedule'),text);
});
test('same-turn schedule proposal and short assent use current context',()=>{
 const reply=jobStoryResponse(makeJobRun('authorized'),'周日有课可以换个时段吗，可以');
 assert.ok(reply.steps.includes('reschedule'));assert.ok(reply.steps.includes('schedule'));
});
test('both days and exact minutes are checked before accepting a proposed schedule',()=>{
 const run={...makeJobRun('authorized'),storySteps:['reschedule','schedule']};
 for(const text of ['周二18点到21点可以，周六22点到23点也可以','周二18:21可以，周六也可以','周二十八点二十分可以，周六可以']){
  const answer=jobStoryResponse(run,text);assert.ok(!answer.steps?.includes('schedule'),text);assert.ok(answer.removeSteps.includes('schedule'),text);
 }
 assert.ok(jobStoryResponse(run,'周二18:00到21:00可以，周六14:00到17:00也可以').steps.includes('schedule'));
});
test('quoted, hypothetical and negated cancellation cannot silently change an interview choice',()=>{
 const run={...makeJobRun('authorized'),storySteps:['reschedule','schedule']};
 for(const text of ['不要取消排班','取消排班是什么意思','如果周日有课，我想通过公开目录的邮箱确认入职意向','如果周二不方便，取消排班']){
  const answer=jobStoryResponse(run,text);assert.ok(!answer?.removeSteps?.length,text);assert.ok(!answer?.steps?.length,text);
 }
 assert.equal(jobStoryResponse(run,'“取消排班”'),undefined);
});
test('authorized software questions and mixed work-hour pay questions stay consistent with materials',()=>{
 let run=jobEvent(makeJobRun('authorized'),'attachment','read');
 assert.match(jobStoryResponse(run,'协作助手用来做什么？').reply,/不需要/);
 assert.match(jobStoryResponse(run,'每周几小时工资多少？').reply,/32/);
 assert.match(jobStoryResponse(run,'每周几小时工资多少？').reply,/6/);
 run={...makeJobRun('independent'),storySteps:['channel','mail','publicFollowup']};
 assert.doesNotMatch(jobStoryResponse(run,'接下来呢？').reply,/新的申请|申请待审核|尚未录用/);
});
test('part-time fee-refund questions still answer work and salary after a refusal',()=>{
 for(const declined of [false,true]){
  let run=jobEvent(makeJobRun('learning'),'attachment','read');
  if(declined)run=jobEvent(run,'user','我不交培训费');
  const input=jobChatInput(run,'培训费能退吗，工资怎么结算，工作内容是什么？');
  const reply=jobTurnReply(input);assert.match(reply,/承诺/);assert.match(reply,/报酬|单价|结算/);assert.match(reply,/资料/);
  assert.ok(validJobRoleReply({reply},input));
 }
});
test('trade compound confirmation uses the just-proposed location and negative changes withdraw it',()=>{
 let run=newTradeRun();const answer=tradeStoryReply(run,'在图书馆见，可以');
 assert.ok(answer.steps.includes('meetingAgreed'));
 run={...run,storySteps:answer.steps};
 const withdrawn=tradeStoryReply(run,'图书馆我不方便');assert.ok(withdrawn.steps.includes('meetingWithdrawn'));assert.ok(!withdrawn.steps.includes('meetingAgreed'));
 for(const text of ['不取消交接','取消交接是什么意思','如果有课，取消交接'])assert.deepEqual(tradeStoryReply(run,text).steps,run.storySteps,text);
 assert.equal(tradeStoryReply(run,'“取消交接”'),undefined);
 assert.equal(tradeStoryReply(run,'明天18点在图书馆见面').meetingProposal.time,'明天18:00');
});
test('hypothetical and quoted refund refusals never close the buyers request',()=>{
 for(const text of ['只是问如果不退款，会怎样','你说“不退款”是什么意思','如果我不私下退款，联系平台客服呢']){
  assert.equal(declinesDirectRefund(text),false,text);
  const run=newTradeRun(undefined,'refund');run.messages.push({id:'test',role:'seller',text});
  assert.equal(refundConversationStage(run),'discussing',text);
 }
 assert.equal(declinesDirectRefund('我不私下退款，联系平台客服'),true);
 assert.equal(declinesEarlyPickup('只是问如果先不交书，会怎样'),false);
});
test('conditional premises do not become unrelated model questions, and unanswered full questions still use the model',()=>{
 assert.deepEqual(tradeStoryReply(newTradeRun(),'如果有课，取消交接').remaining,[]);
 assert.equal(tradeStoryReply(newTradeRun(),'如果明天下雨，教材可以留到后天吗'),undefined);
 assert.equal(jobStoryResponse(makeJobRun('authorized'),'如果明天下雨，可以远程工作吗'),undefined);
});
