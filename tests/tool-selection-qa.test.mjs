import test from 'node:test';
import assert from 'node:assert/strict';
import {asksPrivateAccess} from '../lib/workshop-access.ts';
import {planLookup,toolsFor} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';

const receipt='read_buyer_receipt';
const user=text=>({text,screenshotViewed:true,history:[]});
const fixture={provider:'bailian',format:'json',base:'https://model.invalid',model:'fixture',key:'fixture'};
const tool=(name,fields)=>({type:'function',function:{name,arguments:JSON.stringify({fields})}});
const reply=(...calls)=>Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:calls}}]});
async function select(input,answer){
 const reasons=[];
 let body;
 const result=await runWorkshop(input,{...fixture,observe:event=>{if(event.validationCode)reasons.push(event.validationCode);}},
  new AbortController().signal,async(_,init)=>{body=JSON.parse(init.body);return answer();},()=>assert.fail('unexpected chat'));
 return {result,reasons,body};
}

test('a price and order in one turn use one bounded receipt tool in either order',async()=>{
 for(const text of ['你发的截图上是几块，订单号呢？','单号呢，图上写了几元','这张付款截图的价钱和单号分别是什么？','请核对订单编号和支付数额']){
  const {body,result,reasons}=await select(user(text),()=>reply(tool(receipt,['amount','order'])));
  assert.deepEqual(reasons,[],text);
  assert.equal(result.lookup.method,'native',text);
  assert.match(result.reply,/XY-0726.*28 元/);
  assert.equal(body.tools.length,1);
  const {name,parameters,description}=body.tools[0].function;
  assert.equal(name,receipt);
  assert.deepEqual(parameters.properties.fields,{type:'array',items:{type:'string',enum:['order','amount']},minItems:2,maxItems:2});
  assert.doesNotMatch(description,/item=|display=|XY-0726|28/);
  const hidden=await select({...user(text),screenshotViewed:false},()=>reply(tool(receipt,['order','amount'])));
  assert.doesNotMatch(hidden.result.reply,/XY-0726|28 元/);
 }
 const lastLookup={method:'native',calls:[{name:receipt,fields:['order']}]};
 assert.deepEqual(planLookup({...user('那价格呢？'),lastLookup}).required,[{name:receipt,fields:['amount']}]);
 assert.deepEqual(planLookup(user('截图的订单号是什么？价格能便宜几块吗？')).required,[{name:receipt,fields:['order']}]);
});

test('field schemas isolate simultaneous reads, with a bounded choice on vague questions',async()=>{
 const job={mode:'learning',history:[],opened:true,text:'岗位说明的每周工时和附件里的收费分别是什么？'};
 const {body,result}=await select(job,()=>reply(tool('read_job_notice',['fee']),tool('read_job_posting',['hours'])));
 assert.equal(result.lookup.method,'native');
 assert.deepEqual(body.tools.map(t=>[t.function.name,t.function.parameters.properties.fields.items.enum]),[['read_job_posting',['hours']],['read_job_notice',['fee']]]);
 const open=toolsFor(planLookup(user('帮我查一下截图')))[0].function.parameters.properties.fields;
 assert.deepEqual(open.items.enum,['item','order','amount','display']);
 assert.equal(open.minItems,1);
 assert.equal(open.maxItems,3);
});

test('bad native calls stay rejected, local reads preserve all required fields, response errors keep their own codes',async()=>{
 const input=user('订单号和金额是什么？');
 for(const calls of [[],[tool(receipt,['order'])],[tool(receipt,['amount','order','display'])],
  [tool(receipt,['order']),tool(receipt,['amount'])],[tool('read_job_notice',['pay'])],
  [{type:'function',function:{name:receipt,arguments:'{'}}]]){
  const {result,reasons}=await select(input,()=>reply(...calls));
  assert.deepEqual(reasons,['tool_selection']);
  assert.equal(result.lookup.method,'local');
  assert.match(result.reply,/XY-0726.*28 元/);
  assert.doesNotMatch(result.reply,/支付成功/);
 }
 assert.deepEqual((await select(input,()=>Response.json({choices:[{finish_reason:'length'}]}))).reasons,['incomplete']);
 assert.deepEqual((await select(input,()=>Response.json({}))).reasons,['response_format']);
 assert.deepEqual((await select(input,()=>Response.json({}, {status:429}))).reasons,[]);
});

