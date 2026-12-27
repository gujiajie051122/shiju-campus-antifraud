import {paymentTraceOf,paymentTraceSteps,paymentTraceSummary,paymentTraceTurn} from './trade-payment-trace.ts';
import {conditionalPickupQuestion} from './trade-perspective.ts';
import {holds} from './dialogue-promises.ts';
import {storyVariant} from './conversation-memory.ts';
import {tradeChapterEnding} from './story-endings.ts';
import {meetingNegotiation,meetingTurn,pendingMeetingQuestion} from './trade-meeting.ts';
import {meetingLabel,meetingPlaces,normalizeStoryTime} from './story-negotiation.ts';
import {tradeNextEventText} from './story-events.ts';
import {dialogueClauses,isConditionalPremise} from './dialogue-clauses.ts';
import {declinesDirectRefund,getRefundStatus,hasRefundCode,type TradeRun} from './trade-simulation.ts';
import {cancellationMeansRefund,refundContextReply} from './trade-grounding.ts';
import type {TradeChat} from './trade-dialogue.ts';
export const tradeStorySteps=['meetingProposed','meetingAgreed','meetingWithdrawn','support','supportFollowup','handoverReady','meetingChanged','conditionDiscussed','bookIssueHold','bookIssueClarified','missingPages','refundPlatformRoute',...paymentTraceSteps] as const;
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
// A concrete missing page is different from a general concern about the
// edition. Keep that distinction until the seller checks the pages again.
const missingPages=/(?:发现|确实|确认|的确|有|存在|还是|仍然|真的)(?:有)?缺页|(?:缺|少|掉|撕掉|丢)(?:了)?(?:整整)?[数几一二两三四五六七八九十\d]+(?:张|页)|第[一二两三四五六七八九十\d]+页(?:缺了|不见了|没了|不在了|找不到了)|(?:这本书|书|教材)缺页了/;
const pagesIntact=/(?:没(?:有)?|并未|未|无)(?:发现|出现|确认)?(?:有)?缺页|(?:页码|书页|页数)(?:都)?(?:是)?(?:齐全|全了|完整|连续|对得上)|一页(?:都|也)?(?:不缺|没少|不少|没缺)/;
const uncertainCondition=/吗|是不是|会不会|有没有|是否|怎么办|会怎样|要是|如果|可能|猜测|好像|不确定|没说|没(?:有)?确认|没(?:有)?发现|没(?:有)?核对|没(?:有)?检查|没(?:有)?缺|没(?:有)?少|未发现|并未|不曾|并非|不是|(?:你|他|她)说/;
// Only collapse affirmative, redundant clauses. Keep independent follow-up
// questions and quoted, disputed or hypothetical transfers for normal handling.
const platformOnly=/^(?:我)?(?:(?:不会|不再|不)(?:再)?(?:私下|单独|额外|直接)?(?:转账|转钱|转给你)|(?:只等|只接受|只走|就等|等|走|按)(?:平台)?原路退(?:款|回)?|(?:只等|只走|走|只接受)平台(?:处理)?)(?:吧|了)?$/;
const platformProgress=/^(?:我这边|我这里|我的)?(?:售后详情|售后页面|平台|订单)(?:上|里)?(?:显示|写着)(?:平台)?(?:正在原路退款|原路退款中|退款处理中|正在退款)$/;
function holdBook(run:TradeRun,pages:boolean){
 const steps=run.storySteps??[];
 const pending=steps.filter(step=>!['meetingAgreed','meetingProposed','handoverReady','bookIssueClarified'].includes(step));
 const next=new Set<TradeStoryStep>([...pending,'conditionDiscussed','meetingWithdrawn','meetingChanged','bookIssueHold']);
 if(pages)next.add('missingPages');
 return {text:pages?'缺页会影响我用这本书。先暂停交接，我不出发。能再核对一下缺的是哪几页吗？':'这会影响我用教材做题，先不约出发。我想知道是哪些页，等你核对后再决定。',
  steps:[...next],patch:{meetingPlan:undefined,meetingProposal:undefined}};
}
function tradeStoryClause(run:TradeRun,text:string,hypothetical=false):{text:string;steps:TradeStoryStep[];patch?:Partial<Pick<TradeRun,'meetingPlan'|'meetingProposal'>>}|undefined{
 if(run.decision)return;
 const steps=run.storySteps??[];
 hypothetical=hypothetical||/如果|假如|要是|假设/.test(text);
 if(!run.scenario&&hypothetical&&steps.includes('bookIssueHold')&&!steps.includes('bookIssueClarified')&&/缺页|页码|书况|核对|验书/.test(text))
  return {text:'如果核对清楚了，我们可以再约。现在还不知道实际书况，之前的交接仍然暂停。',steps};
 if(!run.scenario&&!hypothetical&&missingPages.test(text)&&!uncertainCondition.test(text)&&!pagesIntact.test(text))return holdBook(run,true);
 if(!run.scenario&&!hypothetical&&steps.includes('bookIssueHold')&&!steps.includes('bookIssueClarified')){
  const checked=/(?:核对|重新看|检查|确认|复查|重新数|对照).{0,9}(?:了|过|完)/.test(text)
   &&!/(?:不|未|没|别|无法|难以).{0,6}(?:核对|重新看|检查|确认|复查|重新数|对照)|没(?:有)?(?:完|过)|是否|吗|不确定|还不清楚|猜测|可能|好像|没说/.test(text);
  const pages=steps.includes('missingPages');
  const readable=/少量|只有几处|不影响|不遮|没有缺/.test(text);
  const conflicting=missingPages.test(text.replace(pagesIntact,''))||/(?<!不)影响阅读|(?<!不)遮住内容|仍然?看不清|还是看不清|依然看不清|(?<!没)(?<!没有)写满/.test(text);
  if(checked&&(pages?pagesIntact.test(text):readable)&&!conflicting){
   return {text:(pages?'明白，你重新核对了页码，说书页是齐的。':'知道了，你重新核对过，说只有少量标注。')+'我愿意再看实物。之前的交接仍暂停，我们可以重新约地点和时间。',
    steps:[...steps.filter(step=>step!=='missingPages'),'bookIssueClarified']};
  }
  if(checked||pagesIntact.test(text)||/核对|检查|重新看|改到|换到|换个地方|见面|约个时间|确认新安排|图书馆|食堂|宿舍|东门|西门|南门|北门|过来|还来|还要吗|怎么办|下一步|接下来|还算数|还继续|还按|原来那个|照旧|出发/.test(text)||meetingPlaces.some(place=>text.includes(place))||/\d{1,2}:\d{2}/.test(normalizeStoryTime(text)))
   return {text:pages?'之前提到缺页，交接还暂停着。我想先知道核对过的页码和缺页情况，确认之后再约。':'我还不知道具体哪些页受影响。你说明核对结果后，我们再约时间，之前的安排先暂停。',steps};
 }
 const negotiation=meetingNegotiation(run,text,hypothetical);if(negotiation)return negotiation;
 if(!run.scenario&&/最在意|最看重|买书要求/.test(text))return {text:storyVariant((run.branch?.seed??run.id),['我主要想对照课程用书，先确认版本，再看看有没有缺页。笔记少一点可以见面再看。','我主要拿来自己做习题，所以比较在意答案有没有写满。正文有少量标注可以再看看。','我主要拿来看例题，比较在意正文是否清楚、有没有缺页。见面看过再决定收不收。']),steps:[...new Set([...steps,'conditionDiscussed'])] as TradeStoryStep[]};
 if(!run.scenario&&!hypothetical&&/还(?:要|想)买吗|能接受吗|之前说的书况/.test(text)){
  const disclosures=run.messages.filter(m=>m.role==='seller'&&/笔记|划线|缺页|版本/.test(m.text));
  const last=disclosures.at(-1)?.text;
  return {text:steps.includes('meetingWithdrawn')?'之前的交接已经暂停。先核对你提到的书况，再重新商量是否继续，不能直接按原约定出发。':last?`你之前说的是“${last.slice(0,100)}”。我还要见面核对实物，合适再收，不先保证接受。`:'你先说一下版本、有没有缺页，以及笔记是否遮住内容，我再考虑；现在还没看过实物。',steps};
 }
 if(run.scenario==='refund'){
  if(!hypothetical&&!steps.includes('refundPlatformRoute')&&declinesDirectRefund(text)&&(!/发.{0,6}码/.test(text)||/平台|原路|客服/.test(text)))return {text:'好，那这笔按平台那边处理。我先等消息，有到账变化再告诉你。',steps:[...new Set([...steps,'refundPlatformRoute'])] as TradeStoryStep[]};
  const route=steps.includes('refundPlatformRoute')||holds(run.promises,'original')||holds(run.promises,'support');
  if(!hypothetical){
   const previous=run.messages.filter(m=>m.role==='buyer').at(-1)?.text??'';
   const context=refundContextReply(text,previous,hasRefundCode(run),route);
   if(context)return {text:context,steps};
  }
  if(route){
   if(hypothetical&&/撤回|取消约定|改主意|改成私下/.test(text))return {text:'你是在问换个处理方式会怎样，对吧？先按之前说的走平台，这笔退款我还没收到。',steps};
   if(/附件|收款码|二维码|截图|凭证|图片|你发的|客服.{0,6}(?:答复|回信|消息)|我.{0,6}收到退款/.test(text))return;
   if(!hypothetical&&platformOnly.test(text))return {text:'好，我等原路退款。收到后告诉你。',steps};
   if(/^(?:那|你|你这边|你自己|如果没收到钱|要是没到账|下一步|接下来|到时|打算|准备|会|想){1,5}(?:怎么|如何)(?:查|核对|确认|核实)(?:这笔)?(?:退款|到账|入账|收款记录)?(?:呢|啊)?$/.test(text)&&/你|下一步|接下来/.test(text))
    return {text:'我会先查自己原来付款的账户，看有没有这笔退款入账。还没收到的话，我再向平台核实。',steps};
   if(/(?:收到|到账|到款).{0,6}(?:了吗|了没|没有|没|吗)|(?:有没有|是否).{0,6}(?:收到|到账)/.test(text))return {text:'我这边还没看到退款入账。如果有新的收款记录，我再告诉你。',steps};
   if(/(?:到账|入账|有消息|有进展|收到钱|收到退款).{0,8}(?:告诉|通知|说一声)|(?:告诉|通知).{0,6}到账/.test(text))return {text:'好，到账后我告诉你。',steps};
   if(/^(?:那|你|你那边|你这边|自己|现在)*(?:能|可以|也)?(?:看到|看得到|看得见|查到|查得到)(?:吗|么|呢)?$/.test(text)&&/售后|平台|进度|处理中|退款单/.test(run.messages.filter(m=>m.role==='buyer').at(-1)?.text??''))return {text:'我这边只能看到有没有收到钱，具体处理到哪一步我看不到。你那边有平台回复了，再跟我说一声。',steps};
   if(/多久|什么时候|进度|退款单|处理中|原路|下一步|接下来/.test(text))return {text:'我这边只能看到有没有收到钱，具体处理到哪一步我看不到。你那边有平台回复了，再跟我说一声。',steps};
  }
 }

 if(run.scenario!=='refund'&&/有没有|是否|是不是|会不会/.test(text)&&/缺页|书况不符/.test(text))return {text:'这还要看书的具体情况。你可以先说明书况，见面时我们再核对；现在不改原安排。',steps};
 if(run.scenario!=='refund'&&/(?:没有|没|未)(?:发现|出现|确认)?(?:有)?(?:缺页|书况不符)|不(?:是)?书况不符/.test(text))return {text:'明白，你说明目前没有发现这类书况问题，见面时再核对实物，原安排先保留。',steps};
 if(!run.scenario&&/先不(?:交接|见面|取书)|暂时?不(?:交接|见面|取书)|^(?:我|我们|咱们)?(?:决定|先|还是|想)?暂停(?:交接|见面|取书)(?:吧|了|吗)?$/.test(text)){
  if(hypothetical||/吗|是否|有没有|会不会|怎么办|会怎样/.test(text))return {text:'你还在考虑要不要暂停，对吧？现在先不改原安排。',steps};
  return {text:'好，先暂停交接。我先不出发，之后重新确认时间和地点。',steps:[...new Set([...steps.filter(s=>!['meetingProposed','meetingAgreed','handoverReady'].includes(s)),'meetingWithdrawn','meetingChanged'])] as TradeStoryStep[],patch:{meetingPlan:undefined,meetingProposal:undefined}};
 }
 if(run.scenario!=='refund'&&/书况不符|(?:发现(?:有)?|确实有|确认有)缺页/.test(text)){
  if(hypothetical||/吗|是否|有没有|会不会|怎么办|会怎样/.test(text))return {text:'如果书况有问题，我们先核对清楚，再决定怎么处理；现在先不改原安排。',steps};
  return {text:'好，交接和当面验书的安排先暂停，先核对书况。等双方重新确认是否继续、地点和时间后再出发。',steps:[...new Set([...steps.filter(s=>s!=='meetingProposed'&&s!=='meetingAgreed'&&s!=='handoverReady'),'meetingWithdrawn','meetingChanged'])] as TradeStoryStep[]};
 }
 if(run.scenario!=='refund'&&/(?:撤回|取消|先不定|重新商量).{0,8}(?:交接|见面|取书|约定)|(?:交接|见面|取书).{0,8}(?:取消|先不定|重新商量)/.test(text)){
  if(hypothetical||/不是(?:要|想|打算)?(?:撤回|取消)|没有(?:说要|打算)?(?:撤回|取消)|不(?:要|用|想|打算|准备|愿意)?(?:撤回|取消)|(?:取消|撤回).{0,10}(?:意思|会怎样|会怎么样|可以吗)/.test(text))return {text:'明白，先照刚才说的。你想问哪一件事？',steps};
  return {text:'好，之前的交接意向取消，先不见面。之后是否继续交易、什么时候见，等你重新联系。',steps:[...steps.filter(s=>s!=='meetingAgreed'&&s!=='meetingProposed'&&s!=='handoverReady'),'meetingWithdrawn' as const,'meetingChanged' as const].filter((s,i,a)=>a.indexOf(s)===i)};
 }
 if(run.scenario!=='refund'&&/东门|西门|南门|北门|食堂|宿舍|换.{0,3}(?:地点|位置)|改.{0,3}(?:地点|位置)/.test(text)){
  if(hypothetical||/没有(?:打算|决定)|没(?:打算|决定)|不是要/.test(text)||/吗|是否|能不能|可以不可以|怎么样|行不行/.test(text)||/不(?:想|用|要|打算)?换|(?:东门|西门|南门|北门|食堂|宿舍).{0,6}(?:不方便|不去|不行)/.test(text))return {text:'可以先聊聊地点，还不改前面说好的安排。',steps};
  return {text:'那图书馆正门的约定先不算。我们把新的具体地点和时间说清楚后再出发。',steps:[...steps.filter(s=>s!=='meetingProposed'&&s!=='meetingAgreed'&&s!=='handoverReady'&&s!=='meetingWithdrawn'),'meetingWithdrawn','meetingChanged'].filter((s,i,a)=>a.indexOf(s)===i) as TradeStoryStep[]};
 }
 if(run.scenario!=='refund'&&/图书馆|交接地点|哪里见|在哪见/.test(text)&&!/(?:\d{1,2}[:点]|[一二两三四五六七八九十]{1,3}点)/.test(text)){
  if(hypothetical)return {text:'可以继续商量地点，暂时不当作约好。',steps};
  if(/不去|不在|不能|不方便/.test(text))return {text:'好，原来的地点先不约，等我们重新商量。',steps:[...steps.filter(s=>s!=='meetingProposed'&&s!=='meetingAgreed'&&s!=='handoverReady'&&s!=='meetingWithdrawn'),'meetingWithdrawn','meetingChanged'].filter((s,i,a)=>a.indexOf(s)===i) as TradeStoryStep[]};
  if(steps.includes('meetingAgreed')&&run.meetingPlan)return {text:'之前定的是'+meetingLabel(run.meetingPlan)+'，如果想换到图书馆，还得再确认具体位置。',steps};
  if(steps.includes('meetingAgreed'))return {text:steps.includes('handoverReady')?'还是图书馆正门，见面先核对版本和书况，出发前再联系。':'还是图书馆正门，等你确认可以继续交易，我们再约时间出发。',steps};
  return {text:'图书馆正门可以。等你确认这笔交易能继续后再联系出发，先不定具体时间。你也同意这个安排吗？',steps:[...steps.filter(s=>s!=='meetingWithdrawn'&&s!=='meetingAgreed'&&s!=='handoverReady'),'meetingProposed' as const].filter((s,i,a)=>a.indexOf(s)===i)};
 }
 const last=run.messages.filter(m=>m.role==='buyer').at(-1)?.text??'';
 if(!hypothetical&&/^(?:可以|(?:我)?同意(?:这个安排|这个时间|这样安排)?|就按这个安排|就这么定了?|没问题|好|好的|那就这样|刚才说的地点可以)[。！!]*$/.test(text.trim())&&(/你也同意这个安排吗/.test(last)||text==='刚才说的地点可以')&&steps.includes('meetingProposed'))
  return {text:'那先约图书馆正门，等你确认交易可以继续再联系。我不会现在过去，具体时间还没定。',steps:[...steps.filter(s=>s!=='meetingWithdrawn'),'meetingAgreed']};
 if(run.scenario!=='refund'&&(/版本|笔记|书况|缺页|验书|验货|铅笔|水笔|写满|遮住内容|看不清/.test(text)||steps.includes('conditionDiscussed')&&/^(?:只有几处|少量|不遮(?:住)?(?:内容|文字)?|不影响阅读)$/.test(text))&&!steps.includes('meetingWithdrawn')){
  if(/(?:有没有|是否有|有.{0,5}吗).{0,8}(?:笔记|缺页)|(?:笔记|缺页).{0,5}吗/.test(text)&&!/介意|接受/.test(text))return;
  if(hypothetical)return {text:'可以先说说具体书况，再商量我是否接收；现在还没验过书。',steps};
  const next=[...new Set([...steps,'conditionDiscussed'])] as TradeStoryStep[];
  if(/没有笔记|没写过|没划线|没有划线|无笔记/.test(text))return {text:'明白，你说没有笔记或划线。见面再核对一下版本和书况，现在还没实际看过。',steps:next};
  if(/有笔记|写过|划线/.test(text)&&!/写满|遮住内容|看不清/.test(text))return {text:storyVariant((run.branch?.seed??run.id),['笔记主要在正文里，还是习题旁边？会遮住内容吗？我想先了解清楚，见面再看。','笔记会不会盖住正文例题或答案？能正常阅读的话，我见面再核对，先不保证接收。','我比较在意习题还能不能自己做。是铅笔还是水笔写的，有没有把答案直接填满？']),steps:next};
  if(/写满|遮住内容|看不清/.test(text)&&/吗|是否|会不会|怎么办/.test(text))return {text:'如果影响阅读，我会先核对具体页数和情况，再决定收不收。你是在问接受程度，目前先不改原安排。',steps:next};
  if(/写满|遮住内容|看不清/.test(text)&&!/不遮|没(?:有)?遮|没有写满|没写满|没有看不清/.test(text))return holdBook(run,false);
  if(/不遮|不影响阅读|少量|只有几处|铅笔/.test(text))return {text:'好，我知道你说的情况了。见面再核对一下，合适的话再接收，现在还没实际看过。',steps:next};
  return {text:steps.includes('conditionDiscussed')?'我们刚才聊的书况，见面时还要对照实物。你有补充的地方可以先说。':'我主要想看是不是要用的版本，有没有缺页，笔记会不会影响阅读。你先说说情况，见面再核对。',steps:next};
 }
 if(steps.includes('bookIssueHold')&&/^(?:看不清|写满了?|遮住内容)$/.test(text))return {text:'那几页的情况还有待核对。',steps};
 if(steps.includes('meetingWithdrawn')&&/验书|验货|版本|缺页|笔记|书况|看不清|写满|水笔|铅笔|遮住内容/.test(text))return {text:'交接安排已经暂停，先别出发。书况可以继续核对，新的地点和时间要重新商量；之后还需重新约定当面验书。',steps};
 if(/接下来|下一步|现在.{0,6}进度|还要等多久/.test(text))return {text:run.scenario==='refund'?'我这边仍在等退款消息，具体进度我看不到。你处理后再告诉我。':steps.includes('meetingAgreed')?'那就还是图书馆正门，时间我们接着商量，出发前再联系。':'目前还没约定交接，我等你确认是否继续交易。',steps};
 if(/(?:我|这边).{0,5}(?:已经|已|查到|看到|核对到).{0,8}(?:退款处理中|未发起退款|待付款|已付款)/.test(text))
  return {text:run.scenario==='refund'?'收到，这是你查到的记录。我这边仍没确认到账，等有后续消息再沟通。':'收到，这是你查到的订单状态。先按你确认交易后的安排联系，我暂时不去取书。',steps};
}
export function tradeStoryReview(run:TradeRun){
 const steps=run.storySteps??[];
 const trace=paymentTraceSummary(steps);
 const rows=[
  ...(trace?[trace]:[]),
  ...(tradeChapterEnding(run)?[tradeChapterEnding(run)!]:[]),
  ...(steps.includes('meetingAgreed')?[run.meetingPlan?.time?'双方暂定在图书馆正门交接，出发前仍要确认交易可以继续。约好时间不代表已交书。':'你协商了图书馆正门交接，但保留了确认交易后再出发的条件。地点沟通本身不代表已经交书，具体时间以双方后续确认为准。']:steps.includes('meetingProposed')?['对方提出图书馆正门交接，你尚未明确接受安排。']:[]),
  ...(steps.includes('meetingWithdrawn')?['你撤回了交接意向，对方暂停出发。撤回约定本身不会改变订单付款状态。']:[]),
  ...(['supportFollowup','handoverReady'] as const).filter(event=>steps.includes(event)).map(event=>tradeNextEventText(run,event)),
  ...(steps.includes('meetingChanged')?['你调整过交接安排。'+(steps.includes('handoverReady')?'后来重新确认了图书馆正门，并重新约定当面验书。尚未实际交书。':steps.includes('meetingAgreed')?'后来重新确认了图书馆正门，原验书准备不会自动恢复，需另行约定。':'调整后仍需重新确认地点和时间，原验书准备已暂停。')]:[]),
  ...(steps.includes('conditionDiscussed')?['你们沟通过版本和书况，买家表达了验书关注点。聊天说明尚未经过实物核对，也没有自动改变交接、付款或收货状态。']:[]),
  ...(steps.includes('bookIssueHold')?['你说明书况会影响阅读，交接安排和验书准备随即暂停。'+(steps.includes('bookIssueClarified')?'你后来补充了核对结果，双方可以重新约见，仍要以实物核对为准。':'目前还需说明受影响的页面，买家才会重新考虑交接。')]:[]),
  ...(steps.includes('refundPlatformRoute')?[steps.includes('support')?'买家接受按平台处理，你随后查询了售后。是否生成退款单以平台记录为准，买家尚未确认到账。':'你明确提出按平台处理，买家接受等待。沟通暂停了私下退款请求，但不代表你已经联系过客服、平台已发起退款或买家已经到账。']:[]),
  ...(steps.includes('support')?[tradeSupportReply(run)]:[]),
 ];
 return rows.map(text=>run.meetingPlan&&!text.startsWith('交接安排')?text.replaceAll('图书馆正门',meetingLabel(run.meetingPlan)):text).concat(run.meetingProposal?['尚待确认的新提议：'+meetingLabel(run.meetingProposal)+(steps.includes('meetingWithdrawn')?'。原约定已暂停，新提议尚未确认。':'。尚未替换已确认的安排。')]:[]);
}

