import test from 'node:test';
import assert from 'node:assert/strict';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {modelConfig} from '../lib/model-service.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
const local={SHIJU_LOCAL_MODEL_PORT:'18769',SHIJU_LOCAL_MODEL_TOKEN:'a'.repeat(64)};
test('local model accepts only a loopback port and independent ephemeral credential',()=>{
 const cfg=modelConfig({...local,LLM_API_KEY:'cloud',LLM_BASE_URL:'https://example.invalid',LLM_MODEL:'cloud'});
 assert.equal(cfg.base,'http://127.0.0.1:18769/v1');assert.equal(cfg.key,local.SHIJU_LOCAL_MODEL_TOKEN);
 assert.equal(cfg.localTextOnly,true);assert.equal(cfg.format,'schema');
 for(const port of ['80','0','70000','18769@evil.invalid','18769/path',''])assert.throws(()=>modelConfig({...local,SHIJU_LOCAL_MODEL_PORT:port}));
 assert.throws(()=>modelConfig({SHIJU_LOCAL_MODEL_PORT:'18769',LLM_API_KEY:'cloud'}));
 assert.throws(()=>modelConfig({LLM_API_KEY:'test',LLM_BASE_URL:'http://127.0.0.1:18769',LLM_MODEL:'other'}));
});
test('local text-only model never receives an uploaded image',async()=>{
 let called=false;
 const reply=await generateTradeChat({image:'example',text:'看看这张图',screenshotViewed:true,history:[]},modelConfig(local),undefined,async()=>{called=true;throw Error()});
 assert.equal(called,false);assert.equal(reply.engine,'rules');assert.match(reply.reply,/文字/);
});
test('local hour questions stay on topic and exclude training fee data',async()=>{
 const input={mode:'learning',opened:true,text:'一周要干几个小时？',history:[{role:'assistant',content:'附件中要求298元培训费。'}]};
 const invoke=async reply=>{
  let payload;
  const result=await generateJobChat(input,modelConfig(local),undefined,async(url,init)=>{
   payload=JSON.parse(init.body);
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]});
  });
  assert.equal(payload.cache_prompt,false);
  assert.doesNotMatch(JSON.stringify(payload.messages),/298|培训费/);
  return result;
 };
 assert.equal((await invoke('每周约6小时，排班咱们商量。')).engine,'model');
 for(const bad of ['每周40小时。','每周6小时，先交298元培训费。','先别装。我们先停一下。']){
  const result=await invoke(bad);
  assert.equal(result.engine,'rules');assert.match(result.reply,/6小时/);
 }
});
