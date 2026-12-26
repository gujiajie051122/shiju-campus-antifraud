// Offline regression only. Hold a pending request, then reject a second one.
// No browser profile, actual provider, or persistent user storage is needed.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {JOB_RUN_KEY,makeJobRun} from '../lib/job-workshop.ts';
import {tradeHistoryKey,newTradeRun} from '../lib/trade-simulation.ts';

const port=Number(process.env.SHIJU_PREVIEW_PORT||18777);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const root='http://127.0.0.1:'+port;
assert.deepEqual((await(await fetch(root+'/api/usage',{redirect:'error'})).json()).providers,[],'Start an offline demo first');
const browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));
try{
 for(const width of [320,390,1366])for(const job of [true,false]){
  const page=await browser.newPage({viewport:{width,height:width===320?568:844},hasTouch:width<640,isMobile:width<640,reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const key=job?JOB_RUN_KEY:tradeHistoryKey;
  const run=job?makeJobRun('learning'):newTradeRun();
  await page.addInitScript(({key,record})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(record));},{key,record:job?run:{version:1,runs:[run]}});
  const rows=()=>page.evaluate(({key,job})=>{const value=JSON.parse(localStorage.getItem(key));return job?value.logs:value.runs[0].messages;},{key,job});
  let attempts=0;
  const gate=Promise.withResolvers(),started=Promise.withResolvers();
  await page.route('**/*',async route=>{
   const r=route.request();
   if(!r.url().startsWith(root+'/'))return route.abort();
   if(r.method()!=='POST')return route.continue();
   if(!r.url().startsWith(root+'/api/dialogue'))return route.abort();
   if(++attempts===1){
    started.resolve();
    await gate.promise;
    return route.fulfill({json:{reply:'这是一条过期回复。',engine:'rules'}}).catch(()=>{});
   }
   return route.abort('failed');
  });
  try{
   await page.goto(root+'/simulation'+(job?'':'/trade')+'?run='+run.id);
   const button=name=>page.getByRole('button',{name,exact:true});
   const input=page.getByRole('textbox',{name:job?'发送聊天消息':'给买家发消息'});
   await input.waitFor();
   const first=job?'我白天上课，不方便接电话，平时你怎么联系我？':'上课不方便接电话，你平时怎么联系我？';
   const draft='先把下一句留在这里';
   await input.fill(first);
   await button('发送').click();
   await button('停止等待').waitFor();
   await Promise.race([started.promise,page.waitForTimeout(2000)]);
   assert.equal(attempts,1);
   assert.ok(await button('作出决定').isDisabled());
   await input.fill(draft);
   await button('停止等待').click();
   await button('继续获取回复').waitFor();
   assert.equal(await input.inputValue(),draft);
   assert.ok(await button('作出决定').isEnabled());
   await button('继续获取回复').click();
   await button('重新连接').waitFor();
   gate.resolve();
   await page.waitForFunction(text=>Object.values(sessionStorage).includes(text),draft);
   assert.equal(attempts,2);
   await page.reload();
   await button('继续获取回复').waitFor();
   assert.equal(attempts,2,'reload must not resubmit a pending turn');
   assert.equal(await input.inputValue(),draft);
   if(width===320){
    const task=button('本轮任务');
    assert.equal(await task.getAttribute('aria-expanded'),'false');
    await task.click();
    assert.equal(await task.getAttribute('aria-expanded'),'true');
    await task.click();
    const box=await page.locator(job?'.job-chat-scroll':'.trade-messages').boundingBox();
    assert.ok(box&&box.height>=100,'keep the conversation readable while waiting for a reply');
   }
   const before=await rows();
   assert.equal(before.filter(row=>row.text===first).length,1);
   assert.equal(before.at(-1).text,first);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await page.screenshot({path:'outputs/browser/recovery-'+(job?'job':'trade')+'-'+width+'.png'});
   await button('用本地回复').click();
   await button('继续获取回复').waitFor({state:'hidden'});
   const after=await rows();
   assert.equal(attempts,2,'local action must not send a request');
   assert.equal(after.length,before.length+1);
   assert.equal(job?after.at(-1).action:after.at(-1).role,job?'actor':'buyer');
   assert.ok(!after.some(row=>row.text.includes('过期回复')));
   assert.equal(await input.inputValue(),draft);
   assert.deepEqual(errors,[]);
   console.log('PASS stop, explicit retry, draft after reload and offline response',width,job?'job':'trade');
  }finally{gate.resolve();await page.close();}
 }
}finally{await browser.close();}