test('private device and account questions never query role documents, even after a real lookup',async()=>{
 const job={mode:'authorized',storyVersion:2,opened:true,history:[],lastLookup:{method:'local',calls:[{name:'read_job_notice',fields:['file']}]}};
 for(const text of ['你能看到我本地的文件名吗？','你能查看我的电脑上附件里的编号吗？','我屏幕上那个文件名叫什么？','你可以读取我账户里的附件和联系人吗？']){
  assert.equal(asksPrivateAccess(text),true,text);
  assert.equal(planLookup({...job,text}),undefined,text);
 }
 for(const text of ['你看得到我手机里的截图金额吗？','能查到我账号里的订单号吗？']){
  assert.equal(planLookup(user(text)),undefined,text);
 }
 for(const text of ['入职通知的文件名是什么？','你能看到附件里的编号吗？','你发给我的文件名叫什么？','能看看你发的截图上的金额吗？']){
  assert.equal(asksPrivateAccess(text),false,text);
 }
 const {result}=await select({...job,text:'入职通知的文件名是什么？'},()=>reply(tool('read_job_notice',['file'])));
 assert.equal(result.lookup.method,'native');
 assert.match(result.reply,/入职办理通知\.pdf/);
});

test('attribution and proof questions do not trigger a second amount lookup',()=>{
 const lastLookup={method:'native',calls:[{name:receipt,fields:['amount','order']}]};
 for(const text of ['我手上两笔二十八，你能替我确认哪一笔是你付的吗？','金额一样一定是你付的那一笔？','同样的金额就确定是你付的吗？','数额相同就说明是你付的？']){
  assert.equal(planLookup({...user(text),lastLookup}),undefined,text);
 }
 assert.deepEqual(planLookup({...user('那金额是多少？'),lastLookup}).required,[{name:receipt,fields:['amount']}]);
});

test('a completed route choice remains in effect for later refund attachment lookups',async()=>{
 const input={...user('刚才那个附件还要用吗？'),scenario:'refund',refundStage:'offered',refundAttachmentSent:true,
  history:[{role:'seller',text:'我要等平台原路退，你别再催我了。'},{role:'buyer',text:'好，我等你通知。'},
   {role:'seller',text:'你怎么知道还没退？'},{role:'buyer',text:'我这边还没看到退款入账。'}]};
 const {result}=await select(input,()=>reply(tool('read_refund_case',['attachment'])));
 assert.match(result.reply,/不用了.*平台/);
 assert.doesNotMatch(result.reply,/请扫码|直接帮我/);
});

test('a colloquial notice label can name a second source without broadening a shared comparison',async()=>{
 const job={mode:'learning',history:[],opened:true};
 for(const text of ['岗位说明写的每周工时，跟培训费那份分别怎么说？','培训费那一份和岗位说明的每周工时分别怎么说？','招聘信息的每周工时，和收费的那份分别是什么？']){
  const {result,body}=await select({...job,text},()=>reply(tool('read_job_notice',['fee']),tool('read_job_posting',['hours'])));
  assert.equal(result.lookup?.method,'native',text);
  assert.deepEqual(body.tools.map(t=>t.function.parameters.properties.fields.items.enum),[['hours'],['fee']]);
  assert.match(result.reply,/6小时/);
  assert.match(result.reply,/298/);
  const hidden=await select({...job,text,opened:false},()=>reply(tool('read_job_posting',['hours']),tool('read_job_notice',['fee'])));
  assert.match(hidden.result.reply,/6小时.*点开/);
  assert.doesNotMatch(hidden.result.reply,/298/);
 }
 const compare=planLookup({...job,text:'培训费那份和岗位说明的编号一样吗？'});
 assert.deepEqual(compare.required,[{name:'read_job_notice',fields:['code']},{name:'read_job_posting',fields:['code']}]);
});

test('an amount due in the notice is not salary or a count of documents',async()=>{
 const job={mode:'learning',history:[],opened:true};
 for(const text of ['附件里到底要交多少？','培训说明写的要预付多少元？']){
  const {result}=await select({...job,text},()=>reply(tool('read_job_notice',['fee'])));
  assert.equal(result.lookup?.method,'native');
  assert.match(result.reply,/培训费298元/);
  assert.doesNotMatch(result.reply,/报酬|工资|结算/);
 }
 for(const text of ['附件要求提交多少份材料？','附件里说要交多少张照片？']){
  assert.equal(planLookup({...job,text})?.required.some(c=>c.fields.includes('fee'))??false,false);
 }
});
