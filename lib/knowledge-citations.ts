import type {KnowledgeChunk} from "./knowledge.ts";

export type KnowledgeSentence={text:string;sourceIds:string[]};
export type KnowledgePoint=KnowledgeSentence&{sentences:KnowledgeSentence[]};

export function sentencesOf(text:string) {
 return text.trim().split(/(?<=[。！？；!?])(?=[^”’」』。！？；!?])|\n+/u).map(s=>s.trim()).filter(Boolean);
}

export function joinSentences(sentences:KnowledgeSentence[]):KnowledgePoint {
 return {
  text:sentences.map(s=>s.text).join(""),
  sourceIds:[...new Set(sentences.flatMap(s=>s.sourceIds))],
  sentences
 };
}

// Expose the exact reviewed note and its locator to the reader. Matching
// Chinese bigrams only checks for a topic anchor, not logical entailment.
const generic=new Set("可以 不要 需要 我们 对方 通过 自己 不能 应该 如果 一个 是否 已经 进行 情况 建议 可能 时候 因为 说明 而是 不等 这类 这是 这个 并不 你的 他们 这样".split(" "));
function anchorScore(text:string,source:KnowledgeChunk) {
 const words=text.toLowerCase().match(/[\u3400-\u9fff]{2,}|[a-z0-9]+/g)??[];
 const terms=new Set(words.flatMap(w=>Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))));
 const note=[source.heading,source.text,...source.tags].join(" ").toLowerCase();
 let score=0;
 for (const term of terms) if (!generic.has(term) && note.includes(term)) score++;
 return score;
}

const topics=[/共享屏幕|屏幕共享/,/验证码|动态口令/,/报警|警方|公安/,/贷款|借贷/,/银行卡|银行账户/,/退款|售后/,/培训费|保证金|押金/,/交书|交货|发货/];
const institutions=/市场监管|人社|工商局|劳动监察|教育局|教育部门|公安机关|派出所|银行客服|平台客服|学校老师|消协|消费者协会/g;

export function citeModelPoint(text:string,citations:KnowledgeChunk[]) {
 const sentences:KnowledgeSentence[]=[];
 for (const sentence of sentencesOf(text)) {
  const matches=citations.map(source=>({source,score:anchorScore(sentence,source)}));
  const best=Math.max(...matches.map(m=>m.score));
  const cited=matches.filter(m=>m.score>0 && (m.score>=best/2 || topics.some(topic=>topic.test(sentence)&&topic.test(m.source.text)))).map(m=>m.source);
  const notes=cited.map(s=>s.text).join(" ");
  // A referral to an institution absent from the note is dropped in full.
  if ((sentence.match(institutions)??[]).some(name=>!notes.includes(name)&&!(name==="学校老师"&&/学校/.test(notes)&&/老师/.test(notes)))) continue;
  // A follow-up question asks the user for context. It is not evidence.
  const clarification=/[?？]$/.test(sentence) && /(?:是否|有没有|已经|要求你|你有|让你|具体|对方.{0,8}吗)/.test(sentence);
  if (!clarification) {
   if (!cited.length || topics.some(topic=>topic.test(sentence)&&!topic.test(notes))) return null;
   const numbers=new Set(notes.match(/\d+(?:\.\d+)?/g)??[]);
   if ((sentence.normalize("NFKC").match(/\d+(?:\.\d+)?/g)??[]).some(n=>!numbers.has(n))) return null;
  }
  sentences.push({text:sentence,sourceIds:clarification?[]:cited.map(s=>s.id)});
 }
 const point=joinSentences(sentences);
 // Every declared source must have supported a claim in at least one sentence.
 return point.sourceIds.length && citations.every(s=>point.sourceIds.includes(s.id)) ? point : null;
}

export function notePoint(source:KnowledgeChunk,query:string) {
 const all=sentencesOf(source.text);
 const example=all.findIndex(s=>/原创.*(?:例子|示例)/.test(s));
 const action=all.filter(s=>/应当|应先|应暂停|先从|应在|应尽|先不|不要|核实|先停止|请|核对|保存/.test(s));
 const personalExample=(source.id==="job-fees" && !/课|工牌|报销|工装|工服|胸牌|垫|资料|买|试用/.test(query)) ||
  (source.id==="job-identity" && !/学校|校园|海报|授权|盖章|代表|社团/.test(query));
 let lines=personalExample && example>0 ? all.slice(0,example) : all;
 if (/再简单|说简单|简单点|一句话|简短|简洁/.test(query)) {
  lines=[all.find(s=>/不交书|不发货|不扫|应暂停|110|通俗地说/.test(s))??all[0]];
 } else if (/举.{0,3}例|举个|举一个|举例/.test(query) && example!==-1) {
  lines=all.slice(example);
 } else if (/核实步骤|具体怎么核|要怎么核|核实方法/.test(query) && action.length) {
  lines=action;
 }
 return joinSentences(lines.map(text=>({text,sourceIds:[source.id]})));
}
