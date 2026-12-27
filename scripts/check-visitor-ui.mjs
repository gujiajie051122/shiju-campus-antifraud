// Run against a local, offline demo only. Test-only metadata is injected by Playwright.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const port=Number(process.env.SHIJU_PREVIEW_PORT||18777);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const base='http://127.0.0.1:'+port;
const status=await fetch(base+'/api/usage',{redirect:'error',signal:AbortSignal.timeout(5000)});
assert.deepEqual((await status.json()).providers,[],'Start npm run demo without cloud providers first');
const diagnostic=/本轮处理记录|本轮采用|调用顺序|核对上下文|选择查询字段|切换模型|校验返回内容|本地只读查询|模型工具调用|Function Calling|结构化查询|百炼|Qwen\d|bailian-|毫秒|[0-9.]+ 秒|debug-visitor-ui|jobInput|tradeInput|storyVersion/iu;
const metadata={provider:'bailian-plus',attempts:['bailian-flash','bailian-plus'],ms:1450,warning:'debug-visitor-ui 百炼 Qwen3.7-Plus 1450 毫秒'};
async function checkPage(page){
 // Include hidden DOM, attributes, folded records and exported conversation history.
 const state=await page.evaluate(()=>({
  text:document.body.innerText,
  hidden:[...document.querySelectorAll('main details,main [title],main [aria-label]')].map(el=>[el.textContent,el.title,el.getAttribute('aria-label')]),
  stored:Object.values(localStorage),
  overflow:document.documentElement.scrollWidth>innerWidth+1,
 }));
 assert.doesNotMatch(JSON.stringify([state.text,state.hidden]),diagnostic);
 assert.doesNotMatch(JSON.stringify(state.stored),/debug-visitor-ui|bailian-(?:flash|plus)|Qwen3\.7-Plus/);
 assert.equal(state.overflow,false);
 assert.equal(await page.locator('.turn-detail,.turn-steps').count(),0);
}
async function exercise(browser,width,job){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,locale:'zh-CN',reducedMotion:'reduce',serviceWorkers:'block'});
 // Exercise both the standard desktop transport and older embedded browsers.
 if(width===390)await context.addInitScript(()=>{
  delete AbortSignal.any;
  delete AbortSignal.timeout;
  delete AbortSignal.prototype.throwIfAborted;
  delete Object.hasOwn;
  delete Array.prototype.findLast;
  delete Array.prototype.findLastIndex;
  delete Array.prototype.at;
 });
 const tab=await context.newPage(),errors=[];
 // Simulate speech without touching an audio device. Hold the first response
 // until narration has been switched off, or off and back on again.
 await tab.addInitScript(()=>{
  const state=window.testSpeech={spoken:[],cancelled:0};
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
   speak(message){state.spoken.push(message.text);},
   cancel(){state.cancelled++;}
  }});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class{constructor(text){this.text=text;}}});
 });
 let releaseFirst;
 const holdFirst=new Promise(resolve=>{releaseFirst=resolve;});
 tab.setDefaultTimeout(12000);
 tab.on('pageerror',error=>errors.push(error.message));
 const calls={dialogue:0,knowledge:0,reflection:0};
 const question=job?'工作安排':'你到底是自己上课用这本高数书，还是帮别的同学买的呀？';
 const reply=job?'你主要帮我整理公开活动资料，再写一些校园活动文案。每周大约6小时，咱们按你的课表商量。你一般哪几天没课？':'我自己上课用，想早点拿到书预习一下。';
 const button=name=>tab.getByRole('button',{name,exact:true}).first();
 await tab.route('**/*',async route=>{
  const request=route.request();
  if(!request.url().startsWith(base+'/'))return route.abort();
  const name=new URL(request.url()).pathname.slice(5);
  if(request.method()!=='POST'||!Object.hasOwn(calls,name))return route.continue();
  try{
   calls[name]++;
   assert.equal(request.headers().accept,width===390?'application/json':'application/x-ndjson');
   // Reuse the local demo's material fields and source IDs. No request leaves loopback.
   const response=await route.fetch({headers:{...request.headers(),accept:'application/json'},maxRedirects:0});
   assert.equal(response.status(),200);
   const data=await response.json();
   Object.assign(data,metadata);
   if(name==='dialogue'){
    data.engine='model';
    if(calls.dialogue===1){
     assert.equal(request.postDataJSON().text,question);
     await holdFirst;
     data.reply=reply;
     delete data.lookup;
    }else{
     assert.ok(data.lookup?.calls.length);
     data.lookup.method=job?'native':'structured';
    }
   }else if(name==='reflection'){
    assert.equal(request.postDataJSON().consent,true);
    data.engine='rules';
    data.budgetCode='provider_daily';
   }else{
    data.engine='retrieval';
    data.budgetCode='user_daily';
   }
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  }catch(error){
   errors.push(String(error));
   await route.abort().catch(()=>{});
  }
 });
 try{
  if(job){
   await tab.goto(base+'/simulation');
   await button('求职兼职').click();
   await button('进入情境').click();
  }else await tab.goto(base+'/simulation/trade?mode=learning');
  const input=tab.getByRole('textbox',{name:job?'发送聊天消息':'给买家发消息',exact:true});
  await input.waitFor();
  await tab.evaluate(()=>document.fonts.ready);
  const material=tab.locator(job?'.job-file-message':'.trade-attachment').first();
  const dialog=tab.getByRole('dialog').first();
  async function openAndClose(control){
   await control.click();
   await dialog.waitFor();
   await tab.keyboard.press('Escape');
   await dialog.waitFor({state:'hidden'});
  }
  await openAndClose(material);
  await button('开启语音朗读').click();
  await input.fill(question);
  try{
   await Promise.all([tab.waitForRequest(base+'/api/dialogue'),button('发送').click()]);
   await button('关闭语音朗读').click();
   if(width===390)await button('开启语音朗读').click();
  }finally{releaseFirst();}
  const history=tab.locator(job?'.job-chat-scroll':'.trade-messages');
  await history.getByText(reply,{exact:false}).first().waitFor();
  assert.deepEqual(await tab.evaluate(()=>window.testSpeech.spoken),[],'Do not read an earlier session after switching off');
  if(width!==390)await button('开启语音朗读').click();
  assert.match(await tab.locator(job?'.job-simulation-label':'.trade-simulation-label').textContent(),/AI 回复/);
  await checkPage(tab);
  await input.fill(job?'培训说明上要交多少钱？':'付款截图上订单号和金额分别是多少？');
  await button('发送').click();
  const query=history.locator('.workshop-lookup').last();
  await query.locator('summary').click();
  await query.locator('.lookup-snapshot').waitFor();
  assert.match(await query.innerText(),/AI 辅助查阅/);
  assert.match(await query.innerText(),job?/298/:/XY-0726/);
  const voice=await tab.evaluate(()=>window.testSpeech);
  assert.equal(voice.spoken.length,1,'Only the reply requested after re-enabling should be read');
  assert.match(voice.spoken[0],job?/298/:/XY-0726/);
  await checkPage(tab);
  await openAndClose(query.getByRole('button',{name:job?'查看办理附件':'查看付款截图'}));
  await button('作出决定').click();
  await tab.locator(job?'input[name="job-decision-action"][value="pause"]':'input[name="trade-action"][value="pause"]').locator('..').click();
  if(!job)await tab.getByText('目前依据不足',{exact:true}).first().click();
  const reason=job?'我还没核实对方能否办理入职。':'我还要核对本人订单。';
  await tab.locator(job?'#job-decision-reason':'#trade-reason').fill(reason);
  await button(job?'确认并查看结果':'提交并查看复盘').click();
  const review=tab.locator('.job-ai-reflection');
  async function checkSavedReview(){
   assert.equal(await review.count(),1,'Saving must replace the pending review without duplicating it');
   assert.match(await review.locator('.job-ai-badge').innerText(),/已保存/);
   assert.equal(await tab.locator('#branch-replay').count(),1);
  }
  await review.waitFor();
  assert.ok(await tab.evaluate(count=>window.testSpeech.cancelled>count,voice.cancelled),'Leaving the chat must cancel narration');
  await review.getByText('查看将发送的内容',{exact:true}).click();
  await review.getByText('查看本轮操作和判断摘要',{exact:true}).click();
  assert.match(await review.locator('dl').last().innerText(),job?/求职兼职/:/校园二手交易/);
  assert.ok((await review.innerText()).includes(reason));
  assert.equal(calls.reflection,0);
  await checkPage(tab);
  await review.locator('.job-ai-generate input[type=checkbox]').check();
  await button('生成AI复盘').click();
  await review.getByText(/本站今日 AI 回复次数已用完|今日 AI 服务额度已用完/).first().waitFor();
  await checkSavedReview();
  await checkPage(tab);
  // Entry via the job lobby stays on /simulation. Reopen the saved run using
  // its own review URL before testing a reload, just as learning history does.
  if(job){
   const id=await tab.evaluate(()=>JSON.parse(localStorage.getItem('shiju.job-workshop.v1')).id);
   assert.ok(id);
   await tab.goto(base+'/review?run='+encodeURIComponent(id));
   await review.getByText(/今日 AI 服务额度已用完/).first().waitFor();
  }
  await tab.reload();
  await review.getByText(/今日 AI 服务额度已用完/).first().waitFor();
  await checkSavedReview();
  await checkPage(tab);
  if(job){
   await tab.goto(base+'/learn?tab=ask');
   await tab.locator('#theory-question').fill('群里招人说报到前先垫两百块的工牌钱，过了试用期就退，能去吗？');
   await button('提交问题').click();
   const response=tab.locator('.learn-response').last();
   await response.getByText(/你今天的 AI 回复次数已用完/).waitFor();
   const cite=response.locator('button[aria-controls$="job-fees"]').first();
   await cite.click();
   await tab.locator('#'+await cite.getAttribute('aria-controls')).waitFor();
   await checkPage(tab);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(calls,{dialogue:2,knowledge:job?1:0,reflection:1});
  console.log('PASS visitor UI',width,job?'job, review, knowledge':'trade, review',calls);
 }catch(error){
  console.error('FAIL visitor UI',width,job?'job':'trade',calls,errors);
  throw error;
 }finally{await context.close();}
}
const browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));
try{
 for(const width of [390,1366])for(const job of [true,false])await exercise(browser,width,job);
}finally{await browser.close();}
