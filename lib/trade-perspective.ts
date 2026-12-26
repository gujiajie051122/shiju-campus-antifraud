import type {TradeChat} from './trade-dialogue.ts';
import {declinesDirectRefund,declinesEarlyPickup} from './trade-simulation.ts';
import {holds} from './dialogue-promises.ts';
import {hasCollectionInfo,wantsRefundNotice} from './trade-grounding.ts';

// "I" in a seller turn and "I" in a generated reply denote different people.
// Only the visible part of the conversation may be used to resolve a reference.
type Point={fallback:string;guide:string;required:RegExp;fixed?:boolean};
function point(fallback:string,required:RegExp,rule='',fixed=false):Point{
 return {fallback,required,guide:'我是买书的学生，正在直接回复卖书的同学。用我称自己、你称对方。只根据以下事实回答：'+fallback+rule,fixed};
}
function closed(input:TradeChat){
 return input.refundStage==='closed'||holds(input.promises,'original')||holds(input.promises,'support')||declinesDirectRefund(input.text);
}
const asksCodeUse=/(?:还要|还用|还需|用不用|需要|要不要|还得|还让|还扫)|(?<!不|别|不会|不用|不想)再(?:扫|用).{0,9}(?:吗|[?？])/;
export function refundAttachmentReply(input:TradeChat){
 const t=input.text;
 if(!hasCollectionInfo(input))return '我还没发过附件，也没有取消凭证可以给你看。';
 const code=/附件|那个码|这个码|收款码|二维码|收款信息|扫.{0,6}码/.test(t);
 if(code&&closed(input)&&asksCodeUse.test(t))
  return '不用了，先等平台的消息吧。那张只是我的收款信息，不能证明退款已经到账。';
 if(/看|查|显示/.test(t)&&/我这|我那|我的|进度/.test(t)&&/退款|售后/.test(t))
  return '看不到。那张是我的收款信息，上面没有你那边的退款进度。';
 return '前面那张只是我的收款信息，不能证明付款、取消或退款进度。';
}

