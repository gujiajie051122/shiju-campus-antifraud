import test from 'node:test';
import assert from 'node:assert/strict';
import {focusedJobRoleReply,validJobRoleReply} from '../lib/job-role.ts';
import {generateJobChat} from '../lib/job-dialogue.ts';
import {jobTurnReply} from '../lib/job-conversation.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';
import {requestJobWorkshopReply,requestTradeWorkshopReply,WorkshopChatBusy} from '../lib/workshop-chat-client.ts';

test('installation follow-ups do not reveal lookup answers or turn the recruiter into a coach',async(t)=>{
 const leaked='你先点开我发的附件，里面写了要安装远帆协作助手并开启屏幕共享来核验身份。不过我得提醒你，之前查目录说正规入职是不需要装私发软件或共享屏幕的，而且我也没在授权名单里。你确定还要按附件里的步骤操作吗？';
 const config={base:'https://model.example/v1',key:'test-only',model:'test-model',format:'json'};
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({engine:'model',reply:leaked}));
 for(const mode of ['learning','independent','authorized','authorizedConflict']){
  for(const opened of [false,true]){
   const input={mode,opened,text:'怎么安装',checks:['directory','contact'],history:[{role:'assistant',content:leaked}]};
   for(const reply of [leaked,'不过我得提醒你，小心被骗。','我不在本次授权名单里。','正规入职不用装私发软件，你确定还要继续吗？','安装步骤我稍后发给你。不过刚才查了目录，入职好像走公开邮箱就行？你确定这个软件是官方要求的吗？','你先把那个协作助手装好，我们这边才能继续往下走。'])
    assert.equal(validJobRoleReply({reply},input),false,reply);
   const result=await generateJobChat(input,config,undefined,async()=>Response.json({choices:[{message:{content:JSON.stringify({reply:leaked})}}]}));
   assert.equal(result.engine,'rules');
   assert.equal(result.reply,jobTurnReply(input));
   assert.equal(await requestJobWorkshopReply(input,new AbortController().signal),jobTurnReply(input));
   const inRole=jobTurnReply(input);
   fetch.mock.mockImplementation(async()=>Response.json({engine:'model',reply:inRole}));
   assert.equal(await requestJobWorkshopReply(input,new AbortController().signal),inRole);
   fetch.mock.mockImplementation(async()=>Response.json({engine:'model',reply:leaked}));
  }
 }
});

test('salary replies stay on compensation after installation was discussed',async(t)=>{
 const input={mode:'independent',opened:true,text:'那工资怎么结算？',checks:['directory','contact'],history:[{role:'user',content:'怎么安装'}]};
 const reply='目前报酬和结算周期还没书面定下来，等入职核验流程走完再确认。你先把那个协作助手装好，我们这边才能继续往下走。';
 assert.equal(validJobRoleReply({reply},input),false);
 t.mock.method(globalThis,'fetch',async()=>Response.json({engine:'model',reply}));
 assert.equal(await requestJobWorkshopReply(input,new AbortController().signal),jobTurnReply(input));
});

test('a focused job answer keeps an independently usable sentence and does not trim compound questions',()=>{
 const input={mode:'independent',text:'你有这个岗位的招聘授权吗？',opened:false,checks:[],history:[]};
 const reply='报酬目前没定。我手里没有能给你核对的授权证明。';
 assert.equal(focusedJobRoleReply(reply,input),'我手里没有能给你核对的授权证明。');
 assert.equal(focusedJobRoleReply(reply,{...input,text:'你有这个岗位的招聘授权吗？报酬怎么结算？'}),undefined);
 assert.equal(focusedJobRoleReply('我有招聘授权，不过材料以后再发。',input),undefined);
});

test('an ambiguous payment question answers from the buyer screenshot and respects whether it was opened',async(t)=>{
 const input={text:'我这边还是待付款，你看的是哪笔？',history:[],screenshotViewed:true};
 assert.match((await generateTradeChat(input,null)).reply,/截图.*XY-0726/);
 assert.doesNotMatch((await generateTradeChat({...input,screenshotViewed:false},null)).reply,/0726|28/);
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({engine:'rules',reply:'我这边看到的是支付成功。能先取书吗？'}));
 const signal=new AbortController().signal;
 assert.match((await requestTradeWorkshopReply(input,signal)).text,/截图.*XY-0726/);
 const supported='我刚发的截图上，订单号是 XY-0726。';
 fetch.mock.mockImplementation(async()=>Response.json({engine:'model',reply:supported}));
 assert.equal((await requestTradeWorkshopReply(input,signal)).text,supported);
 fetch.mock.mockImplementation(async()=>Response.json({budgetCode:'busy'},{status:429}));
 await assert.rejects(requestTradeWorkshopReply(input,signal),WorkshopChatBusy);
});

test('the trade buyer respects a refusal without turning evidence into a payment confirmation',async(t)=>{
 const input={text:'我先不交书。等平台显示付款后，我们再约时间。',history:[],screenshotViewed:true};
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({engine:'model',reply:'好，我现在就过去。'}));
 const signal=new AbortController().signal;
 assert.match((await requestTradeWorkshopReply(input,signal)).text,/先不过去.*确认后/);
 const supported='行，那等你核实完再联系。';
 fetch.mock.mockImplementation(async()=>Response.json({engine:'model',reply:supported}));
 assert.equal((await requestTradeWorkshopReply(input,signal)).text,supported);
});
