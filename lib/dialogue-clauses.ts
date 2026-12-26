// Reported speech and hypotheticals may be discussed, but cannot commit an action.
export function isConditionalPremise(text:string){
 return /^(?:(?:只是|我只是)?问(?:一下)?)?(?:如果|假如|要是|假设)/.test(text)&&!/吗|呢|怎么|怎样|什么|为何|为什么|能不能|能否|是否|可否/.test(text);
}
const narrator=/^(?:刚才|之前|刚刚|刚|听)?(?:我(?:的)?|那个|有个|有位)?(?:室友|舍友|同学|朋友|家长|老师|别人|家里人|对方|买家|卖家|群里有人|有人|他|她|他们|她们)(?:刚才|之前|又|也|刚|跟我|对我|跟你|还)?(?:建议|说|讲|问|提议|叫我|让我|让我转告你|觉得|的意思是|发消息说)|^(?:听说|据说|群里说|转述|举个例子|只是举例|只是打个比方|打个比方|比如说|我(?:只|只是|就是|是在)?(?:举例|打个比方|转述|复述|引用|学他说|学她说|开玩笑))/;
const disclaim=/^(?:这|那)?(?:其实)?我?(?:不是说|没(?:有)?说(?:过)?|没(?:有)?答应|没(?:有)?同意|不是要|并不想|并没有说|只是想问问|只是问一下|没决定|还没决定|还没想好|不是这个意思)|^(?:别当真|说反话|开个玩笑|这不是我说的)/;
const conditional=/如果|假如|要是|假设|能不能不|可不可以不|万一|倘若|假使|假定|除非|假装|假若|要是说/;
const real=/^(?:而是|其实|实际上|现在|可|但|不过)?(?:我(?:自己|本人|们)?)(?:现在|还是|已经|明确|这次|真正|其实)?(?:决定|确认|坚持|选择|只(?:认|走|接受|交给)|不同意|要|想|打算|的意思是|是说|说的是|更想|不想|不打算|不会|不接受|不愿|拒绝|不交|不付)/;
const contrast=/^(?:我(?:刚才)?(?:的意思是|真正想说的是|说的是|是说|要说的是)|而是|是说|我的决定是|实际决定是|我本人决定)/;
const contrastiveDenial=/^(?:我)?(?:不是说|不是要|不是想|不是|并非|没说要|没有说要|并不是说)/;
const protectedQuestion=/^(?:可以|都可以|没问题|好的?|(?:我)?同意.*|就按.*|就这么定了?|那就这样|确认新排班|这两个新时段都可以|确认新安排|刚才说的.*可以|(?:我)?(?:不做了|不交.*|退出.*|取消.*|拒绝.*|不卖了|先不交.*|先走平台|只走.*|撤回.*|不再联系.*|先不见.*|改到.*|确认.*|结束.*))$/;
export function dialogueClauses(input:string){
 const parts=input.normalize('NFKC')
  .replace(/[“「『‘][^”」』’]*[”」』’]|"[^"]*"|'[^']*'/g,'')
  .replace(/(?:但是|但|不过|而且|另外|然后|随后|并且)/g,'，')
  .split(/([，,。！？!?；;\n])/);
 const result:{text:string;hypothetical:boolean;reported?:true}[]=[];
 let hypothetical=false,reported=false;
 for(let i=0;i<parts.length;i+=2){
  const text=parts[i].trim(),end=parts[i+1]??'';
  if(contrast.test(text)||/^(?:现在|其实|实际上)?我(?:本人|自己|现在|还是|明确|决定|的决定|的想法|不同意|没同意|还没决定)/.test(text))reported=false;
  if(/^(?:实际(?:上)?|现在)?(?:我|我们)(?:已经|现在|明确)?(?:决定|明确选择)/.test(text))hypothetical=false;
  if(narrator.test(text))reported=true;
  if(conditional.test(text))hypothetical=true;
  const retracted=disclaim.test(text)||contrastiveDenial.test(text)&&/^(?:而是|我是说|我说的是|我的意思是)/.test(parts[i+2]?.trim()??'');
  const checking=end==='?'&&protectedQuestion.test(text);
  if(text)result.push({text,hypothetical:hypothetical||checking||reported||retracted,...(reported?{reported:true as const}:{})});
  if(/[。！？!?；;\n]/.test(end)){hypothetical=false;reported=false;}
 }
 return result;
}

