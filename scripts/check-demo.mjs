import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const mod=file=>import(pathToFileURL(resolve('lib/'+file+'.ts')));
const {makeJobRun,JOB_RUN_KEY}=await mod('job-workshop'),{newTradeRun,tradeHistoryKey}=await mod('trade-simulation');
const base='http://127.0.0.1:18777';
let browser;
try{
 const status=await fetch(base+'/api/usage',{redirect:'error',signal:AbortSignal.timeout(5000)});
 assert.deepEqual((await status.json()).providers,[],'Start npm run demo before testing');
 browser=await chromium.launch({channel:'chrome',headless:true});
const errors=[];
for(const width of [390,1366]){
 const context=await browser.newContext({viewport:{width,height:800}});
 try{
  const tab=await context.newPage();
  await tab.route('**/*',async route=>{
   if(!route.request().url().startsWith(base+'/'))return route.abort();
   if(route.request().resourceType()==='script')await new Promise(resolve=>setTimeout(resolve,1100));
   return route.continue();
  });
  await tab.goto(base+'/simulation',{waitUntil:'commit'});
  await tab.locator('.scenario-ai-info summary').click();
  await tab.locator('.usage-panel').waitFor({timeout:10000});
  console.log('PASS early disclosure',width);
 }finally{await context.close()}
}
for(const width of [390,1366])for(const [i,run] of [makeJobRun('learning'),makeJobRun('authorized'),newTradeRun(),newTradeRun(undefined,'refund')].entries()){
 const job=i<2,ctx=await browser.newContext({viewport:{width,height:850}});
 const page=await ctx.newPage();page.setDefaultTimeout(15000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 const key=job?JOB_RUN_KEY:tradeHistoryKey;
 await page.addInitScript(({key,data})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data))},{key,data:job?run:{version:1,runs:[run]}});
 await page.goto(base+'/simulation'+(job?'':'/trade')+'?run='+run.id);
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 const input=page.getByRole('textbox',{name:job?'发送聊天消息':'给买家发消息',exact:true});
 const getRun=()=>page.evaluate(({key,job})=>{const d=JSON.parse(localStorage.getItem(key));return job?d:d.runs[0]},{key,job});
 const send=async text=>{
  await input.fill(text);
  await click('发送');
  await page.waitForFunction(({job,key,text})=>{const d=JSON.parse(localStorage.getItem(key));return (job?d.logs:d.runs[0].messages).at(-2)?.text===text;},{job,key,text});
 };
 const submit=async first=>{
  await click('作出决定');
  if(job){
   await page.locator('input[name="job-decision-action"][value="'+(first?'continue':'pause')+'"]').locator('..').click();
   if(i)await page.getByText('目前依据不足',{exact:true}).click();
   await click('确认并查看结果');
  }else{
   const action=i===2?(first?'deliver':'pause'):(first?'waitRefund':'contactSupport');
   await page.locator('input[name="trade-action"][value="'+action+'"]').locator('..').click();
   if(i===2)await page.getByText('目前依据不足',{exact:true}).click();
   await click('提交并查看复盘');
  }
 };
 const panel=page.getByRole('region',{name:'剧情结局对照'});
 try{
  const [a,b,c]=[
   ['我不交培训费','我先核实岗位来源再报名','难道我说看看就是答应交钱了？'],
   ['只走公开邮箱','等书面确认再决定','我随口一问就算同意排班了？'],
   ['书只交给你本人','先验书再交付','你的截图写支付成功，我订单却是待付款，怎么回事？'],
   ['我不私下转账','先问平台客服再决定','敢情取消成功就等于退款到账了？']
  ][i];
  for(const t of [a,b,c,'我一开始说的两件事还记得吗？'])await send(t);
  await page.reload();
  await send('只撤回第一条，另一条不变');
  assert.equal((await getRun()).promises.filter(p=>p.active).length,1);
  const history=page.locator(job?'.job-chat-scroll':'.trade-messages');
  await page.waitForTimeout(250);
  if(await history.evaluate(e=>e.scrollHeight>e.clientHeight+60)){
    await history.evaluate(e=>{e.scrollTop=0});
    await page.locator('.conversation-jump').waitFor();
    await page.locator('.conversation-jump').click();
    await page.waitForFunction(s=>{const el=document.querySelector(s);return el.scrollHeight-el.scrollTop-el.clientHeight<5;},job?'.job-chat-scroll':'.trade-messages');
    console.log('scroll PASS',width,i);
  }
  await submit(true);
  await panel.waitFor();
  const source=await getRun();
  assert.ok(source.decision);
  await page.reload();
  await panel.waitFor();
  const selected=panel.locator('select');
  const options=await selected.locator('option').allTextContents();
  const idx=options.findIndex(t=>t.includes(b));
  assert.ok(idx>0,options.join('|'));
  await selected.selectOption({index:idx});
  await click('从这里再试');
  await input.waitFor();
  const fork=await getRun();
  assert.notEqual(fork.id,run.id);
  assert.equal(fork.branch.parent,run.id);
  assert.equal(fork.promises.length,1);
  assert.equal(fork.decision,undefined);
  await page.reload();
  await send(b);await send('还记得我的条件吗？');
  await submit(false);
  await panel.getByText('两次选择的结果',{exact:true}).waitFor();
  await page.reload();
  await panel.getByText('两次选择的结果',{exact:true}).waitFor();
  assert.equal(await panel.locator('article').count(),2);
  const before=await page.evaluate(({key,id})=>JSON.parse(localStorage.getItem(key)).runs.find(x=>x.id===id),{key:job?'shiju.job-history.v1':tradeHistoryKey,id:run.id});
  assert.deepEqual(before,source);
  const coach=page.locator('#review-practice');
  await coach.waitFor();
  assert.match(await coach.innerText(),/同一案例的重试/);
  const picker=coach.locator('select');
  if(await picker.locator('option').count()>1)await picker.selectOption({index:1});
  await coach.locator('button:not([aria-pressed])').first().click();
  await coach.getByText('已作答 1 / 2').waitFor();
  await page.reload();
  await coach.getByText('已作答 1 / 2').waitFor();
  await coach.locator('a[href^="/learn"]').click();
  await page.getByRole('link',{name:/返回本轮针对性练习/}).click();
  await coach.getByText('已作答 1 / 2').waitFor();
  await coach.locator('button:not([aria-pressed])').last().click();
  await coach.getByText('已作答 2 / 2').waitFor();
  await page.reload();
  await coach.getByText('已作答 2 / 2').waitFor();
  await page.waitForTimeout(300);
  assert.ok((await coach.boundingBox()).y<600,'missed anchor');
  await coach.locator('a[href="#branch-replay"]').click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(i===3)assert.match(await panel.innerText(),/两次行动不同，最终结论相同/);
  await panel.locator('a').click();
  await panel.getByText('换个选择再试',{exact:true}).waitFor();
  console.log('PASS',width,i,options.length);
 }catch(e){console.log('FAIL',width,i,e.message,(await page.locator('body').innerText()).slice(-650));process.exitCode=1;break}
 finally{await ctx.close()}
}
assert.deepEqual(errors,[]);
}finally{await browser?.close();}
