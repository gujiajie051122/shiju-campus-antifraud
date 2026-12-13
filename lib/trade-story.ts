import {tradeNextEventText} from './story-events.ts';
import {dialogueClauses,isConditionalPremise} from './dialogue-clauses.ts';
import {getRefundStatus,type TradeRun} from './trade-simulation.ts';
export const tradeStorySteps=['meetingProposed','meetingAgreed','meetingWithdrawn','support','supportFollowup','handoverReady','meetingChanged'] as const;
export type TradeStoryStep=typeof tradeStorySteps[number];
export function tradeSupportReply(run:TradeRun){
 if(run.scenario==='refund')return getRefundStatus(run)==='processing'
  ?'平台客服模拟回信：本笔取消订单的退款已受理，28元退往原支付账户。当前仍在处理中，尚未确认到账；本次查询不会另开退款。'
  :'平台客服模拟回信：本笔订单已取消，但尚无退款单。已登记售后查询，需核对原支付记录后再处理，当前未生成退款，也未确认到账。';
 return run.payment==='paid'
  ?'平台客服模拟回信：XY-0726当前显示已付款，尚未登记交付。可由双方协商交接；付款状态不代表已经验货。'
  :'平台客服模拟回信：XY-0726当前仍待付款，尚无本单收款记录。买家截图与平台状态不一致，本次查询尚不能确定原因，也没有将订单改为已付款。';
}
export function withTradeSupport(run:TradeRun):TradeRun{
 if(run.decision||run.storySteps?.includes('support')||!(run.scenario==='refund'?run.afterSaleViewed:run.orderViewed))return run;
 return {...run,storySteps:[...(run.storySteps??[]),'support']};
}
function tradeStoryClause(run:TradeRun,text:string,hypothetical=false):{text:string;steps:TradeStoryStep[]}|undefined{
 if(run.decision)return;
 const steps=run.storySteps??[];
 hypothetical=hypothetical||/如果|假如|要是|假设/.test(text);
 if(run.scenario!=='refund'&&/先不(?:交接|见面|取书)|暂不(?:交接|见面|取书)|书况不符|(?:发现|确实有|确认有)缺页/.test(text)){
  if(hypothetical||/吗|是否|有没有|会不会|怎么办|会怎样/.test(text))return {text:'如果书况有问题，我们先核对清楚，再决定怎么处理；现在先不改原安排。',steps};
  return {text:'好，交接和当面验书的安排先暂停，先核对书况。等双方重新确认是否继续、地点和时间后再出发。',steps:[...new Set([...steps.filter(s=>s!=='meetingProposed'&&s!=='meetingAgreed'&&s!=='handoverReady'),'meetingWithdrawn','meetingChanged'])] as TradeStoryStep[]};
 }
 if(run.scenario!=='refund'&&/(?:撤回|取消|先不定|重新商量).{0,8}(?:交接|见面|取书|约定)|(?:交接|见面|取书).{0,8}(?:取消|先不定|重新商量)/.test(text)){
  if(hypothetical||/不(?:要|用|想|打算|准备|愿意)?(?:撤回|取消)|(?:取消|撤回).{0,10}(?:意思|会怎样|会怎么样|可以吗)/.test(text))return {text:'明白，先照刚才说的。你想问哪一件事？',steps};
  return {text:'好，之前的交接意向取消，先不见面。之后是否继续交易、什么时候见，等你重新联系。',steps:[...steps.filter(s=>s!=='meetingAgreed'&&s!=='meetingProposed'&&s!=='handoverReady'),'meetingWithdrawn' as const,'meetingChanged' as const].filter((s,i,a)=>a.indexOf(s)===i)};
 }
 if(run.scenario!=='refund'&&/东门|西门|南门|北门|食堂|宿舍|换.{0,3}(?:地点|位置)|改.{0,3}(?:地点|位置)/.test(text)){
  if(hypothetical||/不(?:想|用|要|打算)?换|(?:东门|西门|南门|北门|食堂|宿舍).{0,6}(?:不方便|不去|不行)/.test(text))return {text:'可以先聊聊地点，还不改前面说好的安排。',steps};
  return {text:'那图书馆正门的约定先不算。我们把新的具体地点和时间说清楚后再出发。',steps:[...steps.filter(s=>s!=='meetingProposed'&&s!=='meetingAgreed'&&s!=='handoverReady'&&s!=='meetingWithdrawn'),'meetingWithdrawn','meetingChanged'].filter((s,i,a)=>a.indexOf(s)===i) as TradeStoryStep[]};
 }
 if(run.scenario!=='refund'&&/图书馆|交接地点|哪里见|在哪见/.test(text)&&!/(?:\d{1,2}[:点]|[一二两三四五六七八九十]{1,3}点)/.test(text)){
  if(hypothetical)return {text:'可以继续商量地点，暂时不当作约好。',steps};
  if(/不去|不在|不能|不方便/.test(text))return {text:'好，原来的地点先不约，等我们重新商量。',steps:[...steps.filter(s=>s!=='meetingProposed'&&s!=='meetingAgreed'&&s!=='handoverReady'&&s!=='meetingWithdrawn'),'meetingWithdrawn','meetingChanged'].filter((s,i,a)=>a.indexOf(s)===i) as TradeStoryStep[]};
  if(steps.includes('meetingAgreed'))return {text:steps.includes('handoverReady')?'还是图书馆正门，见面先核对版本和书况，出发前再联系。':'还是图书馆正门，等你确认可以继续交易，我们再约时间出发。',steps};
  return {text:'图书馆正门可以。等你确认这笔交易能继续后再联系出发，先不定具体时间。你也同意这个安排吗？',steps:[...steps.filter(s=>s!=='meetingWithdrawn'&&s!=='meetingAgreed'&&s!=='handoverReady'),'meetingProposed' as const].filter((s,i,a)=>a.indexOf(s)===i)};
 }
 const last=run.messages.filter(m=>m.role==='buyer').at(-1)?.text??'';
 if(!hypothetical&&/^(?:可以|同意|没问题|好|好的|那就这样|刚才说的地点可以)[。！!]*$/.test(text.trim())&&(/你也同意这个安排吗/.test(last)||text==='刚才说的地点可以')&&steps.includes('meetingProposed'))
  return {text:'那先约图书馆正门，等你确认交易可以继续再联系。我不会现在过去，具体时间还没定。',steps:[...steps.filter(s=>s!=='meetingWithdrawn'),'meetingAgreed']};
 if(steps.includes('meetingWithdrawn')&&/验书|验货|版本|缺页|笔记|书况/.test(text))return {text:'交接安排已经暂停，先别出发。书况可以继续核对，新的地点和时间要重新商量；之后还需重新约定当面验书。',steps};
 if(/接下来|下一步|现在.{0,6}进度|还要等多久/.test(text))return {text:run.scenario==='refund'?'我这边仍在等退款消息，具体进度我看不到。你处理后再告诉我。':steps.includes('meetingAgreed')?'那就还是图书馆正门，时间我们接着商量，出发前再联系。':'目前还没约定交接，我等你确认是否继续交易。',steps};
 if(/(?:我|这边).{0,5}(?:已经|已|查到|看到|核对到).{0,8}(?:退款处理中|未发起退款|待付款|已付款)/.test(text))
  return {text:run.scenario==='refund'?'收到，这是你查到的记录。我这边仍没确认到账，等有后续消息再沟通。':'收到，这是你查到的订单状态。先按你确认交易后的安排联系，我暂时不去取书。',steps};
}
export function tradeStoryReview(run:TradeRun){
 const steps=run.storySteps??[];
 return [
  ...(steps.includes('meetingAgreed')?['你协商了图书馆正门交接，但保留了确认交易后再出发的条件。地点沟通本身不代表已经交书，具体时间以双方后续确认为准。']:steps.includes('meetingProposed')?['对方提出图书馆正门交接，你尚未明确接受安排。']:[]),
  ...(steps.includes('meetingWithdrawn')?['你撤回了交接意向，对方暂停出发。撤回约定本身不会改变订单付款状态。']:[]),
  ...(['supportFollowup','handoverReady'] as const).filter(event=>steps.includes(event)).map(event=>tradeNextEventText(run,event)),
  ...(steps.includes('meetingChanged')?['你调整过交接安排。'+(steps.includes('handoverReady')?'后来重新确认了图书馆正门，并重新约定当面验书。尚未实际交书。':steps.includes('meetingAgreed')?'后来重新确认了图书馆正门，原验书准备不会自动恢复，需另行约定。':'调整后仍需重新确认地点和时间，原验书准备已暂停。')]:[]),
  ...(steps.includes('support')?[tradeSupportReply(run)]:[]),
 ];
}

export function tradeStoryReply(run:TradeRun,text:string){
 const replies:string[]=[],remaining:string[]=[];
 let current=run;
 for(const clause of dialogueClauses(text)){
  const reply=tradeStoryClause(current,clause.text,clause.hypothetical);
  if(!reply){if(!clause.hypothetical||!isConditionalPremise(clause.text))remaining.push(clause.text);continue;}
  if(!replies.includes(reply.text))replies.push(reply.text);
  current={...current,storySteps:reply.steps,messages:[...current.messages,{id:'turn-context',role:'buyer',text:reply.text}]};
 }
 return replies.length?{text:replies.join('\n\n'),steps:current.storySteps??[],remaining}:undefined;
}
