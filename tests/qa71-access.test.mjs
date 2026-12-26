import test from 'node:test';
import assert from 'node:assert/strict';
import {asksAccountAccess} from '../lib/workshop-access.ts';
import {planLookup} from '../lib/workshop-plan.ts';

test('跨轮查过截图后追问对方的账户权限，不能把本人流水或平台记录交给材料工具',()=>{
 const prior={calls:[{name:'read_buyer_receipt',fields:['amount']}],method:'native'};
 for(const text of ['你能看我平台里的记录吗','你能自己看我收款记录吗？','能帮我查一下我的银行卡吗？','我在交易平台里的账单你看得到吗','你能进我账户里看金额和订单号吗？','我这边的订单页面你能查看吗？']){
  assert.equal(asksAccountAccess(text),true,text);
  for(const scenario of ['delivery','refund']){
   assert.equal(planLookup({scenario,history:[],text,screenshotViewed:true,lastLookup:prior}),undefined,text);
  }
 }
});
test('查现成付款图和查看本人账户是不同的动作',()=>{
 for(const text of ['帮我看一下你发的截图里的金额。','我账单上没这笔钱。','帮我查一下你的订单号','你能看到我发的银行卡截图吗？','你看得到这张截图里我账户的号码吗？','我的银行卡是我自己查的。']){
  assert.equal(asksAccountAccess(text),false,text);
 }
 assert.ok(planLookup({scenario:'delivery',history:[],text:'你发的付款截图上金额和订单号分别是多少？',screenshotViewed:true}));
});
