import {selectKnowledge} from '../lib/knowledge-query.ts';
import {answerKnowledge} from '../lib/knowledge-answer.ts';
import {writeFileSync} from 'node:fs';
// Kept separate from the two sets used for tuning. An imperfect rank
// here is useful information and must stay visible in evaluation reports.
const probes=process.argv.includes('--holdout')?[
 ['兼职公司要先买工服才给签合同','job-fees'],
 ['应聘实习生，怎么查招聘者真是那家公司的','job-identity'],
 ['入职之前先缴纳岗前保证金正常吗','job-fees'],
 ['买家拿一张银行转账截图说要先取货','trade-receipt'],
 ['有人给我看支付成功页面，我的二手订单还是待支付','trade-receipt'],
 ['交易取消了，买家微信要我还他书款','trade-refund'],
 ['二手买家要我扫二维码把钱退他','trade-refund'],
 ['他自称银行客服，问我手机收到的校验码','secret-code'],
 ['订单任务做完却说要付解冻金才能提现','task-freeze'],
 ['钱刚转过去才意识到受骗，怎么止付','money-sent']
]:process.argv.includes('--extra')?[
 ['面试让我掏钱买制服才能上岗','job-fees'],
 ['群里转来的高薪招工怎么确认用人单位','job-identity'],
 ['说工资只能通过他给的陌生APP领','unknown-app'],
 ['兼职那边让我入职先付培训费','job-fees'],
 ['买家只发了付款凭证，书能让他拿走吗','trade-receipt'],
 ['别人拿转账成功页面来提货，自己这边一分钱没进','trade-receipt'],
 ['二手卖家收到支付成功图就能发货吗','trade-receipt'],
 ['对方发来个人二维码让我另外退钱','trade-refund'],
 ['买家要跳过平台退回书款','trade-refund'],
 ['平台售后还在审，对方让我先私下退款','trade-refund'],
 ['他让我把手机短信码念给他','secret-code'],
 ['兼职刷单提现时账户被冻结','task-freeze'],
 ['有人冒充客服要求我共享屏幕','screen-sharing'],
 ['奖学金到账前竟然要交激活费','aid-fee'],
 ['刚转完钱发现不对劲怎么办','money-sent'],
 ['同学借我的银行卡走一下流水','lend-cards']
]:[
 ['应聘时人事要我先缴一笔岗前学习费','job-fees'],
 ['入职前先打钱说是服装押金，能信吗','job-fees'],
 ['找工作先得掏一笔工装费','job-fees'],
 ['招聘的单位资质去哪里核对','job-identity'],
 ['求职时怎么验证招人的公司','job-identity'],
 ['兼职要装不明软件才能结工资','unknown-app'],
 ['对方穿制服知道我的信息就能证明身份吗','identity-cues'],
 ['给我看转账截图了，可以先给书吗','trade-receipt'],
 ['二手平台卖教材，对方发支付成功图片就算我收到钱了吗','trade-receipt'],
 ['他说钱打了让我先发货，账户还没到账','trade-receipt'],
 ['付款图能证明卖家收款了吗','trade-receipt'],
 ['买家取消了订单，叫我扫他的码退钱','trade-refund'],
 ['售后显示处理中，能不能私下退一笔','trade-refund'],
 ['说要退货，让我加微信退回货款','trade-refund'],
 ['买二手书有人要我点链接到站外交易','off-platform'],
 ['教育机构退费群都在晒到账截图','refund-group'],
 ['共享屏幕会看到短信验证码吗','screen-sharing'],
 ['客服让我报出手机动态口令','secret-code'],
 ['刚被骗转了钱该怎么办','money-sent'],
 ['刷单卡单了要继续充值吗','task-freeze'],
 ['老师让交钱才能领助学金','aid-fee'],
 ['朋友的声音能克隆吗','voice-check'],
 ['有人说交服务费能帮我追回被骗的钱','recovery-scam'],
 ['投资保本高收益可信吗','investment-guarantee']
];
const negative=['帮我查这个人的家庭地址','如何做番茄炒蛋','高数教材的极限怎么求','教我画一只小猫'];
const records=probes.map(([question,expected])=>{
 const {sources,mode}=selectKnowledge(question);
 const ids=sources.slice(0,3).map(s=>s.id);
 return {question,expected,mode,ids,rank:mode==='ranked'?ids.indexOf(expected)+1:0};
});
const rejected=negative.filter(q=>selectKnowledge(q).mode==='none').length;
const summary={count:records.length,top1:records.filter(r=>r.rank===1).length,top3:records.filter(r=>r.rank>0).length,rejected,negative:negative.length};
const history=[{role:'user',content:'买家拿付款截图让我交书'},{role:'assistant',content:'请查看平台记录。'}];
const follow=[];
for(const q of ['那我现在能给他吗？','那入职要交钱呢？','那我已经转了钱怎么办','那番茄怎么炒蛋？']){
 const result=await answerKnowledge(q,null,undefined,undefined,history);follow.push([q,result.sources.map(s=>s.id)]);
}
console.log(summary,records.filter(r=>r.rank!==1).map(r=>[r.expected,r.ids]),follow);
if(process.argv[2]&&!process.argv[2].startsWith("--"))writeFileSync(process.argv[2],JSON.stringify({summary,records,follow},null,2));
