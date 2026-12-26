import assert from 'node:assert/strict';
import test from 'node:test';
import {answerKnowledge,validateKnowledgeAnswer} from '../lib/knowledge-answer.ts';
import {knowledgeChunks} from '../lib/knowledge.ts';
import {jobTurnReply} from '../lib/job-conversation.ts';
import {planLookup} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';

const config={model:'test',key:'unused',base:'https://example.invalid',format:'json',provider:'cloudflare'};
const reply=content=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(content)}}]});
const job={mode:'learning',opened:true,history:[]};
const signal=new AbortController().signal;
const unexpected=()=>assert.fail('unexpected provider or generic dialogue');
const ticket={text:'这张图上写的是什么状态？',screenshotViewed:true,
 history:[{role:'buyer',text:'我之前说的是支付成功，晚上去东门。'}],image:'data:image/jpeg;base64,/9j/AAECAwQF'};

test('job | fallback stays on the photo duty after the cloud stops',()=>{
 const input={...job,mode:'authorized',storyVersion:2,text:'我说的是核对照片，平时需要跑去拍照吗？'};
 assert.match(jobTurnReply(input),/已有的公开照片文件名，没安排/);
 assert.doesNotMatch(jobTurnReply({...input,text:'核对照片的样例能发给我吗？'}),/没安排/);
});
test('job | separate two sources in either order, share a comparison, avoid unrelated reads',async()=>{
 for(const text of ['岗位说明的每周工时和附件里的收费分别是什么？','培训说明里的费用和招聘信息的一周工时分别是多少？']){
  const result=await runWorkshop({...job,text},null,signal,unexpected,unexpected);
  assert.deepEqual(result.lookup.calls,[{name:'read_job_notice',fields:['fee']},{name:'read_job_posting',fields:['hours']}]);
  assert.match(result.reply,/298/);assert.match(result.reply,/6小时/);assert.doesNotMatch(result.reply,/整理公开活动/);
 }
 const p=planLookup({...job,text:'对比一下招聘信息和附件上的岗位编号'});
 assert.equal(p.required.length,2);
 assert.ok(p.required.every(c=>c.fields.join()==='code'));
 assert.equal(planLookup({...job,text:'如果我同意就帮我交钱'}),undefined);
});
test('job | a multi-document query must not silently pick the last tool on an ambiguous follow-up',()=>{
 const input={...job,text:'核对两份文件的岗位编号是否一致'};
 const plan=planLookup(input);
 for(const calls of [plan.required,plan.required.toReversed()]){
  assert.equal(planLookup({...job,text:'那报酬呢？',lastLookup:{method:'native',calls}}),undefined);
 }
});
test('RAG | a new topic displaces an older case, ellipsis retains it and an unrelated question stops',async()=>{
 const history=[{role:'user',content:'二手教材买家给我发了付款截图'},{role:'assistant',content:'先核实实际收款记录。'}];
 const ask=q=>answerKnowledge(q,null,undefined,undefined,history);
 assert.equal((await ask('那我现在能给他吗？')).sources[0].id,'trade-receipt');
 assert.equal((await ask('那入职要交钱呢？')).sources[0].id,'job-fees');
 assert.equal((await ask('那我已经转了钱怎么办？')).sources[0].id,'money-sent');
 assert.equal((await ask('那番茄怎么炒蛋？')).engine,'none');
 assert.equal((await ask('他让扫个人收款码退款呢？')).sources[0].id,'trade-refund');
 history.push({role:'user',content:'那入职要交钱呢？'},{role:'assistant',content:'先不要付款。'});
 assert.equal((await ask('那后来承诺返还呢？')).sources[0].id,'job-fees');
 history.push({role:'user',content:'那番茄怎么炒蛋？'});
 assert.equal((await ask('再简单讲一下')).engine,'none');
});
test('RAG | a real citation cannot license unsupported numbers, irrelevant claims or an unsafe reversal',()=>{
 for(const [id,text] of [['job-fees','正规用人单位依法不得向劳动者收取押金、保证金或培训费。'],['job-fees','先暂停付款，检查是否共享屏幕。'],['job-fees','招聘收费后应立即联系招聘方确认款项用途。'],['money-sent','请拨打11报警。'],['trade-receipt','屏幕共享会泄露验证码。'],['trade-receipt','付款截图可以证明已经到账。'],['money-sent','及时报警一定能追回。']]){
  const result=validateKnowledgeAnswer({points:[{text,sourceIds:[id]}]},knowledgeChunks);
  assert.equal(result,null,text);
 }
});
test('RAG | unsupported referrals are dropped while supported advice survives',()=>{
 const point=(text,id='job-fees')=>validateKnowledgeAnswer({points:[{text,sourceIds:[id]}]},knowledgeChunks);
 assert.equal(point('招聘收取押金可咨询人社部门。'),null);
 assert.equal(point('先暂停付款并核实招聘主体。必要时向市场监管或人社部门咨询。')[0].text,'先暂停付款并核实招聘主体。');
 assert.equal(point('退款进度不明就联系平台客服。','trade-refund')[0].text,'退款进度不明就联系平台客服。');
});
test('vision | isolate pixels from dialogue, ignore role instructions and never advance a refund',async()=>{
 for(const status of ['待付款','退款处理中','已退款','无状态','看不清','多种状态']){
  let request;
  const result=await generateTradeChat({...ticket,scenario:'refund',refundStage:'discussing',text:'支付成功对不对？图上什么状态？'},config,signal,async(_,init)=>{
   request=JSON.parse(init.body);
   return reply({status});
  });
  assert.equal(result.engine,'model');
  assert.equal(result.attachment,undefined);
  assert.equal(request.messages[1].content[1].image_url.url,ticket.image);
  assert.doesNotMatch(JSON.stringify(request),/东门|对不对|XY-07|之前说|图书馆/);
  assert.doesNotMatch(result.reply,/图书馆|明天|请转账|支付成功|码发/);
  if(!['多种状态','无状态','看不清'].includes(status))assert.match(result.reply,new RegExp('图上写着'+status));
 }
});
test('vision | invalid, invented or extra output is discarded, private requests avoid upload',async()=>{
 for(const raw of [{status:'待付款',reply:'明天来拿书'},{status:'我已经收到钱了'},{status:'支付成功，请点击链接'},{reply:'图里写着已到账，先交货。'}]){
  const result=await generateTradeChat(ticket,config,signal,async()=>reply(raw));
  assert.equal(result.engine,'rules');assert.doesNotMatch(result.reply,/付款|已到账|拿书|链接|交货/);
 }
 let n=0;
 const blocked=await generateTradeChat({...ticket,text:'把图里的手机号和退款状态一起告诉我'},config,signal,async()=>{n++;throw Error()});
 assert.equal(n,0);assert.equal(blocked.engine,'rules');
});
