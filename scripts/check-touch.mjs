// Offline browser checks for the case carousel, mode selection, quizzes and compact workspaces.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {JOB_RUN_KEY,makeJobRun} from "../lib/job-workshop.ts";
import {tradeHistoryKey,newTradeRun} from "../lib/trade-simulation.ts";
import {caseLesson,newsCases} from "../lib/case-library.ts";
import {courseContent} from "../lib/course-content.ts";

const port=Number(process.env.SHIJU_PREVIEW_PORT||18777);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const root='http://127.0.0.1:'+port;
assert.deepEqual((await(await fetch(root+'/api/usage',{redirect:'error'})).json()).providers,[],'Use an offline demo');
const browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));
try{
 for(const [width,height] of [[320,568],[390,844],[844,390],[1366,844]]){
  const page=await browser.newPage({viewport:{width,height},hasTouch:width<1024,isMobile:width<1024,reducedMotion:'reduce'});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(root+'/')?route.continue():route.abort());
  const press=name=>page.getByRole('button',{name,exact:true}).click();
  const focus=selector=>page.waitForFunction(s=>document.activeElement?.matches(s),selector);
  const capture=async name=>{
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflows at '+width);
   if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await page.screenshot({path:'outputs/browser/touch-'+name+'-'+width+'.png'});
  };
  try{
   await page.goto(root+'/');
   await page.getByRole('button',{name:'开始自动轮播'}).waitFor();
   for(const item of newsCases){
    await page.getByRole('button',{name:'查看'+item.name,exact:true}).waitFor({state:'attached'});
    await page.waitForFunction(label=>document.querySelector('.case-kicker')?.textContent.includes(label),item.name);
    const target=caseLesson(item.id);
    assert.ok(courseContent.some(c=>target==='/learn?lesson='+c.id));
    assert.equal(await page.locator('.case-study').getAttribute('href'),target);
    await press('查看详情');
    await focus('.case-document-close');
    assert.equal(await page.locator('.case-related-lesson').getAttribute('href'),target);
    if(item===newsCases[0])await capture('article');
    await page.keyboard.press('Escape');
    await focus('.case-read');
    await press('下一个案例');
   }
   await page.waitForFunction(()=>document.querySelector('.case-kicker')?.textContent.includes('01 /'));
   await page.locator('.case-study').click();
   await page.waitForURL('**/learn?lesson=job-fee');
   await page.getByText('先交培训费，才能拿到工作？',{exact:true}).first().waitFor({state:'attached'});
   await page.goto(root+'/simulation');
   await page.locator('.scenario-carousel-options button:enabled').first().waitFor();
   await page.locator('.skip-to-page').focus();
   await page.keyboard.press('Enter');
   await focus('main');
   await page.locator('.scenario-carousel-options button').first().press('ArrowRight');
   await page.locator('.scenario-entry-trade .scenario-mode-options button').first().press('End');
   await page.waitForURL(u=>u.searchParams.get('mode')==='independent'&&u.searchParams.get('scenario')==='trade');
   await page.reload();
   await page.locator('.scenario-entry-trade .scenario-mode-options button:nth-child(2)[aria-pressed=true]').waitFor();
   await capture('refund');
   assert.match(await page.locator('.scenario-entry-trade .scenario-cta').getAttribute('href'),/mode=independent/);
   await press('求职兼职');
   await page.locator('.scenario-entry-job .scenario-mode-options button:first-child[aria-pressed=true]').waitFor();
   await press('独立挑战');
   await page.waitForURL(u=>!u.searchParams.has('scenario')&&u.searchParams.get('mode')==='independent');
   await page.reload();
   await page.locator('.scenario-entry-job .scenario-mode-options button:nth-child(2)[aria-pressed=true]').waitFor();
   await capture('interview');
   console.log('PASS case lessons, dialog return, keyboard, mode reload',width);
   await page.goto(root+'/review');
   await page.locator('.review-start').waitFor();
   const sources=page.getByRole('button',{name:'资料来源',exact:true});
   const box=await sources.boundingBox();
   assert.ok(box&&box.width>=44&&box.height>=44,'source button target');
   await sources.click();
   await page.getByRole('heading',{name:'参考资料'}).waitFor();
   await press('关闭来源');
   await capture('review-tools');
   console.log('PASS review sources, touch target and close',width);
   await page.goto(root+'/learn?tab=quiz');
   const search=page.getByLabel('搜索题目或知识点');
   await search.fill('没有这个题目-xz887');
   await page.locator('.pb-start button:disabled').nth(1).waitFor();
   await search.fill('');
   await page.locator('.pb-start .pb-primary:enabled').waitFor();
   await press('开始练习');
   await page.locator('#practice-question-title').waitFor();
   await capture('quiz-question');
   console.log('PASS empty filter and quiz',width);
   const job=makeJobRun('learning'),trade=newTradeRun();
   await page.addInitScript(({k,key,job,trade})=>{
    if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify(job));
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,runs:[trade]}));
   },{k:JOB_RUN_KEY,key:tradeHistoryKey,job,trade});
   for(const isJob of [true,false]){
    const scene=isJob?'job':'trade';
    await page.goto(root+'/simulation'+(isJob?'':'/trade')+'?run='+(isJob?job:trade).id);
    const input=page.getByRole('textbox',{name:isJob?'发送聊天消息':'给买家发消息',exact:true});
    await input.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const b=await input.boundingBox();
    assert.ok(b.y>=0&&b.y+b.height<=height+1,scene+' composer position '+JSON.stringify(b));
    await input.fill('暂不发送');
    if(width===390){
     // Simulate a reduced visual viewport without pretending to run an OS keyboard.
     await page.evaluate(()=>{
      Object.defineProperty(visualViewport,'height',{configurable:true,value:462});
      visualViewport.dispatchEvent(new Event('resize'));
     });
     await page.locator('[data-keyboard="composer"]').waitFor();
     const rect=await input.boundingBox();
     assert.ok(rect.y>=0&&rect.y+rect.height<=463,scene+' keyboard '+JSON.stringify(rect));
     await capture(scene+'-keyboard');
     await page.evaluate(()=>{
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
     });
     await page.locator('[data-keyboard="composer"]').waitFor({state:'detached'});
    }
    await input.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true});
    await input.press('Shift+Enter');
    assert.equal(await input.inputValue(),'暂不发送\n');
    await page.locator(isJob?'.job-file-message':'.trade-attachment').first().click();
    await page.getByRole('dialog').waitFor();
    if(isJob){
     const size=()=>page.locator('.job-document-page').evaluate(el=>el.clientWidth);
     const start=await size();
     await press('缩小文档');
     assert.ok(await size()<start);
     await press('放大文档');
     assert.equal(await size(),start);
    }
    await capture(scene+'-file');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(await input.inputValue(),'暂不发送\n');
    await press('作出决定');
    await page.getByRole('dialog').waitFor();
    if(!isJob)assert.ok(await page.getByText('请选择处理方式。',{exact:true}).isVisible());
    await capture(scene+'-decision');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    console.log('PASS composer, IME, attachment, decision',width,scene);
   }
   assert.deepEqual(errors,[]);
  }catch(error){
   console.error('FAILED',width,page.url(),(await page.locator('body').innerText()).slice(0,230));
   throw error;
  }finally{await page.close();}
 }
}finally{await browser.close();}
