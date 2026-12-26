// Use combinations of actor, action and state to distinguish similar phrases.
// These are retrieval hints, never facts about the user or new source material.
export const hiring = /求职|应聘|找工作|工作机会|招聘|招募|招人|招工|兼职|实习|面试|入职|人事|上岗|岗前|报到|开工|试用期|岗位|录用|上班|用人单位|招学生|勤工助学|发传单|做促销|当促销|打零工|找活|打工|临时工/;
const jobExpense = /押金|保证金|打钱|学习费|培训费|服装费|工装费|资料费|报名费|工牌费|先.{0,5}(?:交|缴|付|掏|垫|出钱|打款|转钱)|自费|自己(?:先)?(?:出|掏|垫)|垫(?:付|钱|资|款)|交钱|交费|缴费|收费/;
const supplies = /工衣|工牌|胸牌|服装|制服|工装|工服|资料|教材|课程|网课|培训|工具包|工作证/;
const purchase = /掏钱|花钱|付款|自费|自己(?:先)?出|购买|先买|要买|买课|付钱|收钱|认购|垫|报销/;
const verifyEmployer = /查.{0,8}(?:公司|机构|单位|人事|招聘|招工|授权|资质|招募|实习|招人|岗位|出处|来源)|资质|核实|核对|确认|身份|验证|授权|真假|有权|谁派|怎么辨|分辨|可靠吗|靠谱|可信|真的假的|真是|证明|代表|受托|用人单位/;

const payment = /到账|到帐|进账|入账|打款|转账|转帐|付款|支付|收款(?!码)|打钱|钱打|钱.{0,4}转(?:了|给|完|过)|付过|付了|打过钱|已付|付完|扣(?:了|款|钱)|钱.{0,4}扣|汇款|回单|流水|待付|未付|等.{0,3}付|没收到钱|钱.{0,4}没(?:有)?到|转(?:了|过|完)钱/;
const delivery = /交(?:出|付)?(?:书|货)|给书|发货|送货|放货|提货|取货|寄(?:出|走|书|货|快递)|拿走|取走|给(?:他|她|对方)|书.{0,4}给|货.{0,4}给|能交吗|面交|自提/;
const sale = /买家|卖家|二手|卖书|卖教材|卖东西|货款|书款|书钱|订单/;
const proof = /图|凭证|回单|小票|流水|成功页|电子凭据|银行短信|成功通知/;
const cancellation = /(?:订单|交易|这单|单子).{0,5}(?:取消|关闭|撤销|撤单|撤了|撤回)|(?:取消|关闭|撤销).{0,4}(?:订单|交易)|撤单/;
const refund = /退钱|退款|退货|(?:退|还)(?:回|给|他|她|对方|买家){0,3}(?:货款|书款|钱)|(?:书款|货款|钱).{0,4}退(?:他|给|回|她)|私下退|退一笔|售后|退(?:得|的|太|很|好|回|到|多|慢)|多退|转回(?:去|来|给|他|她)|原路退|平台.{0,4}退(?:了|着|呢|完|中|不)/;
const privateRoute = /收款码|二维码|扫.{0,5}码|私下|另(?:外|转)|原路|加.{0,3}好友|微信|支付宝|个人账户|站外|转(?:给|回|到)|打(?:到|给)/;

export function recentLoss(q:string) {
 // “买家说他刚转了钱” is incoming payment evidence. Do not recast it
 // as a loss reported by the user. Treat separate clauses independently.
 return q.split(/[，。！？,!?；;]/u).some(part=>{
  if (/如果|假如|假设|要是|让我|叫我|要我|没(?:有)?(?:付|交|转|打|汇)|尚未|并未|不要|未曾|差点|没敢|准备|刚.{0,3}转(?:了|完|过)?(?:专业|学|班|系|发|车|机|校)|作业|报告|论文/.test(part)) return false;
  const own = part.replace(/^.*(?:买家|卖家|对方|骗子|他|她).{0,6}我(?=把钱|刚|已|也|就|钱|转|付|打|交|汇)/,"我");
  if (/^(?:那|但是|如果|结果|可是|刚才)?(?:买家|卖家|对方|他|她|同学|朋友|室友)|给我转|转给我/.test(own)) return false;
  return /(?:刚|已|才|方才|已经).{0,6}(?:转(?:账|钱|了|走|完|给|到|过)|打(?:款|了钱|给|过去)|汇(?:款|了|过)|付(?:了|完|过|款)|交(?:了|完|过).{0,4}(?:钱|费|金|款|元|块))|转了钱|钱转走|把钱.{0,4}(?:(?:转|汇|打|付|交)(?:了|过|给|出)|给.{1,4}了)|钱.{0,3}(?:打|转|汇)过去了/.test(own);
 });
}

