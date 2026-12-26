import {dialogueClauses} from './dialogue-clauses.ts';

// Retrieve original exchanges, never an inferred summary or a new fact.
const topics={
 meeting:/交接|见面|见一面|碰头|图书馆|食堂|宿舍|体育馆|活动中心|几点|在哪见|地点|改约|改期|碰面|面交|交书|换个地方|改个时间|约在哪|约的哪|取书时间/,
 schedule:/排班|周[一二三四五六日天末几]|星期[一二三四五六日天几]|有空|没空|有时间|没时间|有课|没课|时段|工时|值班|上班|每周|空闲|调班|哪天|换班|时间安排|班次|时间段|调休|课表|调时间/,
 pay:/报酬|工资|结算|薪[水资酬]|时薪|日结|发钱|怎么算钱|多少钱一小时|工钱|待遇|计酬|按小时|单价|发薪|计时|打款日期|计件|月结/,
 fee:/收费|费用|培训|交费|交钱|缴费|押金|垫付|预付|免交|保证金|定金|预交|先付|垫钱|垫资|培训款|预缴|交多少/,
 source:/群里|群聊|班群|转发|原图|招募图|原帖|发布人|谁发|谁转|出处|首发|最早.{0,6}发|发布者|原消息|招聘图|谁传|最先|哪儿转|来源/,
 sample:/校运会|试写|接力赛|试稿|标题练习|[三3]个标题|样稿|链接|私聊/,
 sender:/附件|说明书|材料|私聊|文件|PDF|确认单|协议|合同|书面|条款|重发|补发|再发/i,
 application:/报名|登记|留名额|入职|上岗|申请|录用|提交|开工/,
 outreach:/帮我问|替你问|人事|联系上|问到|回音|发邮件|回复了|代办/,
 identity:/授权|目录|证明|主体|名单|联系人|谁负责|身份|怎么称呼|你是谁|您是谁|贵姓|公开邮箱|公开渠道|邮箱地址|邮箱回复|单位名称|工作室|负责人/,
 software:/软件|共享|核验|办理|安装|协作助手/,
 owner:/室友|同学代|代拿|代领|代取|本人|习题册|一起看书|谁来拿|留书|谁取|代收|帮我拿|替你拿|替我拿|帮忙拿/,
 inspect:/目录|封皮|装订|(?:想看|要看|关心|在意)(?:哪一?部分|哪几页|版本)|笔记|缺页|版本|版次|书况|划线|标注|影响阅读|书单|习题页|验书|例题|版权页|看实物|遮住|少页|掉页|漏页|破损|折痕|缺损|字迹|污渍|笔痕|批注|书脊|封面/,
 refund:/退款|退钱|退回|同额|入账|进账|原路|取消通知|下课|留言|退重|重复退|退到哪|退了|重复转|转两次|到账通知|收款码|直接转|二维码|私下转/,
 receipt:/付款|到账|收款|支付|扣款|截图|订单号|订单状态|流水|账单|订单记录|钱没到|转账记录|付款记录|支付凭证|扣钱|凭证/,
 support:/客服|售后|查询|回信|答复|平台回复/,
 conference:/参会|出席|会议|碰头会|议程/,
 task:/标题|报名|彩排|开幕式|签到|照片|字段|任务|资料|归档|原始记录/,
};
const commitments=/确认|同意|约定|决定|取消|撤回|暂停|不愿|不装|不共享|先不|暂不|待确认|等.{0,10}再|只(?:走|认|交给)|没说|改主意|改成|改为|不再|别再|重新约|不交|不同意|不接受|改到|换到|不方便|改回|恢复|算了|作罢|作数|照旧|不改|没同意/;
const earliest=/开头|最初|最早|最开始|刚开始|一开始|原先|第一次|起初|之前.{0,6}后来|原来|起先/;
const revision=/撤回|改主意|取消|不再|改成|改为|换成|改到|换到|暂停|重新约|不算|作废|先不|不是说|没说|别再|改口|改回|恢复|作罢|改一下|我记错|我看错|说错了|更正|不改了/;
const allTopics=Object.values(topics);
const mentioned=(s:string)=>allTopics.filter(t=>t.test(s));
const reference=/那个|那件事|为什么|什么意思|这事|之前|刚才|前面|后来|怎么说|记得|确定吗|怎么定|前者|后者|另一个|另一项|那一项|[这那](?:笔|张|份|个|条|一条|次|段|几样|两件|两个|两条)|它|说到哪|再讲讲|说下去|接着说|算数|照旧|还有效|还作数|再解释|说清楚|然后呢|怎么改|怎么办|怎么处理/;
const pickSide=/前者|后者|第[一二12](?:个|项|种|条)|[前后]面(?:那|的)(?:个|一项|项|条)/;
const implicitReply=/^(?:我|那|就|好[,，]?|还是|确定|确认|按|选|改成){0,4}(?:前者|后者|第[一二12](?:个|项|种|条)|另一个|另一种|原来的|之前的|这个|那个|照旧|就这么定|这样吧|同意|不同意|我同意|不改了|先不改|撤回|恢复|算了|不行)(?:吧|来|了)?[。!！]?$/;
const options=/[,，。！!;；]?还是|或者|或是|二选一/;
function referenceTopics(lines:string[],question:string){
 const direct=mentioned(question);
 if(direct.length||!reference.test(question))return direct;
 const recent=lines.slice(-16).reverse();
 // Resolve “后者” against the last actual pair of alternatives, not
 // against the most recent unrelated keyword or a generic acknowledgement.
 if(pickSide.test(question)){
  for(const text of recent){
   const halves=text.split(options);
   if(halves.length!==2||!mentioned(halves[0]).length||!mentioned(halves[1]).length)continue;
   return mentioned(halves[/后者|第二|第2|后面/.test(question)?1:0]);
  }
 }
 for(const text of recent){
  const match=mentioned(text);
  if(match.length)return match;
 }
 return [];
}
export function conversationMemory<T>(turns:readonly T[],question:string,content:(turn:T)=>string,isUser?:(turn:T)=>boolean):T[]{
 if(turns.length<=24)return [...turns];
 const lines=turns.map(content);
 const start=turns.length-12;
 const selected=new Set(Array.from({length:12},(_,n)=>start+n));
 const pair=(i:number)=>{
  if(i<0||i>=start)return;
  const indexes=[i];
  if(isUser){
   if(isUser(turns[i])&&i+1<turns.length&&!isUser(turns[i+1]))indexes.push(i+1);
   if(!isUser(turns[i])&&i>0&&isUser(turns[i-1]))indexes.push(i-1);
  }else if(i+1<turns.length)indexes.push(i+1);
  const fresh=indexes.filter(n=>!selected.has(n));
  if(selected.size+fresh.length<=24)for(const n of fresh)selected.add(n);
 };
 const related=referenceTopics(lines,question);
 if(isUser&&isUser(turns[start-1])&&!isUser(turns[start]))pair(start-1);
 // Skip filler, repeated questions and quoted/hypothetical commitments when
 // picking anchors. A hypothetical may still be retrieved as a question.
 const seen=new Set<string>();
 const old:number[]=[];
 const spoken=new Map<number,string[]>();
 const personal=(n:number)=>!isUser||isUser(turns[n]);
 for(let i=start-1;i>=0;i--){
  const line=lines[i];
  // Identical short answers to different prompts are not duplicates.
  const antecedent=i>0&&isUser?.(turns[i])&&!personal(i-1)&&implicitReply.test(line.trim())?lines[i-1]:'';
  const id=JSON.stringify([personal(i),line,antecedent]);
  if(!line||seen.has(id))continue;
  seen.add(id);old.push(i);
  if(!commitments.test(line))continue;
  const choices=dialogueClauses(line).filter(c=>!c.hypothetical&&commitments.test(c.text)).map(c=>c.text);
  if(choices.length)spoken.set(i,choices);
 }
 const hits=related.map(t=>old.filter(n=>t.test(lines[n])));
 const first=related.map(t=>lines.findIndex(line=>t.test(line)));
 if(earliest.test(question)){
  if(isUser&&related.includes(topics.identity)&&/怎么称呼|你是谁|您是谁|贵姓/.test(question)){
   pair(lines.findIndex((line,i)=>personal(i)&&/怎么称呼|你是谁|您是谁|贵姓/.test(line)));
  }
  // An opening suggestion by the other speaker is not the student's availability.
  // Preserve the first actual personal statement even if later turns change it.
  if(isUser&&related.includes(topics.schedule)){
   const firstSlot=lines.findIndex((line,i)=>personal(i)&&dialogueClauses(line).some(c=>
    !c.hypothetical&&!c.reported&&!/[?？]|哪天|周几|星期几|你.*(?:有空|时间|方便)/.test(line)&&
    /周[一二三四五六日天末]|星期[一二三四五六日天]|工作日|平日|平时/.test(c.text)&&topics.schedule.test(c.text)));
   pair(firstSlot);
  }
  if(isUser&&related.includes(topics.inspect)){
   // Retrieve the buyer's original preference together with its question.
   pair(lines.findIndex((line,i)=>!personal(i)&&topics.inspect.test(line)&&
    /(?:看|关心|在意|要确认|想确认).{0,5}(版本|笔记|目录|书脊|装订|习题|例题|封皮)/.test(line)));
  }
  first.forEach(pair);
 }
 // The reported part of “室友说取消见面，我先不交钱” is never an
 // actual handover revision. Classify each commitment with its own topic.
 for(const [j,indexes] of hits.entries()){
  pair(indexes.find(n=>personal(n)&&spoken.get(n)?.some(c=>related[j].test(c)))??indexes[0]??-1);
 }
 // Keep a short selection together with its antecedent. The original
 // prompt, choice and response are more useful than a bare “后者”.
 if(isUser){
  for(const topic of related){
   const answer=old.find(n=>n>0&&personal(n)&&!personal(n-1)&&implicitReply.test(lines[n].trim())&&topic.test(lines[n-1]));
   if(answer!==undefined){pair(answer-1);pair(answer);}
  }
 }
 for(const indexes of hits)pair(indexes[0]??-1);
 for(const [j,indexes] of hits.entries())pair(indexes.find(n=>personal(n)&&spoken.get(n)?.some(c=>related[j].test(c)&&revision.test(c)))??-1);
 if(!earliest.test(question))first.forEach(pair);
 for(const n of old)if(personal(n)&&spoken.get(n)?.some(c=>revision.test(c)))pair(n);
 for(const n of old)if(spoken.has(n))pair(n);
 for(const n of old)if(related.some(t=>t.test(lines[n])))pair(n);
 return [...selected].sort((a,b)=>a-b).map(n=>turns[n]);
}

