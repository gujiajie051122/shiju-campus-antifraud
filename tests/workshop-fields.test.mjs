import assert from 'node:assert/strict';
import test from 'node:test';
import {budgetPolicy} from '../lib/ai-budget.ts';
import {parseJobChat} from '../lib/job-dialogue.ts';
import {jobModes} from '../lib/job-workshop.ts';
import {createModelRouter} from '../lib/model-router.ts';
import {catalog,validTrace} from '../lib/workshop-catalog.ts';
import {planLookup,toolsFor,permits} from '../lib/workshop-plan.ts';
import {runWorkshop} from '../lib/workshop-workflow.ts';
import {sqliteD1} from './budget-sqlite.mjs';

const text='附件里的文件名、编号、工作内容、流程、费用、报酬和联系人分别是什么？';
const input={jobWorkshop:true,mode:'learning',opened:true,history:[],text};
const name='read_job_notice';
const fields=['file','code','duties','process','fee','pay','contact'];
const signal=new AbortController().signal;
const never=()=>assert.fail('unexpected ordinary chat or network call');
const read=(question,config=null,send=never)=>runWorkshop(question,config,signal,send,never);
const native=keys=>Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[
 {type:'function',function:{name,arguments:JSON.stringify({fields:keys})}}
]}}]});

test('notice | six or seven requested fields fit every supported story, remain bound to visibility and survive a follow-up',async()=>{
 for(const mode of jobModes){
  for(const version of mode==='learning'?[{}]:[{}, {storyVersion:2}]){
   for(const count of [6,7]){
    const body={...input,mode,...version,text:count===6?text.replace('文件名、',''):text};
    const question=parseJobChat(body);
    assert.ok(question);
    const plan=planLookup(question);
    assert.deepEqual(plan.required,[{name,fields:fields.slice(7-count)}]);
    const reply=await read(question);
    assert.equal(reply.lookup.method,'local');
    assert.equal(reply.lookup.calls.length,1);
    assert.ok(reply.reply.length<=480);
    assert.match(reply.reply,/编号.*联系人.*附件里写的/);
    assert.equal(reply.reply.includes('.pdf'),count===7);
    const next=parseJobChat({...body,text:'那费用呢？',lastLookup:reply.lookup});
    assert.deepEqual(planLookup(next).required,[{name,fields:['fee']}]);
   }
  }
 }
 const hidden=await read({...input,opened:false});
 assert.match(hidden.reply,/点开/);
 assert.doesNotMatch(hidden.reply,/298|QH-061/);
});

test('notice | native Plus to Flash switch preserves one seven-field call and exactly two reservations',async()=>{
 const {db,sql}=sqliteD1();
 const env={SHIJU_BAILIAN_ENABLED:'true',DASHSCOPE_API_KEY:'mock-only'};
 const models=[];
 const transport=async(_url,init)=>{
  const body=JSON.parse(init.body);
  models.push(body.model);
  assert.equal(body.tools.length,1);
  assert.equal(body.tools[0].function.parameters.properties.fields.maxItems,7);
  return models.length===1?Response.json({}, {status:429}):native(fields);
 };
 try{
  const result=await createModelRouter().run({db,userId:'fixture',policy:budgetPolicy({}),lookup:true,transport},
   'dialogue',signal,(config,send)=>read(input,config,send),false,env);
  assert.deepEqual(models,['qwen3.7-plus','qwen3.8-flash']);
  assert.equal(result.provider,'bailian-flash');
  assert.equal(result.lookup.method,'native');
  assert.equal(result.reply,(await read(input)).reply);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM ai_requests').get().n,2);
 }finally{sql.close();}
});

test('notice | structured schema matches the selected source and wrong fields still fall back locally',async()=>{
 const config={model:'mock',format:'schema',base:'https://example.invalid',key:'unused'};
 let limit;
 const result=await read(input,{...config,localTextOnly:true},async(_url,init)=>{
  const schema=JSON.parse(init.body).response_format.json_schema.schema;
  limit=schema.properties.calls.items.properties.fields.maxItems;
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({calls:[{name,fields}]})}}]});
 });
 assert.equal(limit,7);
 assert.equal(result.lookup.method,'structured');
 const plan=planLookup(input);
 for(const invalid of [fields.slice(0,6),[...fields,'fee'],[...fields.slice(0,6),'amount']]){
  assert.equal(permits(plan,{method:'native',calls:[{name,fields:invalid}]}),false);
  assert.equal((await read(input,config,async()=>native(invalid))).lookup.method,'local');
 }
 const tool='check_meeting';
 const spec=toolsFor({scope:'delivery',choices:[tool],openQuestion:false})[0].function;
 assert.equal(spec.parameters.properties.fields.maxItems,Object.keys(catalog[tool].fields).length);
 assert.equal(validTrace({method:'native',calls:[{name:tool,fields}]},'delivery'),false);
 const ambiguous=planLookup({...input,text:'帮我核对一下附件？'});
 assert.equal(ambiguous.openQuestion,true);
 assert.equal(toolsFor(ambiguous)[0].function.parameters.properties.fields.maxItems,3);
 assert.equal(permits(ambiguous,{method:'native',calls:[{name,fields}]}),false);
});
