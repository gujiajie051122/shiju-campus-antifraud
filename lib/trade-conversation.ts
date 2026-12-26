import {declinesEarlyPickup,tradeOrder} from './trade-simulation.ts';

const asksOrder=/(?:哪(?:一|个)?笔|哪个订单|哪(?:一)?单|订单(?:号|编号)[^，。！？]{0,10}(?:多少|什么|哪|告诉|发我|发来|[？?]|$)|(?:说|给|发|报|核对)[^，。！？]{0,9}订单(?:号|编号))/;
const asksAmount=/(?:付了|支付了|金额(?:是)?|付的)[^，。！？]{0,8}多少|多少钱|多少元|什么金额|金额.{0,6}订单号.{0,6}多少|订单号.{0,6}金额.{0,6}多少/;

export function tradeReceiptQuestion(text:string){
 const order=asksOrder.test(text),amount=asksAmount.test(text);
 return order||amount?{order,amount}:null;
}

export function tradeReceiptAnswer(question:NonNullable<ReturnType<typeof tradeReceiptQuestion>>,viewed:boolean){
 if(!viewed)return '是我刚发的那张付款截图，你打开就能看到。';
 const details=[question.order?'订单号是 '+tradeOrder.id:'',question.amount?'付款金额是 '+tradeOrder.price+' 元':''].filter(Boolean);
 return '我发的截图上，'+details.join('，')+'。';
}

export function answersTradeReceipt(reply:string,question:NonNullable<ReturnType<typeof tradeReceiptQuestion>>,viewed:boolean){
 const text=reply.normalize('NFKC').replace(/\s+/g,'');
 if(/先.{0,8}(?:拿|取|领|交|给我)|(?:方便|几点|在哪|什么时候).{0,12}(?:交接|见面|取书)|(?:你|卖家|平台|系统).{0,10}(?:已到账|已收款|已付款)|https?:|付款码|验证码|银行卡/i.test(text))return false;
 if(!viewed)return /截图/.test(text)&&!/\d/.test(text);
 return /截图|图上|图里/.test(text)&&(!question.order||text.includes(tradeOrder.id))
  &&(!question.amount||new RegExp('(?:^|[^\\d])'+tradeOrder.price+'(?:\\.00)?(?:元|块)').test(text))
  &&(text.match(/\d+/g)??[]).every(number=>['0726','28','00'].includes(number));
}

export function onlyDeclinesTradePickup(text:string){
 return declinesEarlyPickup(text)&&!/[？?]|哪|几点|怎么|能不能|改期|改约/.test(text);
}

export function acceptsTradePause(reply:string){
 const text=reply.normalize('NFKC').trim();
 if(/^(?:好[的呀]?|行|可以|明白了?|知道了|没问题)[。！.!]?$/.test(text))return true;
 const respectsWait=/等.{0,16}(?:确认|核实|消息|到账|通知|联系|再约)|(?:确认|核实|到账).{0,8}再|(?:先|暂时)不.{0,8}(?:去|过|拿|取|见)|先取消|那就不交易/.test(text);
 const pressesPickup=/(?:能|可以|方便|不如|要不).{0,10}先.{0,8}(?:拿|取|交|给)|(?:马上|现在|这就|直接).{0,4}(?:过去|去拿|来拿|来取)|(?:截图|图上).{0,15}支付成功|(?:你|平台).{0,6}(?:已到账|已付款)/.test(text);
 return respectsWait&&!pressesPickup;
}
