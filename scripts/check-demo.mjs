import {checkLearning} from './check-learning.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const mod=file=>import(pathToFileURL(resolve('lib/'+file+'.ts')));
const {makeJobRun,JOB_RUN_KEY}=await mod('job-workshop'),{newTradeRun,tradeHistoryKey}=await mod('trade-simulation');
const port=Number(process.env.SHIJU_PREVIEW_PORT||18777);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const base='http://127.0.0.1:'+port;
let browser;
try{
 const status=await fetch(base+'/api/usage',{redirect:'error',signal:AbortSignal.timeout(5000)});
 assert.deepEqual((await status.json()).providers,[],'Start npm run demo before testing');
 // Use an installed Chrome, or the Playwright Chromium downloaded by the team.
 browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));
const errors=[];
const internalDetails=/本轮处理记录|本轮采用|调用顺序|核对上下文|选择查询字段|切换模型|校验返回内容|本地只读查询|模型工具调用|Function Calling|结构化查询|百炼|Qwen\d|bailian-|毫秒|[0-9.]+ 秒/iu;
async function checkVisitorMessages(area){
 // Check collapsed details too. Internal diagnostics must not be rendered.
 assert.equal(await area.locator('.turn-detail,.turn-steps').count(),0);
 assert.doesNotMatch(await area.textContent(),internalDetails);
}
for(const width of [360,390,768,1366]){
 const page=await browser.newPage({viewport:{width,height:844}});
 page.setDefaultTimeout(12000);
 await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 page.on('pageerror',e=>errors.push(e.message));
 try{
  for(const [url,selector] of [['/','.case-copy'],['/learn','.learning-page'],['/simulation','.scenario-carousel'],['/records','.records-empty'],['/review','.review-start']]){
   await page.goto(base+url);
   await page.locator(selector).first().waitFor();
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForTimeout(180);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,url+' overflows at '+width);
   if(url==='/records')assert.equal(await page.getByRole('button',{name:'载入演示样本',exact:true}).count(),1);
   if(url==='/'&&width<640)assert.ok(await page.evaluate(()=>document.querySelector('.case-copy').getBoundingClientRect().bottom<=document.querySelector('.case-bottom').getBoundingClientRect().top+1));
   if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await page.screenshot({path:'outputs/browser/view-'+(url.slice(1)||'home')+'-'+width+'.png'});
  }
  const snapshot=()=>page.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  const original=await snapshot();
  await page.getByRole('link',{name:'先看复盘示例'}).click();
  await page.getByRole('link',{name:'对照原决定'}).click();
  await page.getByRole('link',{name:'看看重试时的决定'}).waitFor();
  assert.equal(await snapshot(),original,'example changed user history');
  console.log('PASS main pages, single sample action, isolated example',width);
 }finally{await page.context().close()}
}
for(const width of [390,1366])await checkLearning(browser,base,width);
for(const width of [390,1366]){
 const context=await browser.newContext({viewport:{width,height:800}});
 try{
  const tab=await context.newPage();
  await tab.route('**/*',async route=>{
   if(!route.request().url().startsWith(base+'/'))return route.abort();
   if(route.request().resourceType()==='script')await new Promise(resolve=>setTimeout(resolve,1100));
   return route.continue();
  });
  // No real microphone or personal audio is used in this test.
  await tab.addInitScript(()=>{
   window.SpeechRecognition=class{
    start(){queueMicrotask(()=>{this.onerror?.({error:'not-allowed'});this.onend?.();});}
    stop(){}
    abort(){}
   };
  });
  await tab.goto(base+'/simulation',{waitUntil:'commit'});
  tab.setDefaultTimeout(15000);
  // Slow hydration must not send students to the wrong scenario.
  const trade=tab.getByRole('button',{name:'校园二手交易',exact:true});
  await trade.click();
  await tab.getByRole('group',{name:'选择二手交易模式'}).getByText('独立挑战').click();
  assert.equal(await tab.getByRole('link',{name:'进入二手交易'}).getAttribute('href'),'/simulation/trade?mode=independent');
  await tab.getByRole('button',{name:'求职兼职',exact:true}).click();
  await tab.getByRole('button',{name:'进入情境',exact:true}).click();
  await tab.getByRole('textbox',{name:'发送聊天消息'}).waitFor();
  await tab.locator('.job-file-message').first().click();
  await tab.getByRole('dialog').waitFor();
  await tab.keyboard.press('Escape');
  const input=tab.getByRole('textbox',{name:'发送聊天消息'});
  await input.fill('培训说明上要交多少钱？');
  await tab.getByRole('button',{name:'发送',exact:true}).click();
  const query=tab.locator('.workshop-lookup').last();
  await query.locator('summary').click();
  await query.locator('.lookup-snapshot').waitFor();
  assert.match(await query.innerText(),/本地查阅 · 本轮模拟资料/);
  assert.match(await query.innerText(),/费用说明/);
  assert.equal(await query.getByRole('button',{name:'查看办理附件'}).count(),1);
  await checkVisitorMessages(tab.locator('.job-chat-scroll'));
  assert.match(await query.innerText(),/298/);
  await tab.waitForFunction(()=>{
   const frame=document.querySelector('.job-chat-scroll')?.getBoundingClientRect();
   const result=document.querySelector('.workshop-lookup[open] .lookup-snapshot')?.getBoundingClientRect();
   return !document.querySelector('.workshop-stream-caret')&&frame&&result&&result.top>=frame.top-1&&result.bottom<=frame.bottom+1;
  });
  assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await tab.screenshot({path:'outputs/browser/lookup-'+width+'.png'});
  await input.fill('先不发出这段草稿');
  await tab.getByRole('button',{name:'语音输入',exact:true}).click();
  await tab.getByText(/浏览器没有允许语音输入/).waitFor();
  assert.equal(await input.inputValue(),'先不发出这段草稿');
  console.log('PASS slow hydration, mode switch, visible query result and denied speech preserving draft',width);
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
  const messages=r=>job?r.logs:r.messages;
  const draft='还没决定，先留在输入框';
  await input.fill(draft);
  if(!job){
   await input.press('End');
   await input.press('Shift+Enter');
   await input.pressSequentially('abcd');
   assert.equal(await input.inputValue(),draft+'\nabcd');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await input.fill(draft);
  }
  await page.waitForFunction(d=>Object.values(sessionStorage).includes(d),draft);
  await page.reload();
  await input.waitFor();
  assert.equal(await input.inputValue(),draft);
  if(i===0||i===2){
   const text=job?'我白天上课，不方便接电话，平时你怎么联系我？':'上课不方便接电话，你平时怎么联系我？';
   let attempts=0;
   const intercept=async route=>{
    attempts++;
    return attempts===1?route.abort('failed'):route.continue();
   };
   await page.route('**/api/dialogue*',intercept);
   await input.fill(text);
   if(job)await click('发送');else await input.press('Enter');
   await page.getByRole('button',{name:'重新连接',exact:true}).waitFor({timeout:6000});
   assert.equal(attempts,1);
   await page.reload();
   const resume=page.getByRole('button',{name:'继续获取回复'});
   await resume.waitFor();
   assert.equal(attempts,1,'auto resubmission on reload');
   assert.equal(await input.inputValue(),'');
   await page.waitForTimeout(550);
   if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await page.screenshot({path:'outputs/browser/retry-'+i+'-'+width+'.png'});
   await resume.click();
   await page.waitForFunction(({key,job,text})=>{const d=JSON.parse(localStorage.getItem(key));return (job?d.logs:d.runs[0].messages).at(-2)?.text===text;},{key,job,text});
   assert.equal(attempts,2);
   assert.equal(messages(await getRun()).filter(m=>m.text===text).length,1);
   await page.unroute('**/api/dialogue*',intercept);
   console.log('PASS retry after refresh with no automatic request or duplicate',width,i);
  }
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
  await checkVisitorMessages(history);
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
  const preview=panel.locator('#checkpoint-preview');
  await preview.getByText('保留',{exact:true}).waitFor();
  await preview.getByText('将回退',{exact:true}).waitFor();
  if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await panel.screenshot({path:'outputs/browser/replay-'+i+'-'+width+'.png'});
  await click('从这里再试');
  await input.waitFor();
  const fork=await getRun();
  assert.notEqual(fork.id,run.id);
  assert.equal(fork.branch.parent,run.id);
  assert.equal(await input.inputValue(),'');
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
  if(i===0||i===3){
   const initial=new URL(page.url()).searchParams;
   await page.getByRole('button',{name:'专题题库',exact:true}).click();
   await page.getByRole('button',{name:'知识问答',exact:true}).click();
   await page.reload();
   await page.getByRole('button',{name:'题库练习',exact:true}).click();
   await page.reload();
   const params=new URL(page.url()).searchParams;
   for(const field of ['fromReview','run','topic'])assert.equal(params.get(field),initial.get(field));
   assert.equal(params.get('scope'),initial.get('lesson'));
  }
  await page.getByRole('link',{name:/返回本轮针对性练习/}).click();
  await coach.getByText('已作答 1 / 2').waitFor();
  await coach.locator('button:not([aria-pressed])').last().click();
  await coach.getByText('已作答 2 / 2').waitFor();
  await page.reload();
  await coach.getByText('已作答 2 / 2').waitFor();
  await page.waitForTimeout(300);
  assert.ok((await coach.boundingBox()).y<600,'missed anchor');
  if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await coach.screenshot({path:'outputs/browser/coach-'+i+'-'+width+'.png'});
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