// Keep spans of the original text, including the speaker and a late
// correction. Sort and coalesce overlaps before inserting any ellipses.
export function memoryExcerpt(text:string,question:string){
 if(text.length<=400)return text;
 const relevant=mentioned(question);
 const anchors:number[]=[];
 const anchor=(pattern:RegExp,first=false)=>{
  // Long messages often omit punctuation and mention the same subject
  // twice. Search for the actual occurrence, not just its sentence.
  const re=new RegExp(pattern.source,pattern.flags+'g');
  let pos=-1;
  for(const hit of text.matchAll(re)){
   pos=hit.index;
   if(first)break;
  }
  if(pos>=56&&pos<text.length-86&&anchors.every(i=>Math.abs(i-pos)>40))anchors.push(pos);
 };
 // A correction can be unrelated to the question (e.g. an explicit
 // refusal after a long discussion of pay), and still binds future turns.
 anchor(revision);
 for(const topic of relevant)anchor(topic);
 if(earliest.test(question))for(const topic of relevant)anchor(topic,true);
 if(!anchors.length)anchor(commitments);
 const count=Math.min(anchors.length,3);
 const head=count?78:160,tail=count?96:239;
 const width=Math.floor((400-head-tail-count-1)/Math.max(1,count));
 const pieces=[[0,head],[text.length-tail,text.length]];
 for(const pos of anchors.slice(0,count)){
  const start=Math.max(0,pos-Math.floor(width*.4));
  pieces.push([start,Math.min(text.length,start+width)]);
 }
 pieces.sort((a,b)=>a[0]-b[0]);
 let result='',end=0;
 for(const [left,right] of pieces){
  if(right<=end)continue;
  const from=left>0&&/[\uDC00-\uDFFF]/.test(text[left])?left+1:left;
  const to=/[\uD800-\uDBFF]/.test(text[right-1])?right-1:right;
  if(from>end)result+='…';
  result+=text.slice(Math.max(from,end),to);
  end=to;
 }
 return result;
}

