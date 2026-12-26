import {knowledgeChunks,retrieveKnowledge} from "./knowledge.ts";
import {hiring, recentLoss} from "./knowledge-intent.ts";

// Normalize only familiar phrasing for retrieval; retain the original question
// for the model. This does not assert that an ambiguous account/person is safe.
export function normalizeKnowledgeQuery(question:string){
 return question.normalize("NFKC").replace(/如何让防范/g,"如何防范")
  .replace(/诈\s+骗/g,"诈骗").replace(/咋(样)?/g,"怎么")
  .replace(/二手买卖/g,"二手交易").replace(/刷单返钱/g,"刷单返利")
  .replace(/视频造假/g,"AI伪造视频").replace(/语音造假/g,"声音克隆")
  .replace(/岗前学习费|岗前学习押金|入职学习费/g,"岗前培训费")
  .replace(/验正码/g,"验证码").replace(/陪训费/g,"培训费");
}
export function isBlockedKnowledgeQuery(question:string){return /人肉|开盒|住址|家庭地址|绕过验证/.test(question.normalize("NFKC").replace(/\s/g,""));}
export function isAntiFraudQuery(question:string){
 return /诈骗|骗局|被骗|受骗|防骗|反诈|防诈|骗术|骗钱|电诈|上当|骗子|被.{0,3}骗|骗人/.test(question)
  ||(/招聘|兼职|二手|购票|门票|客服|转账|贷款|借钱|投资|奖学金|助学金/.test(question)&&/真假|假的|靠谱|可靠|可疑|安全|可信|风险|核实|防范|怎么办/.test(question));
}
const overviewIds=["job-fees","small-rewards","off-platform","investment-guarantee","romance-trust","ai-forgery","independent-callback","secret-code","screen-sharing","preserve-records","money-sent"];
export function overviewKnowledge(){return overviewIds.map(id=>knowledgeChunks.find(c=>c.id===id)!);}
export function selectKnowledge(question:string){
 const normalized=normalizeKnowledgeQuery(question);
 if(isBlockedKnowledgeQuery(normalized))return {sources:[],mode:"none" as const};
 const ranked=retrieveKnowledge(normalized).map(r=>r.chunk);
 // A failed lexical match is not the same as missing knowledge. In-scope
 // paraphrases reach the model with the reviewed collection in the SAME call.
 // Broad questions get a diverse overview instead of a single accidental hit.
 const specific=/兼职|招聘|刷单|返利|培训|贷款|校园贷|助学|奖学|资助|游戏|二手|购票|门票|机票|航班|客服|验证码|密码|屏幕|转账|转了|交钱|收费|投资|理财|网友|网恋|借钱|换脸|克隆|公检法|警官|安全账户|报警|报案|证据|追损|追回|沉没|社会工程|被骗后|被骗了|我被|遭遇|怀疑/.test(normalized);
 const focused=ranked.some(c=>["money-sent","trade-receipt","trade-refund","job-fees","job-identity"].includes(c.id));
 const broad=!focused&&isAntiFraudQuery(normalized)&&/如何|怎么|怎样|哪些|什么|注意|识别|防范|防止|避免|常见|套路|预防/.test(normalized)&&!specific;
 if(broad)return {sources:overviewKnowledge(),mode:"overview" as const};
 if(ranked.length)return {sources:ranked,mode:"ranked" as const};
 if(isAntiFraudQuery(normalized))return {sources:knowledgeChunks,mode:"semantic" as const};
 return {sources:[],mode:"none" as const};
}

