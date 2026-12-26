import test from 'node:test';
import assert from 'node:assert/strict';
import {jobReviewInput,jobReviewBasis,matchesJobReviewBasis,parseJobReviewInput,jobReflectionContext} from '../lib/job-reflection.ts';
import {tradeReflectionContext,parseTradeReviewInput} from '../lib/trade-reflection.ts';
import {finishJob,jobEvent,makeJobRun} from '../lib/job-workshop.ts';
import {reportFactors,validateReasonFeedback,validateContextSelection} from '../lib/reflection-context.ts';
import {analyzeReflectionContext} from '../lib/reflection-answer.ts';
import {isReflectionRecord} from '../lib/reflection-types.ts';

function job(...messages){
 let run=jobEvent(makeJobRun('learning'),'attachment','仅本机保留的附件标记');
 for(const text of messages)run=jobEvent(jobEvent(run,'user',text),'actor','仅本机保留的回复');
 return jobReviewInput(finishJob(run,'pause','我想只看公开目录。'));
}
async function verify(input,context,id,track){
 const candidate=context.candidates.find(c=>c.id===id);
 assert.ok(candidate);
 assert.ok(candidate.evidenceIds.every(key=>context.evidence.some(e=>e.id===key)));
 assert.equal(context.training[0].id,track);
 assert.equal(context.training[0].focusId,id);
 const expected={focusIds:[id],factorId:'insufficient',trainingId:track};
 const result=await analyzeReflectionContext(input,context,{key:'offline',base:'https://model.invalid',model:'test',format:'json'},undefined,async (_,init)=>{
  assert.doesNotMatch(init.body,/仅本机保留|我要求先拿到发票|我只接受从工资里扣/);
  assert.ok(init.body.includes(id));
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(expected)}}]});
 });
 assert.deepEqual(result,{engine:'model',...expected});
 assert.ok(validateContextSelection(result,context));
 assert.ok(isReflectionRecord({basis:JSON.stringify(input),createdAt:new Date().toISOString(),selection:result,practice:[]}));
}

test('费用只保留用户最后一个有效条件，重演和撤回不会继承，旧摘要仍可用',async()=>{
 const a=job('我只接受从工资里扣'),b=job('我只接受从工资里扣','我要求先拿到发票');
 assert.equal(a.feeCondition,'deduct');
 assert.equal(b.feeCondition,'receipt');
 assert.equal(job('我要求先拿到发票','我撤回刚才的条件').feeCondition,undefined);
 assert.equal(job('能先拿到发票吗？').feeCondition,undefined);
 assert.equal(matchesJobReviewBasis(b,jobReviewBasis(a)),false);
 const legacy={...a};delete legacy.feeCondition;
 assert.ok(matchesJobReviewBasis(a,jobReviewBasis(legacy)));
 assert.equal(parseJobReviewInput({...b,mode:'authorized'}),null);
 assert.equal(parseJobReviewInput({...b,feeCondition:'constructor'}),null);
 for(const input of [a,b]){
  assert.deepEqual(parseJobReviewInput(input),input);
  const context=jobReflectionContext(input);
  await verify(input,context,'fee-condition','fee');
  assert.doesNotMatch(context.candidates[0].text,/仍有冲突/);
 }
});

test('资料分开处理与整体暂停分别保留，均不能当成实际工时',async()=>{
 for(const step of ['taskPartial','taskPaused']){
  const input=parseJobReviewInput({mode:'authorized',storyVersion:2,storySteps:['channel','mail','terms','reschedule','schedule','confirmedTerms','workPackage',step],
   actions:[{id:'a',action:'contact'},{id:'b',action:'directory'},{id:'c',action:'attachment'},{id:'d',action:'decision',decision:'continue'}]});
  assert.ok(input);
  const context=jobReflectionContext(input);
  await verify(input,context,'task-scope','process');
  assert.match(context.evidence.find(e=>e.id==='job-task-scope').text,step==='taskPartial'?/只整理/:/暂缓/);
  assert.match(context.candidates[0].text,/不能证明实际出勤/);
 }
});

test('同额流水须分清收付方向和更正，未打开订单时不能把自述升级为平台事实',async()=>{
 for(const scenario of ['delivery','refund'])for(const step of ['paymentTraceOpen','paymentTraceOther','paymentTraceMatched']){
  const input=parseTradeReviewInput({scenario,actions:[],storySteps:[step],decision:{action:scenario==='refund'?'waitRefund':'pause',finding:'unknown'}});
  assert.ok(input);
  const context=tradeReflectionContext(input);
  await verify(input,context,'payment-trace',scenario==='refund'?'channel':'receipt');
  assert.match(context.candidates[0].title,scenario==='refund'?/支出/:/进账/);
  assert.doesNotMatch(JSON.stringify(context),/本人订单显示「已付款」|本人订单显示「待付款」|售后记录显示「/);
 }
});

test('模型摘录必须对应认可的判断，不能把否定、引述、假设或被骗顾虑归为赶时间',()=>{
 const cite=(text,quote,focusId='job-pressure')=>validateReasonFeedback({focusId,quote},jobReflectionContext({...job(),selfReport:{id:'job-reason',text}}));
 for(const [text,quote] of [['我想只看公开目录。','公开目录'],['我只是担心被骗','担心被骗'],['我不怕错过名额','怕错过名额'],['他一直说怕错过机会','怕错过机会'],['他问“会怕错过名额吗”','怕错过名额'],['如果我担心错过怎么办','担心错过']]){
  assert.equal(cite(text,quote),undefined,text);
 }
 assert.deepEqual(reportFactors({id:'r',text:'买家说他担心错过名额'}),[]);
 assert.ok(cite('我怕错过面试机会','怕错过面试机会'));
 assert.ok(cite('我核对了公开目录','公开目录','job-exists'));
});
