import assert from 'node:assert/strict';
// 只用虚构问题和内存存储。云模型配置为 null，不读密钥，不修改本机学习记录。
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = resolve('.');
const getLib = name => import(pathToFileURL(resolve(root, 'lib', name + '.ts')).href);
const { answerKnowledge } = await getLib('knowledge-answer');
const { selectKnowledge } = await getLib('knowledge-query');
const { loadDemoRecords, clearDemoRecords, sampleRecords, DEMO_KEY } = await getLib('demo-records');
const { learningKey } = await getLib('learning');
const { scenarioRecords } = await getLib('scenario-records');
const { verificationSeries } = await getLib('verification-series');
const { acceptsTradePause } = await getLib('trade-conversation');

// 每题只标出一个优先期望条目。定向排错样本不代表所有问法。
const questions=[
['job-fees','群里招人说报到前先垫两百块的工牌钱，过了试用期就退，能去吗？'],
['job-fees','对方说这不是押金，是先自己掏钱买一套上岗用的资料，做满一周会返。'],
['job-fees','找兼职，叫我先垫三百买课，干满十单才报销，这正常吗？'],
['job-identity','招聘海报上盖了章，我该去哪确认这个人有权替学校招人？'],
['trade-receipt','买家说钱已经扣了，给我看了手机银行的回单，我这头没进账，能把书给他吗？'],
['trade-receipt','同学发来一张扣款成功的图，我这里还是等他付，他人已经到楼下了，书给吗？'],
['trade-receipt','二手教材面交，他亮了付款成功页面，我自己这边还是未支付，要给书吗？'],
['trade-refund','订单已经取消，他让我把二十八打到他室友的收款码上，可以吗？'],
['trade-refund','买家说售后那边太慢，让我先加他好友把书钱退给他，行吗？'],
['trade-refund','他说平台退得慢，让我私下先转回去，之后多退了再还我。']]
const results = [];
for (const [expected, question] of questions) {
  const { sources, mode } = selectKnowledge(question);
  const answer = await answerKnowledge(question, null);
  const top3 = mode === 'ranked' ? sources.slice(0,3).map(s => s.id) : [];
  results.push({
    question, expected, mode, top3, top1Hit: top3[0] === expected,
    engine: answer.engine, cited: answer.sources.map(s => s.id),
    firstAnswer: answer.points[0]?.text ?? answer.message
  });
}
const store = new Map();
const storage = {
  setItem: (k, v) => store.set(k, v),
  getItem: k => store.get(k) ?? null,
  removeItem: k => store.delete(k)
};
loadDemoRecords(storage);
const {jobs,trades} = sampleRecords(storage.getItem(DEMO_KEY));

const series = verificationSeries(scenarioRecords(jobs,trades));
clearDemoRecords(storage);
const learning = JSON.parse(storage.getItem(learningKey) || '{}');
assert.equal(results.filter(x=>x.top1Hit).length,10);
assert.equal(series.find(s=>s.title==='群内招聘')?.points.length,5);
assert.equal(store.size,0);
console.log(JSON.stringify({
  scope: '定向口语样本，每句单独提问，仅评知识问答的本地排序与无模型回答。演示记录使用空白内存存储。',
  node: process.version,
  counts: {
    questions: results.length, top1: results.filter(x=>x.top1Hit).length,
    top3: results.filter(x=>x.top3.includes(x.expected)).length,
    noRetrieval: results.filter(x=>x.mode==='none').length
  },
  results,
  demo: {
    loaded: jobs.length + trades.length,
    remainingStorageKeys: store.size,
    pointsPerGroup: Object.fromEntries(series.map(s=>[s.title, s.points.length])),
    remainingLessons: learning.completed?.length || 0,
    remainingPractice: Object.keys(learning.practice || {}).length
  },
  savedFlashReplyPassesCurrentPauseCheck: acceptsTradePause('没问题，你确认到账后我们再约时间。')
}, null, 2));