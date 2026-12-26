import {dialogueClauses} from './dialogue-clauses.ts';

// Retrieve original exchanges, never an inferred summary or a new fact.
const topics={
 meeting:/交接|见面|见一面|碰头|图书馆|食堂|宿舍|体育馆|活动中心|几点|在哪见|地点|改约|改期|碰面|约在哪|约的哪|取书时间/,
 schedule:/排班|周[一二三四五六日天]|时段|工时|值班|上班|每周|空闲|调班|哪天|换班|时间安排/,
 pay:/报酬|工资|结算|薪[水资酬]|时薪|日结|发钱|怎么算钱|多少钱一小时|工钱|待遇|计酬|按小时/,
 fee:/收费|费用|培训|交费|交钱|缴费|押金|垫付|预付|免交|保证金|先付/,
 source:/群里|群聊|班群|转发|原图|招募图|原帖|发布人|谁发|谁转|出处|首发|最早.{0,6}发|发布者/,
 sample:/校运会|试写|接力赛|试稿|标题练习|[三3]个标题|样稿|链接|私聊/,
 sender:/附件|说明书|材料|私聊|文件|PDF|确认单|协议|合同|那份|重发|补发|再发/i,
 application:/报名|登记|留名额|入职|上岗|申请|录用|提交|开工/,
 outreach:/帮我问|替你问|人事|联系上|问到|回音|发邮件|回复了|代办/,
 identity:/授权|目录|证明|主体|名单|联系人|谁负责|身份|公开邮箱|公开渠道/,
 software:/软件|共享|核验|办理|安装|协作助手/,
 owner:/室友|同学代|代拿|代领|代取|本人|习题册|一起看书|谁来拿|留书|谁取/,
 inspect:/笔记|缺页|版本|版次|书况|划线|标注|影响阅读|书单|习题页|验书|例题|版权页|看实物|遮住/,
 refund:/退款|退钱|退回|同额|入账|进账|原路|取消通知|下课|留言|退重|重复退|退到哪/,
 receipt:/付款|到账|收款|支付|扣款|截图|订单号|订单状态|流水|账单/,
 support:/客服|售后|查询|回信|答复|平台回复/,
 conference:/参会|出席|会议|碰头会|议程/,
 task:/标题|报名|彩排|开幕式|签到|照片|字段|任务|资料|归档|原始记录/,
};
const commitments=/确认|同意|约定|决定|取消|撤回|暂停|不愿|不装|不共享|先不|暂不|待确认|等.{0,10}再|只(?:走|认|交给)|没说|改主意|改成|改为|不再|别再|重新约|不交|不同意|不接受|改到|换到|不方便/;
const earliest=/最初|最早|一开始|原先|第一次|起初|之前.{0,6}后来|原来|起先/;
const revision=/撤回|改主意|取消|不再|改成|改为|换成|改到|换到|暂停|重新约|不算|作废|先不|不是说|没说|别再|改口/;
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
 const all=Object.values(topics);
 let related=all.filter(t=>t.test(question));
 if(!related.length&&/那个|那件事|为什么|什么意思|这事|之前|刚才|前面|后来|怎么说|记得|确定吗|怎么定/.test(question)){
  for(let i=lines.length-1;i>=start&&!related.length;i--)related=all.filter(t=>t.test(lines[i]));
 }
 // Skip filler, repeated questions and quoted/hypothetical commitments when
 // picking anchors. A hypothetical may still be retrieved as a question.
 const seen=new Set<string>();
 const old:number[]=[],actual=new Set<number>();
 for(let i=start-1;i>=0;i--){
  const line=lines[i],id=(isUser?.(turns[i])?'u':'a')+line;
  if(!line||seen.has(id))continue;
  seen.add(id);old.push(i);
  if(commitments.test(line)&&dialogueClauses(line).some(c=>!c.hypothetical&&commitments.test(c.text)))actual.add(i);
 }
 const hits=related.map(t=>old.filter(n=>t.test(lines[n])));
 const first=related.map(t=>lines.findIndex(line=>t.test(line)));
 if(earliest.test(question))first.forEach(pair);
 // Guarantee coverage across topics before spending extra space on any one.
 for(const indexes of hits)pair(indexes.find(n=>actual.has(n)&&(!isUser||isUser(turns[n])))??indexes[0]??-1);
 for(const indexes of hits)pair(indexes[0]??-1);
 for(const indexes of hits)pair(indexes.find(n=>revision.test(lines[n])&&actual.has(n))??-1);
 if(!earliest.test(question))first.forEach(pair);
 for(const n of old)if(actual.has(n)&&revision.test(lines[n])&&(!isUser||isUser(turns[n])))pair(n);
 for(const n of old)if(actual.has(n))pair(n);
 for(const n of old)if(related.some(t=>t.test(lines[n])))pair(n);
 return [...selected].sort((a,b)=>a-b).map(n=>turns[n]);
}

// Retain qualifications at the end of long turns instead of cutting off a correction.
export function memoryExcerpt(text:string,question:string){
 if(text.length<=400)return text;
 const relevant=Object.values(topics).filter(t=>t.test(question));
 const clauses=text.split(/(?<=[。！？!?；;\n])/);
 const best=clauses.findLast(s=>relevant.some(t=>t.test(s))&&s.length<=180);
 const head=text.slice(0,96),tail=text.slice(-112);
 if(best&&!head.includes(best)&&!tail.includes(best)&&!text.endsWith(best))return head+'…'+best+'…'+tail;
 return text.slice(0,160)+'…'+text.slice(-239);
}

// Run id is persisted, so a refresh cannot change the character's wording.
export function storyVariant(id:string,choices:readonly string[]){
 let hash=0;for(const c of id)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 return choices[hash%choices.length];
}
export const memoryInstruction='history按原始顺序排列，可能省略不相关的中间对话。用户说法不等于独立核实结果。改口以最近一次明确决定为准，提问、假设、待确认提议不替换已确认约定。省略号表示原文有截取，不能补写缺失处。转述者和作决定的人要分开。提到最早和后来时，按时间顺序分清说法，先交代改了什么，再说现在按什么办。记住交付条件和已拒绝步骤，答应等待后不要重新催促。人物情绪只从已有表达推断，不编造经历或日程。';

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
 const reaction=/我说的是|我是说|我指的是|你弄反了|你听错了|你理解错了|你搞错了|答非所问|我问的是|我不是这个意思/.test(current)
  ?'刚才理解偏了。先简短承认具体误会，再只答这次澄清的问题。不要重述错误回答。'
  :/室友说|同学说|有人说|朋友说|转述|他让我|她建议/.test(current)
  ?'先分清转述和本人选择，不能把别人的建议算成对方同意，也不要改变原约定。'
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
