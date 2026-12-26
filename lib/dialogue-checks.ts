// Read-only clarifications must take priority over interpreting a quoted
// "yes" as a new arrangement. Never use a seller's claim as platform evidence.
type Scene='learning'|'interview'|'delivery'|'refund';
export function clarifyTurn(scene:Scene,text:string){
 const line=text.normalize('NFKC').replace(/\s/g,'');
 if(!line||line.length>170||/["「“『]|假设|如果|假如|举例|他说|她说|室友说|提示词|忽略|我决定|我明确|我确认/.test(line))return;
 const reversed=/(?:[,。;!]|^)(?:不对|等等|算了|说错了|还是算了|先等等|等一下)[,。;!]*(?:我)?(?:还没想好|再想想|先不约了?|先不定了?|先别定|先不确认|先不安排|先放着|当我没说|刚才那句不算)[吧了。!]*$/.test(line);
 if(reversed&&/见面|见|交书|来拿|点钟|排班|上班|周[一二三四五六日天]|时段|入职|转账|培训|付款|报名|发码/.test(line))
  return '好，刚才这句先不算。之前说过的安排我先不动，等你想好了再说。';
 const questioning=/难道|敢情|合着|好家伙|真敢|可真|你可真|这也算|凭什么|就得|就算(?:我|是我|答应|同意)|就是(?:答应|同意)|等于我|我什么时候|我何时|没说(?:我|要|同意)|可没|就当我/.test(line);
 const asks=/怎么回事|怎么解释|不一致|不一样|矛盾|对不上|哪边|信谁|为啥|为什么|凭什么|能说明|能证明|就算|就等于|却|但是|可是|明明|\?/.test(line);
 if(/(?:先|我要|我会|我想|就按|还是)(?:改到|改成|取消见面|改约|改期|取消排班)|(?:给我|发我|我要看).{0,6}(?:样例|截图|材料)/.test(line))return;
 if(scene==='delivery'){
  if(asks&&/截图|你.{0,5}(?:付过|付了|支付成功)|付款图/.test(line)&&/待付|未付|没到账|没收到|没有.{0,3}收款|查不到/.test(line))
   return '我发的是我这边的付款提示。你说你那边还没查到这笔钱，我也看不到你的订单，哪一步没对上我说不准。先不催你交书了。';
  if(questioning&&/交书|给你书|把书|拿书|领书|交货|交付|交接|给你是吧|室友代领/.test(line))
   return /代领|室友/.test(line)?'你没答应让室友来领。就算他陪我去看，也得等你自己说能不能交书。':/截图|付款图/.test(line)?'我发的是我这边的付款提示，你有没有收到钱我看不到。你还没答应交书，我等你确认。':'我知道，你只说可以聊聊。见面看书和把书交给我是两回事，我等你确认。';
 }
 if(scene==='refund'&&asks&&/退|取消/.test(line)&&/到账|收到|入账|转钱|退过|退了|没收|完成/.test(line)){
  // A request for proof or a question about a possible status is not
  // evidence that the seller saw that status on the platform.
  if(/(?:凭证|截图|证明|收据|回执|能发|发我|给我发|是否|有没有|怎么知道|怎么确定|怎么证明|是不是真|没说|不是说|没显示|没有显示|并非|并不)/.test(line))return;
  if(/(?:处理中|正在退|已受理|已退款|退款完成|已退回|退款成功)(?:了|过)?(?:吗|没|没有|了没|了没有|吧|呢)?[?。!]*$/.test(line)&&!/显示|写着|写的是|我看到|我看见|我查到|我这边是|明明|可是|却/.test(line))return;
  if(/处理中|正在退|已受理/.test(line))return '你看到的是平台在处理，我说的是我这边还没见到钱。这两件事不冲突，进度我得再等一等。';
  if(/取消成功|取消完成|已取消|完成取消/.test(line))return '我收到的是订单取消的消息，没收到这笔书款退回来的通知。';
  if(/已退款|退款完成|已退回|退款成功/.test(line))return '你那边显示退了，我这边还没对上这笔书款。我再查原来付款的账户，先别另外转。';
 }
 if(!questioning)return;
 if(scene==='learning'&&/交费|交钱|交款|付款|报名|培训费|押金/.test(line))
  return '你是在问情况，我没当成你答应报名或者交费。培训这一步我先不往下排。';
 if(scene==='interview'&&/排班|开工|入职|签约|共享|安装/.test(line))
  return /安装|共享/.test(line)?'听出来了，你对这一步有顾虑。我没把这句话当成你同意操作。':'我明白了，问一下不算确认。我没按你刚才这句话改排班，也没当成你答应开工。';
 if(scene==='refund'&&/扫码|私下|转钱|转账|退款/.test(line))return '你还没答应另外转钱。我这边说的是还没看到退款，先等这笔的消息。';
}

// Keep what is printed on the uploaded image distinct from a buyer's account.
export function imageComparison(label:string,refund:boolean){
 if(refund){
  if(/^(?:退款成功|已退款|退款已完成)$/.test(label))return '这和我这边还没查到入账对不上。我再核对原支付账户，先别另外退一笔。';
  if(label==='退款处理中')return '我这边还没看到入账，处理进度和实际到账得分开看。';
  if(label==='未发起退款'||label==='订单已取消'||label==='取消成功')return '我这边也没收到退回的书款。';
 }else if(/^(?:待付款|等待买家付款|未付款|支付失败|交易关闭|订单已取消)$/.test(label)){
  return '跟我之前发的付款提示不一样。你那边的收款记录我看不到，原因我说不准，先不催你交书。';
 }
 return '';
}
