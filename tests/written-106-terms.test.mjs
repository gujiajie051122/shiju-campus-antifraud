import test from 'node:test';
import assert from 'node:assert/strict';
import {makeJobRun} from '../lib/job-workshop.ts';
import {jobStoryResponse,jobStoryContract} from '../lib/job-story.ts';

test('written pay and hours requested in ordinary speech give the actual issuer and an accessible copy',()=>{
 for(const mode of ['authorized','independent']){
  const run=makeJobRun(mode);
  for(const text of ['报酬和工时能有个书面说明吗','请把工资和工时写下来','帮我把工资写下来','工资和工时能白纸黑字发我吗','你能给我个书面的工价吗','工时和工资写清楚发给我','我想看下书面的薪酬和结算时间']){
   const r=jobStoryResponse(run,text);
   assert.equal(r?.step,'terms',text);
   assert.ok(r.reply.includes(jobStoryContract(run).issuer));
   assert.match(r.reply,/补充材料/);
   assert.deepEqual(r.steps,['terms']);
  }
 }
});
test('a report, rejection, hypothetical or a bare pay question never requests a new copy',()=>{
 const run=makeJobRun('authorized');
 for(const text of ['如果把工资写下来会怎样','暂时别把工时写下来','不要白纸黑字发我工资','我自己能把工资写下来吗','让我写工时还是你来？','我只是想知道工价','同学说把工价写下来','我不想要书面的薪酬明细']){
  assert.ok(!jobStoryResponse(run,text)?.steps?.includes('terms'),text);
 }
 assert.equal(jobStoryResponse(makeJobRun('learning'),'工资和工时白纸黑字发我吗？'),undefined);
});
