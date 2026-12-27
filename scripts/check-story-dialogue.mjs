import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {JOB_RUN_KEY,makeJobRun} from '../lib/job-workshop.ts';
import {tradeHistoryKey,newTradeRun} from '../lib/trade-simulation.ts';
import {jobStories,jobEvent} from '../lib/job-workshop.ts';
import {viewTradeEvidence} from '../lib/trade-simulation.ts';
import {withTradeSupport} from '../lib/trade-story.ts';
import {tracks} from '../lib/coaching-plan.ts';
import {findMoment} from '../lib/review-moments.ts';
import {feeCondition} from '../lib/job-questions.ts';
// Fictional fixtures, isolated browser contexts, local demo only.
const root='http://127.0.0.1:'+Number(process.env.SHIJU_PREVIEW_PORT||18777);
const usage=await (await fetch(root+'/api/usage',{redirect:'error'})).json();
assert.deepEqual(usage.providers,[],'只在离线演示模式下运行剧情测试');
const browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));
let authorized=makeJobRun('authorized');
for(const k of ['directory','contact'])authorized=jobEvent(authorized,k,jobStories.authorized[k]);
const learning=makeJobRun('learning');
const delivery=newTradeRun();
const refund=withTradeSupport(viewTradeEvidence(viewTradeEvidence(newTradeRun(undefined,'refund'),'order'),'afterSale'));
const fixtures=[
 ['群内招聘',learning,['这笔培训费为什么要上岗前付？','没录用的话谁退给我？','先聊聊招募图的来源','先别替我定，这两种做法差在哪？','那就按后者来吧','接着说下去','那就按后者来吧','我只接受从工资里扣']],
 ['入职面试',authorized,['我得自己去现场拍照吗？','我是问你能看到我屏幕上的照片吗？','先聊聊下周的碰头会','我还没决定，后者具体是什么意思？','那就按前者来吧','接着说下去','那就按后者来吧','请把工资和结算写成书面说明','我决定只走公开邮箱']],
 ['教材交付',delivery,['我这边还没收到钱，你能等我确认后再过来吗？','你明明说付了款，怎么现在又答应等我核实了？','说说你室友一起看书的事','那如果我选第一种，你会怎么做？','那就按前者来吧','接着说下去','那就按后者来吧','我这边有两笔28元的进账，分不清哪笔是你的','只凭金额就能确定是你付的吗？']],
 ['订单退款',refund,['你收到退款了吗？','你当时是在哪付的书款？','说说两笔同额的消费','这两个选项具体有什么不同？','我选前者','接着说下去','我选前者','我有一笔28元的支出，不确定是不是退给你了','我说错了，确实是另外转给你的','那你能看到我的支出吗？']]
];
try{
 for(const [i,[scene,run,prompts]] of fixtures.entries()){
  const errors=[];
  const job=i<2,key=job?JOB_RUN_KEY:tradeHistoryKey;
  const context=await browser.newContext({viewport:{width:1366,height:875},reducedMotion:'reduce'});
  const page=await context.newPage();page.setDefaultTimeout(25000);
  await page.route('**/*',route=>{
   const request=route.request();
   if(!request.url().startsWith(root+'/'))return route.abort();
   if(request.method()==='POST'&&!['/api/dialogue','/api/reflection'].includes(new URL(request.url()).pathname))return route.abort();
   return route.continue();
  });
  page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
  await page.addInitScript(({key,data})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data))},{key,data:job?run:{version:1,runs:[run]}});
  try{
   await page.goto(root+'/simulation'+(job?'':'/trade')+'?run='+run.id);
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   const input=page.getByRole('textbox',{name:job?'发送聊天消息':'给买家发消息',exact:true});
   const stored=()=>page.evaluate(({key,job})=>{const d=JSON.parse(localStorage.getItem(key));return job?d:d.runs[0]},{key,job});
   await input.waitFor();
   if(i<3){
    await page.locator(job?'.job-file-message':'.trade-attachment').first().click();
    await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
   }
   async function send(text){
    await input.fill(text);await click('发送');
    await page.waitForFunction(({key,job,text})=>{const d=JSON.parse(localStorage.getItem(key));const rows=job?d.logs:d.runs[0].messages;return rows.at(-2)?.text===text&&rows.at(-1)?.[job?'action':'role']===(job?'actor':'buyer');},{key,job,text});
    const saved=await stored(),last=(job?saved.logs:saved.messages).at(-1);
    if(await page.locator('.workshop-chat-retry').count())throw Error('reply failed');
    return last.text;
   }
   const submit=async first=>{
    await click('作出决定');
    if(job){
     await page.locator('input[name="job-decision-action"][value="'+(i===0?'pause':'continue')+'"]').locator('..').click();
     if(i){
      await page.locator('#job-decision-finding').selectOption('consistent');
      for(const option of (await page.locator('.job-judgment-basis-options label').all()).slice(0,3)){
       if(!await option.locator('input').isChecked())await option.click();
      }
     }
     await click('确认并查看结果');
    }else{
     const action=i===2?(first?'deliver':'pause'):'waitRefund';
     if(i===3)await page.locator('#trade-finding').selectOption('processing');
     await page.locator('input[name="trade-action"][value="'+action+'"]').locator('..').click();
     if(i===2)await page.getByText('目前依据不足',{exact:true}).click();
     await click('提交并查看复盘');
    }
   };
   const materialPanel=async opts=>{
    await page.getByRole('button',{name:/沟通事项与补充材料/}).first().click();
    for(const item of opts)await click(item);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
   };
   for(const [index,text] of prompts.entries()){
    const result=await send(text);
    if(i===3&&index===0){
     const data=await stored();assert.ok(data.messages.at(-1).refundCode);
     await page.locator('.trade-attachment').first().click();
     await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
     await page.getByRole('dialog').waitFor({state:'hidden'});
     assert.ok((await stored()).screenshotViewed);
    }
    if(i===3&&index===1)assert.match(result,/平台/);
    if(index===3){
     const data=await stored();
     assert.ok(data.episode&&data.episode.first===undefined,'speculation must not choose');
     await page.reload();await input.waitFor();
    }
    if(i===0&&index===1)assert.match(result,/退|不清楚|不确定/);
    if(i===1&&index===1)assert.match(result,/看不到|没法看到|无法看到/);
    if(i===2&&index===1)assert.doesNotMatch(result,/先拿书|先取书|先把书给我/);
   }
   assert.equal((await stored()).episode.second,i===3?0:1);
   if(i===1){
    await materialPanel(['查看公开渠道模拟回信']);
    await send('周三晚上六点到九点、周五下午两点到五点');
    await send('确认新排班');
    await materialPanel(['向公开渠道提交工作条件确认','接收首份资料任务（模拟）']);
    assert.ok((await stored()).storySteps.includes('workPackage'));
    await send('签到时间有两行空着');
    await send('我先整理能核实的部分，空项先留着');
   }
   await page.reload();await input.waitFor();
   if(i!==0)await send(['之前的付款条件呢？','那现在怎么交接？','还记得刚才那笔流水吗？','还记得刚才那笔流水吗？'][i]);
   const before=await stored();
   if(!i)assert.equal(feeCondition(before),'deduct');
   else assert.ok(before.storySteps.includes(['','taskPartial','paymentTraceOpen','paymentTraceMatched'][i]),before.storySteps.join());
   const panel=page.getByRole('region',{name:'剧情结局对照'});
   await submit(true);await panel.waitFor();
   const source=await stored();
   const point=['我只接受从工资里扣','我先整理能核实的部分','只凭金额就能确定','那你能看到我的支出'][i];
   const picker=panel.locator('select');
   const opts=await picker.locator('option').allTextContents();
   const idx=opts.findIndex(t=>t.includes(point));
   assert.ok(idx>0,opts.join());
   await picker.selectOption({index:idx});
   assert.ok((await panel.locator('#checkpoint-preview').innerText()).trim());
   await click('从这里再试');await input.waitFor();
   const fork=await stored();
   assert.equal(fork.branch.parent,run.id);
   if(i===0){
    assert.equal(feeCondition(fork),undefined);
    await send('我要求先拿到发票');
    assert.equal(feeCondition(await stored()),'receipt');
   }
   if(i===1){
    assert.ok(!fork.storySteps.includes('taskPartial'));
    await send('整份任务先暂停，等原始记录');
    await send('那现在怎么交接？');
    assert.ok((await stored()).storySteps.includes('taskPaused'));
   }
   if(i>=2){
    await send('我刚才看错了，那笔是另一单的');
    assert.ok((await stored()).storySteps.includes('paymentTraceOther'));
   }
   if(i!==0)await send(['之前的付款条件呢？','你们是哪个公司？','说实话，你到底在担心什么？','我不想再来回折腾了，你到底在担心什么？'][i]);
   await submit(false);await panel.getByText('两次选择的结果',{exact:true}).waitFor();
   await page.reload();await panel.getByText('两次选择的结果',{exact:true}).waitFor();
   const original=await page.evaluate(({key,id})=>JSON.parse(localStorage.getItem(key)).runs.find(x=>x.id===id),{key:job?'shiju.job-history.v1':tradeHistoryKey,id:run.id});
   assert.deepEqual(original,source);
   const paths=await panel.locator('article').allInnerTexts();
   assert.equal(paths.length,2);
   // In three pairs the same final button must reflect earlier decisions.
   const revised=await stored();
   if(i!==2)assert.deepEqual(source.decision,revised.decision);
   else assert.notEqual(source.decision.action,revised.decision.action);
   const headings=paths.map(path=>path.split('\n')[1]);
   const expected=[[/工资抵扣/,/票据/],[/分开处理/,/整份资料任务暂缓/],[/交付依据不足/,/暂缓交付/],[/另有一笔支出/,/通过平台处理/]][i];
   for(const [index,pattern] of expected.entries())assert.match(headings[index],pattern);
   if(process.env.SHIJU_TEST_SCREENSHOTS==='1')await panel.screenshot({path:'outputs/browser/story-'+i+'.png'});
   const coach=page.locator('#review-practice');
   const track=['fee','process','receipt','channel'][i];
   const moment=findMoment(revised,track);
   assert.ok(moment?.index&&moment.alternative,scene+' missing earlier alternative');
   await coach.getByRole('button',{name:new RegExp(tracks[track].title)}).click();
   await coach.getByText(moment.quote,{exact:true}).first().waitFor();
   await coach.getByText('如果第 '+moment.round+' 轮换一种说法').click();
   await coach.locator('details[open]').getByText(moment.alternative.say,{exact:true}).waitFor();
   await coach.locator('a[href="#branch-replay"]').click();
   await page.waitForFunction(ix=>document.querySelector('#branch-replay select').selectedIndex===ix,moment.index);
   assert.deepEqual(await stored(),revised,'choosing a checkpoint must not start the branch');
   if(!job){
    const review=page.locator('#trade-ai-reflection');
    await review.locator('.job-ai-generate input[type=checkbox]').check();
    await click('生成AI复盘');
    for(const reload of [false,true]){
     if(reload)await page.reload();
     await review.locator('.job-ai-badge').filter({hasText:'已保存'}).first().waitFor();
     assert.equal(await review.count(),1,'A replay must not leave a stale review on screen');
     assert.equal(await panel.count(),1,'A saved review must not duplicate the replay panel');
     assert.deepEqual(await panel.locator('article').allInnerTexts(),paths);
    }
   }
   assert.deepEqual(errors,[]);
   console.log('剧情重演通过',scene,...headings);
  }finally{await context.close();}
 }
}finally{
 await browser.close();
}