type Turn={role:"user"|"assistant";content:string};
const explanation=/^(?:再简单|再详细|再讲|举(?:个|一个)|换(?:个|一种)|继续讲|没懂|不懂|还是不懂|这个是什么意思|说简单|说具体|说详细|简单点|具体点|通俗点|能不能举例|把核实步骤讲清楚)/;
const topicShift=/二手|卖书|刷单|投资|贷款|航班|网恋|助学金|奖学金|门票|游戏|退款|退钱|退货|售后|收款码|订单取消|私下转回|换个问题|另一个问题|换个话题/;
const action=/核实|核对|怎么查|查哪|怎么辨|怎么判断|处理|怎么办|付款|退回|返还|退给我|会退|报销|能退|保证金|押金|给他|给她|给对方|交书|交货|发货|拿走|送过去|让他|接下来|追回|可信|靠谱吗|可靠|转了(?:钱|账)|转走|交钱|补款|真的吗|还有呢|怎么回|安全吗|咋办|行不行|可以吗|能信|有风险|有用吗|还是待付|没到账|没进账|凭证|证据|怎么留|保留|留什么|留哪些|什么材料|什么记录|截图|催我|赶时间|来不及|还没付|没转|先不付|没给钱|到楼下|到门口|在等|等着|来取|催着|扣(?:款|了)|等(?:着)?付|说已付|转给|报警|求助|止付|还没交|没付|要交|签收|先垫|电子回单|原路退|能相信|付过|要转钱/;
const sameCase=/^(?:那|所以|然后|接下来|我|他|她|对方|人家|这|可|但|如果|假如|就|还|能|已经|刚|转了|钱|怎么|如何|怎样|具体|该|需要|要是|要|先|应该|现在|直接|报警|求助|止付|到底|为什么|只|是不是|有哪些|有什么|留|没|还是|等|说是|万一|给|付|再|有|能否|可以|还有|确认|确定|说|钱|这次|刚|万一|可不可以)/;

function continuation(q:string) {
 if (q.length>80 || isBlockedKnowledgeQuery(q)) return false;
 if (explanation.test(q) && !/换个(?:话题|问题)/.test(q)) return true;
 if (hiring.test(q) || topicShift.test(q)) return false;
 // Generic questions are continuations only if the whole request is elliptical.
 // “那今天下雨怎么办” contains a generic verb but introduces a new subject.
 const short=q.replace(/[?？!！。，,\s]/g,"").replace(/^(?:那|所以|然后|接下来)?(?:这种情况|这样|这个|这)?(?:我)?(?:现在|具体|到底)?(?:应该|该|还|就)?(?:一次|这一次|这次)?/,"");
 if (/^(?:怎么办|咋办|怎么处理|怎么办才好|有风险吗|行不行|可以吗|有用吗|真的吗|还有呢|能信吗|靠谱吗|安全吗|为什么|接下来|然后|所以)(?:呢|吗|呀|啊)?$/.test(short)) return true;
 return sameCase.test(q) && (action.test(q.replace(/怎么办|怎么处理|咋办|可以吗|行不行|安全吗|靠谱吗|有风险|有用吗/g,"")) || recentLoss(q));
}

export function contextualKnowledge(question:string,history:Turn[]) {
 const q=normalizeKnowledgeQuery(question).trim();
 const direct=selectKnowledge(q);
 const plain={...direct,history:[] as Turn[]};
 if (isBlockedKnowledgeQuery(q)) return plain;
 const sent=recentLoss(q);
 const follow=continuation(q);
 // Never revive a prior conversation across a topic boundary or privacy request.
 const turns=history.slice(-6);
 const index=turns.findLastIndex(t=>t.role==="user" && (!continuation(t.content)||recentLoss(t.content)&&selectKnowledge(t.content).mode==="ranked"));
 const previous=turns[index]?.content ?? turns.findLast(t=>t.role==="assistant")?.content.split("\n")[0];
 const current=turns.slice(Math.max(0,index));
 const earlierTransfer=current.some(t=>t.role==="user" && recentLoss(t.content));
 const prior=follow && previous && !current.some(t=>isBlockedKnowledgeQuery(t.content)) ? selectKnowledge(previous) : null;
 const inherit=!!prior && prior.mode!=="none";
 const selected=inherit && (explanation.test(q) || direct.mode==="none" || direct.mode==="semantic") ? prior : direct;
 const additional=inherit && direct.mode==="ranked" && prior.mode==="ranked" ? prior.sources : [];
 const immediate=direct.sources.filter(s=>direct.mode==="ranked"&&["money-sent","recovery-scam","screen-sharing","secret-code"].includes(s.id));
 if ((sent || earlierTransfer && inherit && !/未转|没(?:有)?转|没付|没交/.test(q)) && (inherit || direct.mode==="ranked") && !immediate.some(s=>s.id==="money-sent")) immediate.unshift(knowledgeChunks.find(s=>s.id==="money-sent")!);
 if (!inherit && !immediate.length) return plain;
 const sources=[...new Map([...immediate,...selected.sources,...additional].map(s=>[s.id,s])).values()];
 const mode=immediate.length?"ranked" as const:selected.mode;
 return {mode,sources:mode==="ranked"?sources.slice(0,3):sources,history:inherit?current:[]};
}