export function knowledgeIntent(q:string) {
 const strong = new Set<string>();
 const suppressed = new Set<string>();
 const work = hiring.test(q);
 const purchaseForWork = supplies.test(q) && purchase.test(q);
 const upfront = work && (jobExpense.test(q) || purchaseForWork);
 const recruiter = work && verifyEmployer.test(q);
 const returnOrder = cancellation.test(q) || refund.test(q);
 const refundTopic = returnOrder && (sale.test(q) || privateRoute.test(q) || /售后|平台|交易/.test(q));
 const handover = delivery.test(q);
 const paid = payment.test(q);
 const receipt = paid && (proof.test(q) || handover || sale.test(q)) && !/退费群|退款群|教育退费|到账群/.test(q);

 if (upfront) strong.add("job-fees");
 if (recruiter && (!upfront || /授权|招聘方|资质|公司|单位/.test(q))) strong.add("job-identity");
 if (refundTopic) strong.add("trade-refund");
 if (receipt && (!refundTopic || handover && /交书|交货|发货/.test(q))) strong.add("trade-receipt");
 const sent=recentLoss(q);
 if (sent && /骗|报警|怎么办|求助|止付|不对|联系不上|失联|追得回|追回|可疑|有问题|后悔|拉黑/.test(q)) strong.add("money-sent");
 if (/保留|保存|留存|留好|整理|收集|留什么/.test(q) && /证据|记录|凭证|材料|截图|聊天|流水/.test(q)) strong.add("preserve-records");

 // A single generic tag (such as “平台”, “群里” or “室友”) is too
 // ambiguous. Require evidence for the corresponding risk in this question.
 if (!work && (!/培训费|押金|保证金|工装费|服装费|入职|岗前|学习费/.test(q) || /酒店|住宿|租房|租车|租赁|房东|宾馆/.test(q))) suppressed.add("job-fees");
 if (!work && !/招聘方|公司资质|核实.{0,4}公司|岗位来源/.test(q)) suppressed.add("job-identity");
 if (!/回拨|来电|电话|号码|独立.{0,4}(核实|渠道)/.test(q)) suppressed.add("independent-callback");
 if (!/晒单|晒.{0,4}(?:图|钱|款|收益|盈利|收入)|返利|收益|佣金|从众|群.{0,8}(?:都说|都在|托儿|骗局|上当|赚|信不信|可信)/.test(q)) suppressed.add("group-proof");
 if (!/声音|语音|变声|克隆|声线|借钱|冒充|熟人的电话/.test(q)) suppressed.add("voice-check");
 if (!/穿.{0,3}制服|说话专业|证件|知道.{0,6}信息|身份|冒充|真实机构/.test(q)) suppressed.add("identity-cues");
 if (!/陌生|不明|隐私|身份信息|泄露|泄漏|结算|报酬|工资|索要|收集|权限|(?:下载|安装|注册).{0,6}(?:软件|应用|app|平台|账号)/.test(q)) suppressed.add("unknown-app");
 if (!/链接|扫码|二维码|站外|私下|脱离|跳过|绕开|离开|补款|交易异常|交易失败|防骗|诈骗|可疑|靠谱吗|风险|安全吗|注意|可信|门票|购票|出票|共享屏幕/.test(q)) suppressed.add("off-platform");
 if (!paid && !/收款记录|交书|交货|发货|到账/.test(q) || refundTopic && !strong.has("trade-receipt")) suppressed.add("trade-receipt");
 if (!returnOrder && !/收款码/.test(q)) suppressed.add("trade-refund");
 if (!/证据|留存|记录|失联|凭证|被骗|求助|报警|举报|维权|保留|保存|留什么|联系不上/.test(q)) suppressed.add("preserve-records");
 if (!sent && !/止付|紧急报警|报案/.test(q)) suppressed.add("money-sent");
 return {strong,suppressed};
}