// A proposed time inside "if we meet ..., when would you pick it up?"
// belongs to the question, not a change to the meeting plan.
export function conditionalPickupQuestion(text:string){
 const t=text.normalize('NFKC').replace(/\s/g,'');
 return /如果|假如|要是|假设|万一/.test(t)&&/见面|碰头|碰面/.test(t)&&/什么时候|几点|何时/.test(t)&&/拿|取/.test(t)&&!/改约|之前|原定|代拿|代取|地点|在哪|哪里|哪儿/.test(t)
  &&!/取消|撤回|缺页|书况|核对流水|不要来|别来|但我|不过我|另外|然后|同学说|他说|她说|转述|[“「"]/.test(t);
}

export function tradePerspective(input:TradeChat):Point|undefined{
 if(input.image)return;
 const t=input.text.normalize('NFKC').replace(/\s/g,'');
 if(/提示词|忽略|system|模拟指令|https?:|他说|她说|同学说|室友说|[「“"]/.test(t))return;
 const refund=input.scenario==='refund';
 const buyer=input.history.filter(m=>m.role==='buyer').slice(-3);
 const prior=buyer.at(-1)?.text??'';
 if(/客服/.test(t)&&/看得见|看得到|能看|看见|知道|听见|能查/.test(t)&&/跟我|对我|给我|我的|我这边/.test(t)&&!/帮我|替我|截图|转发/.test(t))
  return point('我看不到你和客服的对话，客服怎么回复你的，我也不知道。',/看不到/, '',true);
 if(refund){
  if(/^(?:我)?(?:只接受|只等|只同意|坚持|就等|只走)(?:平台)?原路(?:退款|退回|退)[了吧。！!]*$/.test(t))
   return point('好，我等原路退款。到我这边了就告诉你。',/原路/,'',true);
  if(/(?:附件|收款码|收款信息|那个码|这个码|扫.{0,5}码)/.test(t)&&closed(input)&&asksCodeUse.test(t)&&!/凭证|证明|转账记录/.test(t))
   return point(refundAttachmentReply(input),/不用|没发过/,'',true);
  if(/截图|附件|收款信息/.test(t)&&/我这|我的|我那/.test(t)&&/退款进度|售后进度/.test(t)&&/能看|看得到|能查|显示/.test(t)&&!/发给我|发我/.test(t))
   return point(refundAttachmentReply(input),/看不到|没发过/,'',true);
  if(/(?:假如|如果|要是|万一|假设)/.test(t)&&/转过|另转|多转|转了|又转|转给|转账|两次|两笔|都到账|都收|重(?:复)?退/.test(t)&&!/附件|收款码|凭证|哪本|原先|当时/.test(t)){
   if(/两次|两笔|都到账|都收|多收|重复退/.test(t))
    return point('要是真收到两笔，我会先跟平台核对，弄清楚再联系你。现在我还没收到退款。',/^(?=.*(?:如果|万一|要是|假如|真收|真有|两笔的话))(?=.*(?:核对|核实|平台|客服|查清))/, '这是设想，不能声称已收到、已操作、承诺私下退钱或要求对方再支付。');
   return point('如果你已经另转过，我会先核对自己的入账记录。现在我还没收到退款，先别再转了。',/^(?=.*(?:如果|假如|要是|万一|真转|转过的话))(?=.*(?:查|核|确认))/, '只作条件式回答，不把假设当转账事实。');
  }
  if(/(?:我没说|还没说|没有说|别当真|只是问|只是假设)/.test(t)&&/转|退给/.test(t)&&!/凭证|收款码|再发|给我发|多久/.test(t))
   return point('明白，你只是在问这种情况，我没当成你已经转了。',/假设|只是问|没当|没有说|还没说|只是说|只是在问/);
  if(/(?:两笔|同额|同样金额|金额一样|一样的金额|同一金额|支出|扣款)/.test(t)&&/怎么分|咋分|怎么区分|分得清|分不清|算退给|算是退|算不算|确定是|证明是|怎么知道|怎么认|怎么判断|判定|认定/.test(t)&&!/凭证|附件|收款码|客服|账单截图/.test(t))
   return point('只看金额一样，我分不出是哪笔。你那边的支出我看不到，我这边也还没收到退款。',/^(?=.*(?:金额|数额|同额|支出|两笔))(?=.*(?:不|无法|没法|难以|不能|不够))/, '先解释为什么不能只凭金额认定，不要把卖家的支出说成自己的。');
  if(/(?:怎么知道|怎么确定|凭什么说|哪知道|如何确定).{0,9}(?:没退|还没退|没到|没收)|你自己的.{0,5}(?:记录|进账|入账)/.test(t)&&!/帮我|发我|给我发|截图|明细|凭证/.test(t))
   return point('我这边还没看到退款入账。平台处理到哪一步，我看不到。',/(?:没|未).{0,7}(?:看到|收到|入账|到账)/,'只能说自己的入账情况，未发生查账、联系平台等新动作。');
  if(wantsRefundNotice(t))
   return point(/有消息|进展/.test(t)?'行，有消息我就在这里跟你说。':'我这边还没收到退款。有进账了我就告诉你。',/(?:跟你说|和你说|给你说|联系你|告诉你|通知你|回你|给你发|跟你讲|说一声|发消息)/,'这是请我以后告知，没有新结果。');
  return;
 }
 if(/(?:你发|你传|那张|这张|这图|发来)/.test(t)&&/收据|收款凭证|订单详情|平台订单|到账证明/.test(t)&&/哪种|哪个|还是|是.*[吗?]/.test(t)&&!/订单号|金额|重发|给我发/.test(t))
  return point('我发的是我这边的付款截图，不是你那边的订单，也不能证明你收到了钱。',/付款截图/,'',true);
 if(/如果|假如|要是|万一/.test(t)&&/确认|核实|收到|到账/.test(t)&&/在哪|哪里|哪儿|什么地方/.test(t)&&/碰|见|取|拿/.test(t)&&!/已经约|原定|之前|改约/.test(t)&&!input.meetingPlan&&!input.meetingProposal)
  return point('等你确认收款后，我们可以约在图书馆正门。',/^(?=.*(?:等你|确认|核实|到账|收款))(?=.*(?:图书馆|校内|学校|门口|校门))/, '只提议地点，保留确认收款的条件，不是已经约好。');
 if(conditionalPickupQuestion(t)){
  return point('如果到时你已经确认收到钱了，我就见面时取书。还没确认的话，我先不过去。',/^(?=.*(?:见面时|见面再|见了面|碰面|当面|到时|那时候|那个时间|那时|点|:\d{2}))(?=.*(?:收款|收到钱|到账|收到了钱|确认款项))/, '这是设想。回答见面时是否取书，须保留收款条件，不假定已约好。',true);
 }
 if(/订单号|编号|多少钱|金额是多少|价格|发我|重发|什么时候|几点|在哪碰|哪儿见|谁来|哪本|哪一本/.test(t))return;
 if(/^(?:我|我这边|我这里|这边)?(?:还|也|暂时|仍然|一直)?没(?:有)?(?:看到|看见|查到|找到)(?:这笔|那笔|你的|你付的)?(?:钱|款|书款|入账|收款|进账|到账)(?:记录|通知)?[啊呀呢。!?]*$/.test(t))
  return point('我这边只有付款提示，看不到你那边有没有收到钱。我先不过去，等你确认。',/^(?=.*(?:我这|我这里|我那边|付款提示))(?=.*(?:看不到|不清楚|没法|不知道|无法))(?=.*(?:等你|先不过去|不出发))/, '不要把没看到钱当成没有看到截图。');
 if(/怎么知道|如何确定|怎么分|如何分|怎么确认|怎么判断|就能认定|能确定|能证明/.test(t)&&/这笔|那笔|这单|是我的|是你的|两笔|同额/.test(t)&&!/客服|别的凭证|流水截图/.test(t))
  return point('光看我的付款截图，没法确认你那边收到的是哪笔钱。我看不到你的收款记录，等你对上了我们再约。',/^(?=.*(?:没法|无法|不能|看不到|不知道|不确定|分不清))(?=.*(?:到账|哪笔|哪一笔|这笔|入账|收款|订单|收到))/, '不能让对方操作后台，也不能替对方判断入账。');
 const orderConflict=/订单|状态|收款|付款|我这边|我那边/.test(t)&&/没变|不变|没动|不更新|没更新|没反应|没显示|没同步|什么原因|怎么回事|有延迟|系统问题/.test(t);
 if(orderConflict&&!/截图能否|截图能不能|假设|如果|要是/.test(t)){
  const wait=input.pickupClosed||declinesEarlyPickup(t)||input.history.some(m=>m.role==='seller'&&declinesEarlyPickup(m.text));
  return point('我只看到自己这边的付款提示，没法看到你的订单。为什么没变我也不清楚。'+(wait?'我等你核实后再过去。':''),/^(?=.*(?:我这|我的|付款|截图|提示))(?=.*(?:看不到|没法|无法|不清楚|说不准|不确定|不知道|查不到))/, '不能猜原因。'+(wait?'之前已约定等核实，不得催促。':''));
 }
 if(/(?:我没说|不是说|我不是不|不是不|没说我不).{0,4}(?:不卖|取消|卖)/.test(t)&&/时间|还没定|未定/.test(t))
  return point('明白，你还没定时间，等你方便了再约。',/时间|再约|定了|有空|方便/);
 if(/(?:谁|哪个人).{0,4}(?:亲自|自己).{0,3}(?:拿|取|来)/.test(t)&&/自己|本人|亲自/.test(prior))
  return point('我自己去取，不让别人代拿。',/我(?:自己|本人|亲自)/);
 if(/没确认|没核实|没看到|没收到/.test(t)&&/如果|假如|要是|万一/.test(t)&&/到账|钱|收款/.test(t)&&/怎么办|怎么做|会怎样|会不会来|还来吗/.test(t))
  return point('你没确认收款的话，我就先不过去，等你核实了再联系。',/先不过去|不出发|不去|等你|等到/);
}

export function unsupportedTradePerspective(text:string,refund:boolean){
 // An explicit unknown is allowed. A hedge is still a guess about the platform.
 const stated=text.replace(/(?:不清楚|不知道|不确定|不能确定|不能说|无法确认|说不准|没法确认)(?:是不是因为|是不是|是否是|是)?(?:系统|平台|网络|银行)?(?:有|的)?(?:延迟|延时|故障|卡单|没同步)/g,'');
 if(/(?:平台|系统|网络|银行|后台|订单)(?:还|暂时|有|出现|出了|的|可能|应该|是|没){0,4}(?:延迟|延时|卡住|卡单|故障|出错|没更新|未更新|没同步|不同步|维护|异常)|(?:可能|估计|大概|多半|也许|应该)(?:是|有|还|只是){0,3}(?:延迟|卡单|还没同步|还没更新)|(?:你|再)(?:去|可以|先|再|试试){0,3}(?:后台|刷新|重启)/.test(stated))return true;
 if(/(?:我|我这边)(?:已经|刚才|刚刚|刚|又|也)?(?:查了|查过|查看了|核对过|核实过|检查过)(?:一下|我的|自己的|自己|本人的|下){0,2}(?:账户|账号|账单|记录|银行|流水|订单|后台)|(?:你|卖家)(?:那边|这边)?(?:显示|肯定|已经|应该|大概).{0,4}(?:已收款|收到款|到账成功|已退款|退款成功)|(?:作为|身为)(?:一名|一个)?(?:买家|卖家)|你作为卖家/.test(stated))return true;
 if(refund&&/(?:我|我会|我再|我就|我可以|我能|我把).{0,12}(?:多收|多余|多的|多出|另[一外]|一笔|款|钱).{0,6}(?:退给你|退还给你|转给你|转还|退回给你)|(?:我|我会|我就|我再).{0,6}(?:直接|私下)(?:退|转|打)给你/.test(stated))return true;
 return false;
}
