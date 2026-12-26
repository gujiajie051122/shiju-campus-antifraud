import test from 'node:test';
import assert from 'node:assert/strict';
import {maskModelMessages,maskModelText} from '../lib/model-privacy.ts';
import {completeJSON,requestCompletion} from '../lib/model-service.ts';
const config={key:'unit-test',base:'https://fixture.invalid',format:'json',model:'fixture'};
const ok=()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"reply":"ok"}'}}]});

test('发送前处理对话、历史、引用及复盘自述，不改动站内的订单号与金额',async()=>{
 const data={quote:'电话 +86 138 0000 0000',history:['证件 00000019991231000X','卡号 0000 1234 5678 0000'],reason:'回信 hello@example.invalid',notes:'XY-0726 支付 28.00 元，培训费 298 元，周六 14:00'};
 const original=JSON.stringify(data);
 await completeJSON(config,'只答问题',data,{},'privacy',undefined,async(url,init)=>{
  assert.doesNotMatch(init.body,/138 0000|19991231|1234 5678|hello@example|567890|000000000/);
  const messages=JSON.parse(init.body).messages;
  const r=JSON.parse(messages[1].content);
  assert.equal(r.notes,data.notes);
  assert.match(r.quote,/手机号已隐藏/);
  assert.match(r.history[0],/证件号已隐藏/);
  return ok();
 },undefined,{history:[{role:'user',content:'短信验证码是567890'}],question:'手机 １３８００００００００'});
 assert.equal(JSON.stringify(data),original);
});
test('图片不改写，视觉提示和原生工具调用的文字采用同一规则',async()=>{
 const image='data:image/jpeg;base64,/9j/0000000000000000';
 const body={messages:[{role:'user',content:[{type:'text',text:'验证码：６ ２ ３ ９'}, {type:'image_url',image_url:{url:image}}]},{role:'user',content:'支付密码是aB1!xx'}],tools:[{type:'function',function:{name:'read_trade_receipt'}}]};
 await requestCompletion(config,body,undefined,async(url,init)=>{
  const safe=JSON.parse(init.body);
  assert.deepEqual(safe.tools,body.tools);
  assert.equal(safe.messages[0].content[1].image_url.url,image);
  assert.match(safe.messages[0].content[0].text,/验证码已隐藏/);
  assert.doesNotMatch(init.body,/aB1!xx/);
  return ok();
 });
});
test('保留剧情编号、学时、日期、求助渠道和普通咨询',()=>{
 for(const text of ['验证码可以给客服吗？','问 96110 或 110，2026-12-26','QH-061 每小时32元，周五14:00到17:00','支付密码是否应该保密？','订单 XY-0726 是我的，验证码我没发'])assert.equal(maskModelText(text),text);
 assert.doesNotMatch(maskModelText('手机 138\u200b00000000 验证码是1234'),/\d/);
});
test('结构化消息中的数字替换后仍可解析，费用、订单和轮数不变',()=>{
 const payload={phone:13800000000,账号:{密码:'example-only',验证码:123456},amount:28,order:'XY-0726',round:3};
 const safe=maskModelMessages({messages:[{content:JSON.stringify(payload)}]});
 const value=JSON.parse(safe.messages[0].content);
 assert.deepEqual(value,{...payload,phone:'[手机号已隐藏]',账号:{密码:'[凭据已隐藏]',验证码:'[凭据已隐藏]'}});
});