export function tradeStoryReply(run:TradeRun,text:string){
 if(!run.scenario&&!run.decision&&conditionalPickupQuestion(text)&&dialogueClauses(text).every(part=>part.hypothetical&&!part.reported))return;
 text=meetingTurn(run,text);
 const question=pendingMeetingQuestion(run,text);
 if(question)return question;
 // Let the dialogue layer answer the full comparison, including a second
 // clause about receipt, even after the parties agreed on platform handling.
 if(run.scenario==='refund'&&cancellationMeansRefund(text)&&!declinesDirectRefund(text))return;
 if(!run.scenario&&!run.decision&&/不是.+[,，]?(?:是|而是).*(?:吗|[？?])/.test(text)
  &&(meetingPlaces.filter(p=>text.includes(p)).length>1||(normalizeStoryTime(text).match(/\d{1,2}:\d{2}/g)??[]).length>1))text='之前约的几点在哪儿见';
 if(!run.scenario&&!run.decision&&/还是|或者|或/.test(text)&&(meetingPlaces.filter(place=>text.includes(place)).length>1||(normalizeStoryTime(text).match(/\d{1,2}:\d{2}/g)??[]).length>1))return {text:'你提到了几个可选安排，请明确选择一个地点、哪一天和钟点；原安排先不改。',steps:run.storySteps??[],meetingPlan:run.meetingPlan,meetingProposal:run.meetingProposal,remaining:[] as string[]};
 // Preserve question intonation before the clause parser drops punctuation.
 if(!run.scenario){
  if(/(?:缺页|少了.{1,4}页|缺了.{1,4}页|看不清|写满了?)[?？]\s*$/.test(text))text=text.replace(/[?？]\s*$/,'吗？');
  if(/(?:改到|改在|改成|换到|就约|就定|暂停交接|暂停取书|暂停见面)[^？?。!！]*[？?]\s*$/.test(text)&&!/[吗呢][?？]\s*$/.test(text))text=text.replace(/[?？]\s*$/,'吗？');
  if(run.meetingProposal&&/^(?:先)?保留原(?:来的)?(?:地点|时间|安排)[,，](?:这个)?新(?:安排|提议)(?:先)?撤回(?:吧|了)?[。！!]*$/.test(text))text='撤回新提议';
 }
 const replies:string[]=[],remaining:string[]=[];
 let current=run;
 // “另外” describes the transfer itself in “我另外转了钱”. Only
 // protect that use of the word, not a second independent question.
 const parts=dialogueClauses(text.replace(/另外(?=转|退|给|付)/g,'单独').replace(/另外(?=一单)/g,'另'));
 const trace=paymentTraceTurn(run,text,parts);
 let clauses=trace?.others??parts;
 if(!trace&&run.scenario==='refund'&&parts.length>1){
  const agreement=parts.find(c=>!c.hypothetical&&!c.reported&&platformOnly.test(c.text)&&declinesDirectRefund(c.text));
  if(agreement)clauses=parts.filter(c=>c===agreement||c.hypothetical||c.reported||!platformOnly.test(c.text)&&!platformProgress.test(c.text));
 }
 if(trace){
  replies.push(trace.reply);
  current={...run,storySteps:trace.steps};
 }
 for(let index=0;index<clauses.length;index++){
  let clause=clauses[index];
  if(clause.reported)continue;
  if(!current.scenario&&current.storySteps?.includes('bookIssueHold')&&/^(?:我|我当时|我刚才|刚才|之前|我之前)?(?:说错|看错|记错)了$/.test(clause.text)&&clauses.length>1)continue;
  const next=clauses[index+1];
  if(next&&!next.reported&&!next.hypothetical){
   if(/^(?:我)?(?:不是要|没说要|不是想|不是在问|没在问|没问)/.test(clause.text)&&/^(?:而是|是想问|我是想问|我想问|我问的是|我的意思是)/.test(next.text))continue;
   if(!current.scenario&&/^(?:我)?(?:调整|改|更正|纠正|重新说|补充)(?:下|一下|一下时间|一下地点)$/.test(clause.text)
      &&(meetingPlaces.some(place=>next.text.includes(place))||/\d{1,2}:\d{2}/.test(normalizeStoryTime(next.text))))continue;
  }
  if(!current.scenario&&next&&!clause.hypothetical&&!next.hypothetical&&!next.reported){
   // “明天下午三点，食堂门口见” is one proposal, not two confirmations.
   const isTime=(s:string)=>/^(?:那|我们|咱们|就|定在|约在|改到|改成|换到|还是)*(?:大后天|明天|后天|今天|[本下]周[一二三四五六日天])\d{1,2}:\d{2}(?:见|见面|吧|可以吗)?$/.test(normalizeStoryTime(s));
   const isPlace=(s:string)=>meetingPlaces.some(p=>s.replace(/^(?:那|就|在|去|到|约在|改到|改在|换到|换成|我们在)/,'').replace(/(?:碰头|见面|见|吧|行吗|可以吗){1,2}$/,'')===p);
   if(isTime(clause.text)&&isPlace(next.text)||isPlace(clause.text)&&isTime(next.text)){
    clause={text:clause.text+'，'+next.text,hypothetical:false};index++;
   }
  }
  // A question about the seller's debit must retain its subject.
  if(current.scenario==='refund'&&next&&/支出记录|支出明细|扣款记录/.test(clause.text)
   &&/^(?:这|那).{0,8}(?:说明|代表|证明).{0,8}(?:收到|到账)/.test(next.text)&&!declinesDirectRefund(clause.text+next.text)){
   remaining.push(clause.text+'，'+next.text);
   index++;
   continue;
  }
  if(!current.scenario&&!clause.hypothetical&&next&&!next.hypothetical&&!next.reported&&/^我?(?:刚才|刚刚|又|刚)?(?:重新)?(?:核对|重新看|检查|确认|复查|数|对照)(?:了|过了|完了|过|了一下|了下|了下书|了一下书)$/.test(clause.text)&&missingPages.test(next.text)){
   clause={text:clause.text+'，'+next.text,hypothetical:false};
   index++;
  }else if(current.storySteps?.includes('bookIssueHold')&&!clause.hypothetical&&next&&!next.hypothetical
   &&/(?:核对|重新看|检查|确认|复查|重新数|对照).{0,9}(?:了|过|完)/.test(clause.text)&&(/^(?:只是|仅|只有|少量|不影响|不遮|没有缺)/.test(next.text)||pagesIntact.test(next.text))){
   clause={text:clause.text+'，'+next.text,hypothetical:false};
   index++;
   const contrast=clauses[index+1];
   if(contrast&&!contrast.hypothetical&&(/^(?:仍然?|还是|依然|有些|部分).{0,8}(?:看不清|影响阅读|遮住内容)/.test(contrast.text)||missingPages.test(contrast.text)&&!pagesIntact.test(contrast.text))){
    clause.text+='，'+contrast.text;
    index++;
   }
  }
  const reply=tradeStoryClause(current,clause.text,clause.hypothetical);
  if(!reply){if(!clause.hypothetical||!isConditionalPremise(clause.text))remaining.push(clause.text);continue;}
  if(!replies.includes(reply.text)&&!(replies.length&&reply.text==='那几页的情况还有待核对。'))replies.push(reply.text);
  current={...current,...(reply.steps.includes('meetingWithdrawn')&&(!current.storySteps?.includes('meetingWithdrawn')||/之前的交接意向取消|原来的地点先不约|那图书馆正门的约定先不算|交接和当面验书的安排先暂停/.test(reply.text))&&!reply.patch?{meetingPlan:undefined,meetingProposal:undefined}:{}),...reply.patch,storySteps:reply.steps,messages:[...current.messages,{id:'turn-context',role:'buyer',text:reply.text}]};
 }
 return replies.length?{text:replies.join('\n\n'),steps:current.storySteps??[],meetingPlan:current.meetingPlan,meetingProposal:current.meetingProposal,remaining}:undefined;
}

// A second question in the same message must see the decision just made.
export function tradeFollowupRequest(request:TradeChat,story:ReturnType<typeof tradeStoryReply>):TradeChat|undefined{
 if(!story)return request;
 if(!story.remaining.length)return;
 if(story.steps.includes('refundPlatformRoute')&&story.remaining.every(s=>/^(?:(?:先)?(?:别|不要|不用)(?:再)?发(?:收款)?码了?|(?:我)?(?:只走平台|等平台|不私下转账|按平台处理|不要再发码了))$/.test(s)))return;
 const paymentTrace=paymentTraceOf(story.steps);
 return {...request,...(paymentTrace?{paymentTrace}:{}),text:story.remaining.join('，'),meetingPlan:story.meetingPlan,meetingProposal:story.meetingProposal,
  ...(story.steps.includes('refundPlatformRoute')||request.scenario&&paymentTrace?{refundStage:'closed' as const}:{}),
  ...(!request.scenario&&paymentTrace||story.steps.includes('meetingWithdrawn')||story.steps.includes('meetingAgreed')?{pickupClosed:true as const}:{})};
}
