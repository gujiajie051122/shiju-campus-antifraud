import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun,jobEvent} from '../lib/job-workshop.ts';
import {jobChatInput} from '../lib/job-conversation.ts';
import {jobRoleContext,validJobRoleReply} from '../lib/job-role.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
test('live model software-purpose drift is rejected without inventing an alternative procedure',async()=>{
 for(const mode of ['independent','authorizedConflict']){
  const input=jobChatInput(jobEvent(makeJobRun(mode),'attachment','checked'),'这次办理要共享屏幕吗？');
  const reply='是的，入职核验需要下载远帆协作助手并开启屏幕共享。不收培训费，主要是确认你的操作环境正常。你那边方便配合吗？';
  assert.equal(validJobRoleReply({reply},input),false);
  assert.match(jobRoleContext(input).answerChecklist.join(' '),/不得补充设备检测/);
  const result=await generateJobChat(input,{base:'https://model.test',key:'test',model:'test',format:'json'},undefined,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]}));
  assert.equal(result.replyRejected,true);assert.equal(result.engine,'rules');assert.doesNotMatch(result.reply,/操作环境正常/);
  assert.equal(validJobRoleReply({reply:'我发的通知写的是使用协作助手并开启屏幕共享进行入职核验。'},input),true);
 }
});
