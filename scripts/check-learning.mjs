// Invoked by check-demo after verifying that the loopback service has no providers.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkLearning(browser,base,width){
 const ctx=await browser.newContext({viewport:{width,height:870},reducedMotion:'reduce'});
 const page=await ctx.newPage();
 page.setDefaultTimeout(12000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const shots=process.env.SHIJU_TEST_SCREENSHOTS==='1'?'outputs/browser':null;
 if(shots)await mkdir(shots,{recursive:true});
 const capture=async name=>{
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,name+' overflow');
  if(shots)await page.screenshot({path:join(shots,name+'-'+width+'.png')});
 };
 const snapshot=()=>page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()));
 const button=name=>page.getByRole('button',{name,exact:true}).first();
 await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 try{
  await page.goto(base+'/learn?tab=ask');
  const input=page.locator('#theory-question');
  await input.fill('群里招人说报到前先垫两百块的工牌钱，过了试用期就退，能去吗？');
  const request=page.waitForResponse(r=>r.url()===base+'/api/knowledge');
  await button('提交问题').click();
  const res=await request;
  assert.match(res.headers()['content-type'],/x-ndjson/);
  const cite=page.locator('.learn-response button[aria-controls]').first();
  await cite.click();
  const id=await cite.getAttribute('aria-controls');
  assert.match(id,/job-fees/);
  assert.ok(await page.locator('#'+id).isVisible());
  await capture('citations');
  await button('回到引用处').click();
  assert.ok(await cite.evaluate(el=>el===document.activeElement));
  await input.fill('那买家发了付款截图，我就能交书吗？');
  await button('提交问题').click();
  await page.locator('.learn-response').nth(1).locator('button[aria-controls$="trade-receipt"]').first().waitFor();
  console.log('PASS question, inline evidence, follow-up topic switch',width);
  await page.goto(base+'/records');
  await button('载入演示样本').waitFor();
  const before=await snapshot();
  await button('载入演示样本').click();
  const bars=page.locator('.verification-chart a');
  await bars.nth(4).waitFor();
  assert.equal(await bars.count(),5);
  const summary=page.locator('.records-summary');
  assert.match(await summary.innerText(),/另有 1 次重试，只计入记录条数/);
  const count=Number(await summary.locator('strong').last().innerText());
  assert.equal(Number(await page.locator('.records-filters button').nth(1).locator('span').innerText()),count+1);
  await capture('samples');
  await bars.nth(4).click();
  const back=page.getByRole('link',{name:'返回演示样本'});
  await back.waitFor();
  await capture('sample-review');
  await back.click();
  await button('清除演示样本').click();
  await page.getByRole('heading',{name:'学习概览'}).waitFor();
  assert.equal(await snapshot(),before,'Sample history changed student data');
  assert.deepEqual(errors,[]);
  console.log('PASS five points, isolated sample review and clear',width);
 }catch(error){
  console.error('Learning screen:',(await page.locator('body').innerText()).slice(0,480));
  throw error;
 }finally{await ctx.close();}
}
