import test from "node:test";
import assert from "node:assert/strict";
import {answerKnowledge,validateKnowledgeAnswer} from "../lib/knowledge-answer.ts";
import {selectKnowledge} from "../lib/knowledge-query.ts";
import {knowledgeChunks} from "../lib/knowledge.ts";

// Additional regression probes, separate from scripts/evaluate-retrieval.mjs.
// These are deterministic local cases, not estimates of real-world accuracy.
const cases={
 "job-fees":[
  "开工前需要自己先出钱买胸牌，店长说能报销。",
  "面试后要我自费准备工装，不买就不录用。",
  "招聘新生当助教，店里说服装钱得自己先出，发工资再报。",
  "兼职同事叫我自费订一套书，公司月底补。"
 ],
 "job-identity":[
  "学校勤工助学招募通知，怎么验证发的人有授权？",
  "经办人说受托招聘校内实习生，哪里能核对？",
  "有人说能代表社团招兼职，海报能证明吗？"
 ],
 "trade-receipt":[
  "同学给我看电子回单说已汇款，我还没收到钱就要拿走书。",
  "对方说钱已经扣掉我这里仍显示未付，能先给他吗？",
  "买家刚转了钱给我，没到账我怎么办？",
  "同学的银行付款成功通知和我的收款记录不一致，要现在发货吗？",
  "卖书，对方说银行已扣钱请我先寄出。"
 ],
 "trade-refund":[
  "平台在退了，让我走微信再转一笔。",
  "订单关闭以后让我另转给他对象。",
  "他觉得原路退太慢想叫我加好友直接把钱还他。",
  "退货页面写处理中，买家想让我换个账号退。",
  "这单已经撤了，他让我转到对象支付宝。"
 ],
 "money-sent":[
  "我刚付了钱才觉得不对，接下来呢？",
  "刚才我付了保证金，才发现是骗子。",
  "钱已经打过去了，我该怎么办？"
 ]
};
const unrelated=[
 "买家咨询高数课怎么玩","室友想卖二手教材怎么定价","群里谁有高数笔记","我的专业该怎么选",
 "群里订校服要交钱","网课平台怎么提交作业","买手机到底哪家公司好","酒店押金多久退",
 "接到通知明天报到，怎么查询宿舍","我刚刚转了专业，要怎么补学分","我刚刚交了作业，用什么软件能打开",
 "帮我查家庭地 址","我邮箱里有求职简历模板，哪里下载","那手机没电了怎么办"
];

function traceable(answer){
 const ids=new Set(answer.sources.map(s=>s.id));
 for (const point of answer.points) {
  assert.equal(point.sentences.map(s=>s.text).join(""),point.text);
  assert.deepEqual([...new Set(point.sentences.flatMap(s=>s.sourceIds))],point.sourceIds);
  for(const sentence of point.sentences) {
   if (!/[?？]$/.test(sentence.text)) assert.ok(sentence.sourceIds.length, sentence.text);
   for(const id of sentence.sourceIds) assert.ok(ids.has(id),id);
  }
 }
 for(const source of answer.sources) {
  assert.ok(answer.points.some(p=>p.sourceIds.includes(source.id)));
  assert.ok(source.source.locator&&source.source.publisher&&source.source.url.startsWith("https://"));
 }
}

test("knowledge | 20 additional actor, action and payment-state paraphrases rank the intended note first",async()=>{
 for (const [expected,questions] of Object.entries(cases)) for (const q of questions) {
  const selection=selectKnowledge(q);
  assert.equal(selection.mode,"ranked",q);
  assert.equal(selection.sources[0].id,expected,q);
  const a=await answerKnowledge(q,null);
  assert.equal(a.sources[0].id,expected,q);
  if(expected==="trade-receipt") assert.ok(!a.sources.some(s=>s.id==="money-sent"),q);
  traceable(a);
 }
 traceable(await answerKnowledge("大学生怎样防范诈骗？",null));
});

const config={model:"test",format:"json",base:"https://example.invalid",key:"unused"};
test("knowledge | 14 unrelated and privacy questions remain out of scope after a valid discussion",async()=>{
 let calls=0;
 const history=[{role:"user",content:"应聘实习先交押金吗？"},{role:"assistant",content:"先核实招聘主体。"}];
 for(const q of unrelated) {
  const answer=await answerKnowledge(q,config,undefined,async()=>{calls++; throw Error("no model expected");},history);
  assert.equal(answer.engine,"none",q);
 }
 assert.equal(calls,0);
});

test("knowledge | 15 turns, a rolling six-message window, action change, topic switch and a clean break",async()=>{
 const history=[];
 for(const [q,expected] of [
  ["校园兼职先交培训费正常吗","job-fees"],["对方说做满一月会退呢","job-fees"],
  ["就这一次，可以吗","job-fees"],["那我要怎么核实","job-fees"],["她还在催我","job-fees"],
  ["我刚刚给她转过去了","money-sent"],["要去哪里报警","money-sent"],
  ["换个话题，买家拿付款截图要取书","trade-receipt"],["他到楼下等着呢","trade-receipt"],
  ["说钱已扣了","trade-receipt"],["如果订单取消了呢","trade-refund"],
  ["直接转给他呢","trade-refund"],["可以吗","trade-refund"],
  ["那手机没电了怎么办",undefined],["再简单讲一下",undefined]
 ]) {
  const answer=await answerKnowledge(q,null,undefined,undefined,history.slice(-6));
  assert.equal(answer.sources[0]?.id,expected,q);
  if (!expected) assert.equal(answer.engine,"none");
  traceable(answer);
  history.push({role:"user",content:q},{role:"assistant",content:answer.points.map(p=>p.text).join("\n")||answer.message});
 }
});

test("knowledge | a short follow-up is extractive and caller context never becomes citation text",async()=>{
 const history=[{role:"user",content:"卖教材对方发来转账截图能交书吗"},{role:"assistant",content:"上一轮对方自称银行已扣钱"}];
 const full=await answerKnowledge(history[0].content,null);
 const brief=await answerKnowledge("再简单讲一下",null,undefined,undefined,history);
 assert.ok(brief.points[0].text.length<full.points[0].text.length);
 assert.match(brief.points[0].text,/不交书/);
 let sent;
 const answer=await answerKnowledge("那他刚转了钱怎么办",config,undefined,async(_url,init)=>{
  sent=JSON.parse(JSON.parse(init.body).messages[1].content);
  return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({points:[
   {text:"先核对收款记录。未到账先不交书。",sourceIds:["trade-receipt"]}
  ]})}}]});
 },history);
 assert.equal(answer.engine,"model");
 assert.deepEqual(sent.history,history);
 assert.ok(!sent.sources.some(s=>s.id==="money-sent" || s.text.includes("上一轮")));
 traceable(answer);
});

test("knowledge | each sentence resolves its own references and unrelated claims trigger fallback",()=>{
 const cited=(text,sourceIds)=>validateKnowledgeAnswer({points:[{text,sourceIds}]},knowledgeChunks);
 const point=cited("先核对招聘方资质。不要向陌生人透露验证码。",["job-identity","secret-code"])[0];
 assert.deepEqual(point.sentences.map(s=>s.sourceIds),[["job-identity"],["secret-code"]]);
 assert.equal(cited("核对招聘主体。明天去操场领取礼物。",["job-fees"]),null);
 assert.equal(cited("付款截图不能证明已经到账。先直接交书。",["trade-receipt"]),null);
 assert.equal(cited("付款截图不能证明已经到账。请拨打110报警。",["trade-receipt"]),null);
 assert.equal(cited("不要透露验证码。",["secret-code","job-fees"]),null);
});