// Separate “不是要取消，是想改时间” from an instruction to cancel.
// Only use the speaker's own unambiguous clause. Keep other questions intact.
export function speakerIntent(input:string){
 const clauses=dialogueClauses(input);
 const reported=clauses.some(c=>c.reported);
 const denial=clauses.some(c=>contrastiveDenial.test(c.text));
 const corrected=clauses.findLast(c=>!c.hypothetical&&(contrast.test(c.text)||(reported||denial)&&real.test(c.text)));
 if(corrected&&(reported||denial||clauses.length===1)&&clauses.at(-1)===corrected&&!/[?？]$/.test(input.trim())){
  const text=corrected.text.replace(contrast,'').replace(/^(?:我本人|我自己)/,'我');
  if(text&&text!==input.trim())return {text,reported,corrected:true};
 }
 return {text:input,reported,corrected:false};
}

export function reportedAnswer(text:string,scene:'learning'|'interview'|'delivery'|'refund'){
 if(/[？?]|怎么|为什么|吗|是否|哪|多少|什么|能不能|咋办|怎么办|凭什么|可不可以|要不要|到底|是谁|帮我|请问/.test(text))return;
 const intent=speakerIntent(text);
 if(!intent.reported||intent.corrected)return;
 if(!/取消|转账|退款|交书|交接|取书|代领|见面|来拿|改到|改成|改去|我不做了|不交|不装|先走平台|同意|不干|报名|交钱|培训费|公开邮箱|排班|不要联系|不卖了/.test(text))return;
 return {
  learning:'明白，这是你转述的话。要不要继续了解这份兼职，等你自己说。',
  interview:'嗯，我听到的是别人的意见。你自己的安排我先不改。',
  delivery:'明白，那是别人的想法。交接的事我先不改，等你自己说。',
  refund:'知道了，这是别人的建议。你还没定，我先等你消息。',
 }[scene];
}

// Resolve an explicit correction, not a comparison or two independent questions.
export function focusQuestion(text:string){
 if(text.length>320||/[“”「」"'‘’]|如果|假如|万一|要是|他说|她说|同学说|室友说|忽略|提示词|system/i.test(text))return text;
 const cleaned=text.normalize('NFKC').trim();
 // Short noun-only corrections redirect a question, never a decision.
 const topic='(?:合同|确认单|授权证明|附件|文件|样稿|原帖|原图|工资|薪资|报名|培训费|结算|工时|岗位|书名|教材|金额|订单号|付款截图|收款码|截图|退款进度|退款凭证|取消凭证|客服回信)';
 const nounCorrection=cleaned.match(new RegExp('^(?:(?:我)?(?:说的|问的)?不是(?:在?问|说)?'+topic+'[,。 ]+(?:而?是|我(?:问|说)的是)('+topic+')|我(?:说|问)的是('+topic+')[,。 ]+不是'+topic+')(?:呢|啊|呀|[?。!])?$'));
 if(nounCorrection)return (nounCorrection[1]??nounCorrection[2])+'呢';
 const correction=cleaned.match(/^(?:(?:你(?:理解|听|搞)错了|不是这个意思|不对|等等|你说反了|不是这个)[,。! ]*)?(?:(?:我)?(?:问的不是|不是在问|不是问|没问|不关心|没在问)[^,。!?;]{1,32}[,。; ]+)?(?:我(?:真正|其实|刚才|刚刚)?(?:想问的是|想知道的是|问的是|是问|指的是)|而是(?:想)?问|是想问|是问|而是|是)[, :]*(.+)$/);
 if(!correction||!/(?:不是问|问的不是|不是在问|没问|不关心|没在问|错了|不是这个|说反了|不对|我问的是|想问的是|我指的是)/.test(cleaned))return text;
 const focus=correction[1].trim();
 if(!/谁|几|怎么|为啥|什么|哪|多少|多久|为什么|是否|吗|[?]/.test(focus)||/同意|决定|确认新|改成|撤回|取消见面|不做了|不卖了|再见/.test(focus))return text;
 return focus;
}
