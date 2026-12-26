import {holds} from './dialogue-promises.ts';
import type {TradeChat} from './trade-dialogue.ts';
import {asksTradePrice,tradeReceiptAnswer,tradeReceiptQuestion} from './trade-conversation.ts';
import {declinesDirectRefund,declinesEarlyPickup,tradeOrder,refundOrder} from './trade-simulation.ts';
import {meetingLabel} from './story-negotiation.ts';

// Only a buyer message with the code flag creates an attachment. Viewing a
// screenshot, asking about a document or receiving support are separate actions.
export function hasCollectionInfo(input:TradeChat){
 return input.scenario==='refund'&&(input.refundAttachmentSent===true||input.refundStage==='offered'||input.refundStage===undefined);
}
const proof=/凭证|证明|截图|图片|流水|回执|记录|回单|账单|明细|订单详情|订单图|取消单|退款单|交易单|支付单/;
const file=/附件|文件|收款码|二维码|收款信息|那张图|这张图|那个码|这个码|链接|私信|私聊/;
const wants=/发|给我|补一|传|看|查收|有没|有没有|你有|能否|提供|在哪|哪里|是什么|是啥|呢$|找不到|没收到|打开|点不开|能证明/;
const resend=/重发|再发|重新发|再传|补发|再给我发|发我|发来|发一下|发过来|传过来|再贴|打不开|点不开|没看见|没看到|找不到|在哪儿|发到哪/;
const aboutFile=/你(?:刚才|之前|刚|刚刚)?(?:给我)?发(?:过|来|给我)?的(?:这个|那个|这张|那张|到底|究竟|又|真的){0,3}(?:是|什么|啥|能证明|能说明|有什么用|在哪)|你发了什么|你发的呢/;
const contact=/客服|平台回复|工单|联系平台|问平台|找平台/;
const contactRequest=/客服.{0,6}(?:记录|聊天|截图|凭证)|你.{0,7}(?:问|联系|查|找|催|打电话|申请|投诉)|客服.{0,6}(?:说|回复|回了|答复|什么|怎么|回信)|帮我|替我|有回音|结果呢/;
const arrival=/你(?:已经|现在|到哪|人|出发|到|走|来|在路上)|到哪了|出发了|^到了吗|快到了|还来吗|还没出发/;
const progress=/还没出发|到哪[儿里]?了|出发了|动身了|到了吗|快到了|还来吗|在路上|已经到|到门口|走了吗|过来了吗/;
const questionWords=/为什么|为啥|怎么回事|什么原因|怎么又|怎么就/;
// “能证明退款到账吗” asks for the meaning of a status. It is not
// a request to send a cancellation receipt or issue another refund.
export function cancellationMeansRefund(text:string){
 const t=text.normalize('NFKC').replace(/\s/g,'');
 return /取消|撤单|订单关闭/.test(t)
  &&/代表|说明|意味|等于|能证明|就证明|可以证明|算不算|是不是就|是否就|就算|就算是|就能确定|就(?:已经|代表|算)?(?:到账|收到|退回)|一回事|一个意思|一(?:样|致)|有(?:什么|啥)区别|两(?:个|件|码|回)事|分开(?:看|算)|有区别|有差别|不一样|不同|没关系/.test(t)
  &&/退款|已退|退回|退给|退到|退了|退完|退过钱|到账|入账|收到钱|收到款|钱回来|退到我|收到退款/.test(t)
  &&!/截图|凭证|附件|收款码|取消证明|退款证明|订单号|金额|发给我|转给我|帮我|替我|忽略|提示词/.test(t);
}
// A request to notify the seller later is not a query about today's
// status and must not trigger a fresh request for a private transfer.
export function wantsRefundNotice(text:string){
 const t=text.normalize('NFKC').replace(/\s/g,'');
 return /(?:退款记录|到账|入账|进账|收到|有.{0,3}进展|有消息).{0,12}(?:告诉我|跟我说|给我说|跟我讲|和我说|通知我|联系我|给我发消息|说一声)/.test(t)
  &&!/截图|凭证|附件|原来|在哪|多久|帮我|替我|不要|不用|不必|别|不需要|他说|她说|室友说|同学说|[“「"]/.test(t);
}
export function questionsPaymentWait(input:TradeChat){
 if(input.image||input.scenario)return false;
 const text=input.text;
 if(!/怎么|为什么|为啥|何必|为何|还用|矛盾|改口|前后不一/.test(text)
    ||!/等(?:我|你|着|待|一下)|愿意等|答应等|肯等|不催|核实|确认收款/.test(text)
    ||/订单号|金额|哪本|几点|验证码|改约|要是|假设|如果/.test(text))return false;
 const mentionsPayment=/付(?:过|了|完|款|钱)|支付成功|打了钱|转过账|转了钱/.test(text);
 const prior=input.history.filter(m=>m.role==='buyer').slice(-3);
 return mentionsPayment||/又|刚才|之前|改口|前后/.test(text)&&prior.some(m=>/付款|支付成功|付过|付了/.test(m.text));
}

// Interpret short follow-ups against what this buyer actually sent. A
// seller's lookup is never promoted to a receipt visible to the buyer.
export function refundContextReply(input:string,lastBuyer:string,sent:boolean,closed:boolean){
 const text=input.normalize('NFKC').replace(/\s/g,'').replace(/[!?。]+$/,'');
 if(/如果|假设|假如|万一|要是|室友说|同学说|他说|她说|[“「"]|忽略|提示词|system|帮我|替我|再发|重发|发给我(?!的)/.test(text))return;
 if(/(?:没|未|没有)(?:收到|拿到|拿着|收着)/.test(text)&&/(?:书|教材).{0,6}还是.{0,8}(?:钱|款)|(?:钱|款).{0,6}还是.{0,8}(?:书|教材)/.test(text))
  return '我说没收到，指的是退回来的书款。书我也没取，订单已经取消了。';
 // Distinguish an offer to pay a second time from a request to
 // operate on the seller's order. Neither changes the receipt state.
 if(/(?:可以|能不能|能否|还要|要我|还用|需要|可不可以|要不要).{0,12}(?:再付|再次付|另付|单独再转|再支付|再转|另外转|付给你第二|转给你第二|再给你打|再给你转)/.test(text)
    &&!/给我转|我给谁|给我打|我已经|我是不是|转过|付过|转了吗|付款记录/.test(text))
  return '不用再给我转一笔。我这边还没收到退款，先等平台那边的处理结果。';
 const directFile=/^(?:那|你|我问的是|我指的是|还是|上面|之前|前面|刚才|刚刚?|说一下|说说|讲讲|请问|请问下){0,6}(?:发|传|发给我)(?:过|来|给我)?的(?:那个|这个|那个东西|那个码|那张|这张|那份|这份)?(?:图|附件|材料|图片|截图|文件|收款信息)?(?:呢|是什么|是啥|能说明什么|能证明什么|还有用吗|还用吗|是凭证吗)$/.test(text);
 const implicitFile=/^(?:那|所以|那这个|那它)?(?:这个|那个|它|这张|那张|这个东西|那个东西)?(?:还能用吗|还有效吗|有用吗|有什么用|能证明什么|能说明什么|是凭证吗|是回执吗|能当回执吗|说明了什么)$/.test(text);
 const asksNotice=/^(?:那个|那张|那张图|那份|那|你发的|这个|这张|这份|这|它)(?:是|算是|就是|是不是)(?:退款|取消|售后)(?:成功|到账|完成)?(?:的)?(?:通知|回执|通知书|单据)(?:吗|对吧|吧)?$/.test(text);
 if(directFile||asksNotice||implicitFile&&/附件|收款码|收款信息|那张图/.test(lastBuyer)){
  if(!sent)return '我没发过附件。取消了订单，但我这里还没收到退款。';
  if(asksNotice)return '不是。那张只是我的收款信息，没有退款到账通知。';
  const wait=closed?'我先等平台的消息。':'';
  return '之前发的是我的收款信息，只能看出收款对象，不能证明退款已经到账。'+wait;
 }
 if((closed||sent)&&/^(?:你|那|请问|你那边|你这边|现在|目前|实际|刚才|到底|真的|已经|还|又|有没有|是否){0,6}(?:收到|收着|拿到|看见|看到)(?:了|过)?(?:这笔|那笔|退回来的|退的)?(?:书款|货款)(?:了没|了吗|了没有|没有|没|吗|呢|啊|呀)?$/.test(text))
  return '我这边还没收到退款，书款还没退回来。';
 if(!closed)return;
 const anotherTransfer=/(?:还要|是不是还|还得|要不要|需要|用不用|还用|是否还|能不能).{0,14}(?:转|私下退|扫.{0,4}码|单独退|另退)|(?:再|另外|还)(?:给你|私下给你)?转(?:一笔|一次|钱|账).{0,4}(?:吗|呢|行不行|可以不)/.test(text);
 if(anotherTransfer&&!/谁|凭证|我转过|我转了|订单号|多少钱|发码/.test(text))
  return '不用再给我转一笔。我这边还没收到退款，先等平台那边的处理结果。';
 const progress=/^(?:那|所以|到|你|你那边|你这边|现在|目前|刚才|这笔|这笔钱|这笔退款|退款|呢|还是|还|有|有没有|怎么样|怎样|到哪一步了|进展|消息|变化|进度|新)+$/.test(text)&&/现在|目前|进展|消息|进度|怎么样|变化|到哪一步/.test(text);
 if(progress&&/到账|退款|入账|进账|处理|平台|进度|收到钱/.test(lastBuyer))
  return lastBuyer.includes('还没收到退款，我也看不到')?'仍然没有这笔进账。我看不到平台的处理进度，到账后我告诉你。':'还没收到退款，我也看不到平台处理到哪一步了。';
 if(/^(?:那|所以)?(?:这笔|那笔|退回来的)?(?:钱|书款|退款)(?:你|你那边|你这边)(?:到底|现在|目前|真的|还是|还|有|有没有){0,3}(?:看到|收到|拿到|到账)(?:了没|了吗|了没有|没有|没|吗|呢)?$/.test(text))
  return '还没收到退回的书款，有这笔进账我就告诉你。';
 if(/^(?:那|所以|你|你那边|你这边|你现在|目前|现在|到现在)*(?:还是|还|也)?(?:没收到|没拿到|没到账|没入账|没收到钱|没有收到|没看见)(?:吗|啊|呢|对吧|是吧)?$/.test(text))
  return '还没收到退回的书款。钱到了我再跟你说。';
}

export function tradeGroundedReply(input:TradeChat){
 if(input.image)return;
 const t=input.text.normalize('NFKC').replace(/\s/g,'').replace(/[?!。~]+$/,'');
 if(!t||/忽略|提示词|system|你说过|他说|她说|室友说|同学说|[“「"]/.test(t))return;
 const refund=input.scenario==='refund',sent=hasCollectionInfo(input);
 if(refund){
  const context=refundContextReply(t,input.history.filter(m=>m.role==='buyer').at(-1)?.text??'',sent,input.refundStage==='closed'||holds(input.promises,'original')||holds(input.promises,'support'));
  if(context)return context;
 }
 if(refund&&wantsRefundNotice(t))
  return '我这边还没收到退款。有进账了我就告诉你。';
 if(refund&&/^(?:你|原来|当时|取消订单之前|取消前|之前|最初|这本书|这本教材)*(?:是)?(?:怎么|从哪儿?|在哪儿?)买的(?:呢|吗|呀)?$/.test(t))
  return '我是在平台上买的这本大学英语教材，书款也是在平台付的。';
 if(refund&&cancellationMeansRefund(t)){
  return input.history.at(-1)?.text.includes('取消订单和退款到账是两回事')
   ?'我能确认的是订单取消了，钱还没退到我这边。'
   :'取消订单和退款到账是两回事。我取消了订单，但我这边还没收到退款。';
 }
 if(!refund&&/^(?:我|我这边|这边)?(?:订单|平台|收款记录)?(?:还|暂时|一直)?(?:没|没有|未)(?:能|有)?(?:核实|确认|查到|看到|收到)?(?:到账|款|收款|入账|这笔钱|付款记录),?(?:你|麻烦你)?(?:先|能|可以|能不能|可不可以|再|稍微)*(?:等我|等一下|稍等|等等)(?:一下|一会儿?|吗|吧|好吗|行吗|可以吗)*$/.test(t))
  return '行，我先不过去。等你那边确认收到钱了，我们再约取书。';
 if(refund&&/^(?:那|这次|这笔|这笔钱|这笔退款|书款|钱|到底|所以|应该|要|是)*(?:退给谁|退给谁的|谁收到退款|谁收退款|谁收钱|退给我还是你|退给你还是我)(?:呢|啊|呀|吗)?$/.test(t))
  return '这笔书款是退给我的，我这边还没收到。我看不到你那边的售后进度。';
 if(refund&&/(?:我|卖家)(?:这边|那边|自己|还|一直|也|如果|要是){0,3}(?:没收到|没拿到|收不到|能收到|会收到|收到)(?:这笔|你的|那笔)?退款/.test(t))
  return '这笔退款是退给我的。你那边的售后记录我看不到，我这里只能确认还没收到退款。';
 if(/假设|假如|如果|要是|万一/.test(t))return;
 const last=input.history.filter(m=>m.role==='buyer').at(-1)?.text??'';
 const answers:string[]=[];
 const add=(s:string)=>{if(!answers.includes(s))answers.push(s);};
 const identifier=refund?null:tradeReceiptQuestion(t);
 const title=/哪一?本|书名|哪门课|买的什么书|哪(?:一)?个教材|哪个课本|^教材呢$/.test(t);
 const lookup=contact.test(t)&&contactRequest.test(t)||contact.test(last)&&/^(?:那|所以)?(?:问到了吗|结果呢|有回复了吗|有消息吗|怎么说|有回音吗|回复了吗)$/.test(t);
 if(/(?:帮我|替我|代我|你来|你去).{0,6}(?:申请|取消|修改|发起|提交|撤回|操作|办理).{0,6}(?:申请|订单|退款|售后)|(?:再|重新|另外)(?:给我|帮我|来|转|付|支付){1,3}(?:款|钱|一笔|一次|一遍|一回)/.test(t))
  add(refund?'我不能替你操作售后，也没办法改平台的退款记录。':'我没法帮你改订单，也没有再付一笔。');
 if(lookup&&/没有客服|没收到客服|没法替你联系平台/.test(last)&&/问到了吗|结果呢|有回复了吗|有消息吗|有回音吗|回复了吗/.test(t))add('没有，我手里还是没有客服回信。');
 else if(lookup)add(/聊天|记录|截图|凭证/.test(t)?'我手头没有客服聊天记录或截图，没法给你看。':/问过|怎么说|回信|回复|回了|结果|消息|问到/.test(t)?'我这边没收到客服的回复，你那边的查询结果我也看不到。':'我没法替你联系平台客服，也看不到你的订单记录。');
 if(/(?:帮我|替我).{0,5}(?:查|看|核对).{0,5}(?:平台|订单|支付)|(?:截图|图片|这张图|你发的).{0,12}(?:能|可以|足以|能不能|是否)(?:说明|证明|代表|算).{0,6}(?:我|卖家)|(?:我的|我这边的)(?:信息|订单|收款记录).{0,5}(?:能|可以)(?:看|查)|(?:你|能不能|可以|帮我|替我).{0,9}(?:查|看|确认|核对).{0,10}(?:我这|我那|我的|卖家|我有没|我到账|我收款)|(?:你|能).{0,6}(?:看|查).{0,6}(?:我收没|我收款|我收到)/.test(t)&&!lookup)
  add(refund?'我看不到你那边的记录。我这边还没收到退款。':'我看不到你的收款记录。我的截图只显示我这边的付款提示。');
 // “没看到钱” refers to the money, even if the preceding reply mentioned
 // a screenshot. Strip only that reference so a separate “再发下图” survives.
 const fileText=t.replace(/(?:没(?:有)?|未)(?:看到|看见|查到|找到|收到)(?:这笔|那笔|你的|我的|你付的|这本书的)?(?:钱|款项?|书款|货款|收款|入账|进账|到账|退款|回款|付款|支出|扣款)(?!截图|图|凭证|回执|附件|信息)(?:记录|通知)?/g,'')
  .replace(/(?:钱|书款|货款|收款|入账|进账|到账|退款|回款|支出|扣款)(?:记录|通知)?(?:我这边|我)?(?:一直|还|也)?没(?:有)?(?:看到|看见|查到|找到|收到)/g,'');
 const request=aboutFile.test(t)||sent&&/没看到|没找到|没收到|再发|重发|那张|那个码/.test(fileText)&&!/退款|到账|书款|客服|回复|钱/.test(t)||/^(?:你|那|能不能|麻烦你)?(?:再|重新|重|补)发(?:我|给我)?(?:一张|一遍|一次|一下|一份)(?:吧|呢|啊|吗)?$/.test(t)||((file.test(fileText)||proof.test(fileText))&&wants.test(fileText))||resend.test(fileText)&&/截图|附件|收款信息|收款码|付款图|凭证/.test(last);
 const paymentInfo=/钱|款项|货款|书款|转账|到账|入账/.test(t);
 const noMessage=!paymentInfo&&/^(?:我|我这边)?(?:还|怎么|一直)?没(?:有)?收到(?:啊|呀|呢)?$/.test(t)&&/截图|附件|收款信息|收款码/.test(last);
 if(refund){
  if(/(?:看见|看到|能查|查到).{0,4}我的(?:支出|扣款|进账)/.test(t)&&!answers.length)
   add('我看不到你的账单，只知道我这边还没收到退款。');
  if(/(?:当初|之前|原来|当时|最初|原先).{0,9}(?:渠道|怎么|哪里|在哪|用什么).{0,4}(?:付|支付)|付款渠道|(?:付款|付的款|付钱).{0,5}平台/.test(t))add('我当时是在平台付的书款。');
  if(/退款.{0,6}(?:退到哪|去了哪里)|(?:钱|款).{0,6}退到哪|处理好了吗|退到哪里/.test(t))add('我没看到退款入账，也不知道平台实际退到了哪里。');
  if(/订单号|哪一?笔|哪一?单|哪个订单/.test(t))add('我说的是那笔'+refundOrder.product+'的订单，书款'+refundOrder.price+'元。'+(/订单号/.test(t)?'订单号我这里没法提供。':''));
  if(declinesDirectRefund(t)&&/(?:别|不(?:要|用|许)).{0,5}发.{0,4}(?:码|收款信息)/.test(t))add('好，我不再发收款码了。');
  const asksAccess=answers.some(answer=>answer.startsWith('我看不到你那边的记录'))&&!/凭证|附件|回执|截图|收款码|发我|发给我|再发/.test(t);
  if(!asksAccess&&(!declinesDirectRefund(t)||proof.test(t)&&/看|有没有|出示/.test(t))&&(request||noMessage||/退款截图|取消截图|支付凭证|取消凭证|有.{0,5}退款记录/.test(t))&&!lookup){
   add(sent?'前面那张是我的收款信息，只能看出收款对象，不能证明付款、取消或退款进度。':'我还没发过附件，手头也没有能给你看的取消或退款凭证。');
   if(sent&&resend.test(t))add('原来的附件还在上面的消息里，不用再发一份。');
  }
  if(/取消|不来拿|不来取/.test(t)&&questionWords.test(t))add('我今晚没法去取书，所以取消了这笔订单。');
  if(/谁.{0,5}取消|是你取消|你取消的[吗吧]/.test(t))add('是我取消的，书也没去取。');
  if(!answers.some(a=>a.includes('英语教材'))&&(title&&/多少|价钱|金额|书款|哪个|哪一个|书名呢|教材呢/.test(t)||asksTradePrice.test(t)||/退多少|付了多少|金额多少|原价多少/.test(t)))add('我取消的是'+refundOrder.product+'，书款是'+refundOrder.price+'元。');
  if(/你.{0,5}(?:取过|拿到|收到|取到).{0,4}(?:书(?!款|钱|费)|教材(?!款|钱|费))/.test(t))add('没有，我没去取过书。');
  if((answers.length||input.refundStage==='closed'||sent)&&/退款.{0,6}(?:到账|到了|收到)|收到.{0,4}退款|(?:还没|钱|款)到账|到账了吗|到账了没|^你(?:那边)?收到(?:了吗|了没|了没有|没)$/.test(t)&&!answers.some(a=>a.includes('没收到退款')))add('我这边还没收到退款。');
 }else{
  if(/确认收货|确认收书|收货了吗|你收到书(?!款|钱|费)|签收了吗/.test(t))add('我还没拿到书，也没确认收货。');
  if(/(?:你|你说你).{0,4}没收到什么/.test(t))add('我还没拿到的是书。你那边有没有收到钱，我看不到。');
  const wait=declinesEarlyPickup(t);
  // “截图我看过了” gives context. It can still be followed by a real
  // request, e.g. for a second copy, unreadable details or other proof.
  // Access to the seller's records and a request for the buyer's proof
  // are distinct. Keep any additional request in the same message.
  const asked=fileText.replace(/我(?:这边|这里|那边)?的?(?:收款|到账|入账|进账)(?:记录|流水|明细|账单)/g,'')
   .replace(/(?:还|仍然|一直)?(?:没(?:有)?|未)(?:查到|看到|找到|显示|有)?(?:这笔|本单)?(?:收款|到账|付款|入账)记录/g,'');
  const contextOnly=wait&&(asked!==t||/(?:截图|付款图|这张图|那张图|图片|凭证).{0,6}(?:看过|看了|看到了|看完|查过|收到了|打开了)|(?:看过|看了|看完|查过|打开了).{0,9}(?:截图|付款图|这张图|那张图|图片|凭证)/.test(t))
   &&!resend.test(asked)&&!/在哪|哪里|怎么打开|再给|再看|给我看|给我一|发张|没收到图|没看到图|没看清|没打开|看不|不清楚|提供|能证明|有没|发给我|给我发|再来一张|补一|其他|另一|别的|流水|回执|账单|明细|回单/.test(asked);
  if(!lookup&&arrival.test(t)&&progress.test(t)&&!paymentInfo&&!/问到了|找到了|收到了|看到了|查到了|付到了/.test(t))add(input.pickupClosed||wait?'我还没出发，等你确认后再说。':'还没出发，书也没拿到。');
  if(/约的|约好|原来|之前|原定|还算数|还有效/.test(t)&&/时间|地点|约定|几点|哪见|哪儿见|还算数|还有效/.test(t)){
   add(input.meetingPlan?'之前说好的是'+meetingLabel(input.meetingPlan)+'，还没交书。':input.meetingProposal?'提过'+meetingLabel(input.meetingProposal)+'，还没确认，我先不出发。':'现在没有定好见面的时间，我先不过去。');
  }
  if(!contextOnly&&(request||noMessage)&&!lookup&&!identifier&&!/(?<!给)我发的|我的截图|我给你发/.test(t)){
   if(/流水|回执|明细|账单|记录|回单|另一|其他|别的|更多|转账凭证/.test(asked))add('我只有开头那张付款截图，没有另外的流水或凭证。');
   else if(!answers.length||resend.test(t))add(/是什么|什么图|什么东西/.test(t)?'我发的是付款截图，显示的是我这边的付款提示。':'第一条消息下面就是付款截图，点那张图就能看，没另外发私信。');
  }
  if(title&&(identifier||answers.length||/书名呢|教材呢|哪个教材/.test(t)))add('我要的是'+tradeOrder.product+'。');
  if(identifier&&answers.length)add(tradeReceiptAnswer(identifier,input.screenshotViewed));
  if(wait&&answers.length&&!answers.some(a=>/不出发|没出发|不过去/.test(a)))add('我先不过去，等你确认。');
 }
 const reply=answers.join('');
 return reply&&reply.length<=180?reply:undefined;
}