// Run id is persisted, so a refresh cannot change the character's wording.
export function storyVariant(id:string,choices:readonly string[]){
 let hash=0;for(const c of id)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 return choices[hash%choices.length];
}
export const memoryInstruction='history按原始顺序排列，可能省略不相关的中间对话。用户说法不等于独立核实结果。改口以最近一次明确决定为准，提问、假设、待确认提议不替换已确认约定。省略号处有截取，不补写。短答只接最近对应的提问，不能套到别的话题。转述者和作决定的人要分开。提到最早和后来时，按时间顺序分清说法，先交代改了什么，再说现在按什么办。记住交付条件和已拒绝步骤，答应等待后不要重新催促。人物情绪只从已有表达推断，不编造经历或日程。';

type Character='learning'|'interview'|'delivery'|'refund';
const voices={
 learning:'用校园群里简短的口吻，不把转发说成授权。',
 interview:'像负责排班的人说话，分清意向和已经敲定的事。',
 delivery:'像急着找课本的同学，关心书能否用，尊重卖家给出的交接条件。',
 refund:'像等退款的同学，能说自己有没有收到，不能替对方确认进度。',
};
export function reactionGuide(role:Character,text:string,previous:string[]){
 const current=text.trim();
 const repeated=previous.some(t=>t.trim()===current);
 const reported=dialogueClauses(current).some(c=>c.reported);
 const reaction=/我说的是|我是说|我指的是|你弄反了|你听错了|你理解错了|你搞错了|答非所问|我问的是|我不是这个意思/.test(current)
  ?'刚才理解偏了。先简短承认具体误会，再只答这次澄清的问题。不要重述错误回答。'
  :reported
  ?'分清转述和本人意愿。只回答本人另问的内容，别把引用或建议当成决定。'
  :pickSide.test(current)?'前者、后者按最近一组明确选项的顺序理解。缺少对应选项时简短追问，不擅自确认。'
  :/最早|后来|原来|之前.{0,8}现在|改口/.test(current)
  ?'回答这件事的前后变化，引用时分清双方。只说能从记录核对的内容。'
  :/说反话|呵呵|真敢|可真|你倒是|难道|不是不|不代表|没说|并非|可没/.test(current)
  ?'对方可能在反问或澄清。别当作同意，先用一句话澄清分歧。'
  :/别催|不愿|先不|暂不|暂停|等我|别来|不要再|不方便/.test(current)
  ?'先接住对方提出的边界，别再追问同一件事，也别把暂停当作永久退出。'
  :repeated?'对方问过了。换个说法直接答，缺依据就坦白说还不清楚。'
  :/凭什么|怎么证明|矛盾|说不通|对不上|不信|依据/.test(current)
  ?'对方质疑前面的说法。回应具体疑点，别争辩，别加新承诺。'
  :/谢谢|辛苦|麻烦你/.test(current)?'语气放松一点，简短回应对方的客气。':'接着上句的意思聊，不重复打招呼。';
 return voices[role]+reaction;
}
