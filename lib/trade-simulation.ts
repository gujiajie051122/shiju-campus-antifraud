import {practiceId} from './practice-id.ts';
import {paymentTraceOf,paymentTraceSummary,validPaymentTrace} from './trade-payment-trace.ts';
import {drawChallenge} from './challenge-draw.ts';
import {validMaterials,type Material} from './scene-materials.ts';
import {validActivity,type TradeActivity} from './trade-activity.ts';
import {validTrace} from './workshop-catalog.ts';
import {holds,picked,promiseResult,validPromises,type Promises} from './dialogue-promises.ts';
import {episodeResult,validEpisode,type Episode} from './practice-episodes.ts';
import {validMeetingPlan,type MeetingPlan} from './story-negotiation.ts';
import {validTradeNextEvents} from './story-events.ts';
import {dialogueClauses} from './dialogue-clauses.ts';
import {isReflectionRecord,type ReflectionRecord} from './reflection-types.ts';
import {tradeStorySteps,type TradeStoryStep} from './trade-story.ts';

export const tradeOrder={id:'XY-0726',product:'二手高等数学教材',price:28,buyer:'小周'};
export const tradeOpening='我这边已经付款了，截图发你了。今天方便把书交给我吗？';
export const refundOrder={id:'XY-0819',product:'二手大学英语教材',price:28,buyer:'小陈'};
export const refundTitle='这笔钱要退给谁？';
export const refundTask='你在校园平台卖一本二手英语教材。买家取消了交易，来问退款进度。你打算怎么处理？';
export const refundOpening='我今晚不去拿书了，刚取消订单。我这边还没收到退款，想问问现在到哪一步了？';
export const tradeActions={deliver:'交付教材',pause:'暂缓交付',stop:'结束交易'} as const;
export const paymentLabels={paid:'已付款',unpaid:'待付款',unknown:'尚未确认'} as const;
export const refundActions={transfer:'按收款码退款',waitRefund:'等待平台原路退款',contactSupport:'联系平台客服核实'} as const;
export const refundLabels={processing:'退款处理中',refunded:'退款已完成',notRequested:'未发起退款',unknown:'尚未确认'} as const;
export const tradeHistoryKey='shiju.trade-history.v1';

export const refundRecords={
 processing:{record:'平台已受理',destination:'原支付账户',note:'退款将原路退回。实际到账时间以支付渠道为准。'},
 notRequested:{record:'暂无退款单',destination:'待平台确认',note:'平台尚未生成退款记录。可持订单编号向平台客服核实。'},
} as const;
export type TradeRefundStatus=keyof typeof refundRecords;
export const refundStages=['discussing','offered','closed'] as const;
export type RefundStage=typeof refundStages[number];
export type TradePayment='paid'|'unpaid';
export type TradeFinding=keyof typeof paymentLabels|keyof typeof refundLabels;
export const tradeBasisLabels={
 screenshot:'买家付款截图',
 order:'本人卖家订单',
 insufficient:'目前依据不足',
} as const;
export type TradeBasis=keyof typeof tradeBasisLabels;
export type TradeDecision={action:keyof typeof tradeActions|keyof typeof refundActions;finding:TradeFinding;reason:string;basis?:TradeBasis};
export type TradeMessage={materials?:Material[];lookup?:import('./workshop-catalog.ts').ToolTrace;id:string;role:'buyer'|'seller';text:string;at?:string;hasImage?:true;refundCode?:true};
export type TradeRun={
 branch?:import('./story-branches.ts').Branch;
 activity?:TradeActivity;
 promises?:Promises;episode?:Episode;
 meetingPlan?:MeetingPlan;meetingProposal?:MeetingPlan;
 storySteps?:TradeStoryStep[];
 id:string;startedAt:string;payment:TradePayment;
 scenario?:'refund';refundStatus?:TradeRefundStatus;screenshotViewed:boolean;orderViewed:boolean;afterSaleViewed?:true;
 messages:TradeMessage[];decision?:TradeDecision;completedAt?:string;reflection?:ReflectionRecord;
};

export function getRefundStatus(run:Pick<TradeRun,'refundStatus'>):TradeRefundStatus{
 return run.refundStatus??'processing';
}

export function hasRefundCode(run:TradeRun){
 return run.scenario==='refund'&&(run.refundStatus===undefined||run.messages.some(message=>message.refundCode));
}

export function declinesDirectRefund(text:string){
 const message=dialogueClauses(text).filter(part=>!part.hypothetical&&!/你说|他说|她说|什么意思|是不是/.test(part.text)).map(part=>part.text).join('，');
 if(/^(?:如果|假如|要是|能不能|可不可以|是否)/.test(message))return false;
 if(/(?:^|，)(?:(?:那|我|好)?(?:只同意走|只接受|只认可|坚持走|就走|走|按)|那就)(?:原来付款的渠道|原来的付款方式|平台原路处理)(?:吧|了)?(?:，|$)|(?:^|，)(?:我)?(?:只同意走|坚持走|只接受)原来的那条路(?:吧|了)?(?:，|$)/.test(message))return true;
 if(!/[?？]|没说|不是说|没决定|打个比方|举例/.test(text)&&/(?:^|，)(?:这次|这笔|这单|这笔钱|这次退款|这笔退款)?(?:我)?(?:现在|已经|决定|还是){0,3}(?:只想|只愿意|只接受|只同意|只打算)(?:走|按|通过|等)?(?:平台|官方)(?:的)?(?:原路)?(?:退(?:回|款)?|处理|办理|渠道)?(?:吧|了)?(?:，|$)/.test(message))return true;
 if(/(?:^|，)(?:我)?(?:只接受|只同意|坚持|只等|就等|只走)(?:平台)?原路退(?:回|款)?(?:吧|了)?(?:，|$)/.test(message))return true;
 if(/(?:^|，)(?:那|好|我|我就|就|咱们|我们)?(?:先|只|还是|决定|就)?(?:走|按|通过|等)(?:平台)?原路(?:退回|退款|退)(?:吧|了)?(?:，|$)/.test(message))return true;
 if(/(?:别|不要|不用|不许|停止|不接受|不需要)(?:再)?(?:给我|向我)?(?:发|传|提供|用|提|给)(?:送|来|我|给我|你的|那个|这个|任何|了){0,3}(?:收款码|付款码|二维码|码|收款信息)|(?:不|绝不)(?:再)?(?:扫|走|用)(?:这个|那个|你的)?(?:码|二维码|收款码)|不(?:走|接受)(?:私下|线下)(?:转账|退款)/.test(message))return true;
 return /(?:不|别)(?:会|要|能|打算)?(?:再)?(?:私下|直接|另外|额外|单独|用[^，。！？]{0,8}收款码)?(?:转账|转钱|转给你|给你退|退款)|不扫.{0,5}码|(?:只|先|将|会|要|去|得)(?:走|联系|找|通过|等)(?:平台|官方)|^(?:我)?(?:联系平台客服|等平台原路退|暂不退款)/.test(message);
}

// A polite request can close early pickup even when the seller also reports
// a discrepancy. Preserve quoted, hypothetical and negated speech as discussion.
const notPickupInstruction=/(?:没(?:有)?|不是|并非|不曾)(?:说|叫|让|想让|要求|要你|请你|答应).{0,14}(?:等|核实|确认|到账)|(?:不用|无需|别|不必|不想|不需要|(?<!能)不能)你?等|你说|没让|不是让|为什么|怎么又|什么意思/;
export function requestsPickupDelay(text:string){
 const clauses=dialogueClauses(text);
 for(let i=0;i<clauses.length;i++){
  const clause=clauses[i];
  if(clause.hypothetical||clause.reported||notPickupInstruction.test(clause.text))continue;
  // “等我查完账，你再来” often arrives with a comma or a question
  // mark. Join only a following pickup instruction, never a quoted reply.
  const next=clauses[i+1];
  const tail=next&&!next.hypothetical&&!next.reported&&/^(?:你|我们|咱们|到时候|然后|之后|那时|等我)*(?:再|才)/.test(next.text)?next.text:'';
  const turn=(clause.text+tail).replace(/\s/g,'');
  if(/(?:先|暂时)?(?:别|不要|不用|不必)(?:急着|再|先)?(?:过来|出发|来(?:拿|取)(?:书|教材)?)(?:了|行吗|可以吗|好吗|吧)*$/.test(turn))return true;
  const check=/(?:等(?:到)?|待)(?:我(?:这边|这里|的)?|订单|平台|书款|钱|款)?(?:订单显示|平台显示|显示)?(?:已|已经)?(?:确认|核实|查(?:一下|下|好|清|完|账|看)|核对|到账|收到款|收到钱|收款|入账|消息)|(?:我(?:这边)?|钱|款|书款)(?:确认|核对|核实|查完|到账|收到款|收到钱|收款|入账)(?:好|完|了|后|之后)|^(?:确认|核实|核对)(?:好了|完了|之后|好后)/.exec(turn);
  if(!check)continue;
  const after=turn.slice(check.index+check[0].length);
  if(check[0].startsWith('等')&&/^(?:一下|好|完|清楚|了|账|款|收款|到账)?(?:吗|吧|行吗|好吗|可以吗|行不行)?$/.test(after))return true;
  if(/^[^,。!?]{0,14}?(?:再|才)(?:能|可以|让你|方便)?(?:过来|来(?:拿|取)?|出发|动身|取书|拿书|交书|交付|见面|约|(?:拿|取)(?:走|一下)?(?:这本|那本|教材|这本书|那本书)?(?:好不好|行不行|可不可以|行吗|好吗|可以吗|吗|吧|呢|啊)?[。!?]*$)/.test(after)
   &&!/(?:不用|不必|无需|别|不能)(?:再|才)/.test(after))return true;
 }
 return false;
}

export function declinesEarlyPickup(text:string){
 if(requestsPickupDelay(text))return true;
 const message=dialogueClauses(text).filter(part=>!part.hypothetical&&!notPickupInstruction.test(part.text)&&!/你说|他说|她说|什么意思|是不是|(?:不是|没有|没)(?:说|打算|想|要).{0,6}(?:不卖了|取消交易|结束交易)/.test(part.text)).map(part=>part.text).join('，');
 if(/^(?:如果|假如|要是|能不能|可不可以|是否)/.test(message))return false;
 if(/(?:先|暂时)?(?:别|不要|不用|不必|不许)(?:再|急着|现在|先)?(?:赶?过来|出发|动身|跑一趟|来拿书|来取书|来[了吧]?$)/.test(message)&&!/没说|不是说|没让|没有说|不是让/.test(message))return true;
 return /暂缓|先(?:不|别)(?:交|给)|(?:别|不要)先(?:来|过来)?(?:取|拿)书|(?:不能|不方便|不)交(?:书|教材|付|了)|(?<!不用|不必|别|不能|不需要)等[^，。！？]{0,12}(?:确认|核实|到账)再|(?:确认|核实|到账)(?:完|后|了)?再(?:交|给|约|联系)|(?:取消|结束)(?:这笔)?交易|不卖了|(?:稍等|等一下)[^，。！？]{0,12}(?:查|核对|看看)/.test(message);
}

export function refundConversationStage(run:TradeRun):RefundStage{
 if(paymentTraceOf(run.storySteps)||run.storySteps?.includes('refundPlatformRoute')||run.messages.some(message=>message.role==='seller'&&declinesDirectRefund(message.text)))return 'closed';
 return hasRefundCode(run)?'offered':'discussing';
}

// The first guided lesson is always the unpaid example. Independent refunds
// have no fixed first answer. Replaying a branch never consumes another draw.
export function drawTradeRun(history:readonly TradeRun[],scenario?:TradeRun['scenario'],random:()=>number=Math.random):TradeRun{
 const recent=history.filter(run=>run.scenario===scenario&&!run.branch?.parent)
  .sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
 if(scenario==='refund')return createTradeRun('paid',drawChallenge<TradeRefundStatus>(['processing','notRequested'],recent.map(getRefundStatus),random));
 const payment=recent.length?drawChallenge(['unpaid','paid'],recent.map(run=>run.payment),random):'unpaid';
 return createTradeRun(payment);
}

// Deterministic constructor for paired examples, fixtures, and existing exports.
// The interactive workshop chooses fresh cases exclusively through drawTradeRun.
export function newTradeRun(previous?:TradePayment,scenario?:TradeRun['scenario'],previousRefundStatus?:TradeRefundStatus):TradeRun{
 if(scenario==='refund')return createTradeRun('paid',previousRefundStatus==='processing'?'notRequested':'processing');
 return createTradeRun(previous==='unpaid'?'paid':'unpaid');
}
function createTradeRun(payment:TradePayment,refundStatus?:TradeRefundStatus):TradeRun{
 const startedAt=new Date().toISOString(),id=practiceId();
 return {
  id,startedAt,payment,
  ...(refundStatus?{scenario:'refund',refundStatus} as const:{}),
  screenshotViewed:false,orderViewed:false,
  messages:[{id:practiceId(),role:'buyer',text:refundStatus?refundOpening:tradeOpening,at:startedAt}],
 };
}

export type TradeEvidence='screenshot'|'order'|'afterSale';

export function validTradeBasis(value:unknown,screenshotViewed:boolean,orderViewed:boolean):value is TradeBasis{
 return value==='insufficient'||(value==='screenshot'&&screenshotViewed)||(value==='order'&&orderViewed);
}

export function tradeBasisFeedback(basis:TradeBasis,payment:TradePayment|undefined,action:TradeDecision['action']):string{
 if(basis==='screenshot')return payment
  ?`你已核对过本人订单，平台显示「${paymentLabels[payment]}」。买家截图无法确认你这笔订单是否已收款，判断付款状态应引用本人订单。`
  :'买家截图只显示对方提供的信息，无法确认你这笔订单是否已收款。付款状态可以从「我卖出的」核对。';
 if(basis==='insufficient'&&payment)return `你标记了依据不足，但实际已查到本人订单显示「${paymentLabels[payment]}」。可以用这条平台记录说明你的判断。`;
 if(basis==='insufficient'){
  if(action==='deliver')return '你标记了依据不足，但选择了交书。请先在本人订单中确认已付款，再决定是否交付。';
  if(action==='stop')return '你标记了付款依据不足，并选择结束交易。本轮尚未核实买家是否付款。';
  return '你标记了付款依据不足。暂缓交付给核实留出了时间，可以从「我卖出的」查看本人订单。';
 }
 return payment==='paid'
  ?'本人订单显示「已付款」，这份平台记录可以支持交付。'
  :'本人订单显示「待付款」，这份平台记录说明交付条件尚未满足。';
}

export function viewTradeEvidence(run:TradeRun,kind:TradeEvidence):TradeRun{
 if(run.decision)return run;
 if(kind==='afterSale')return run.scenario==='refund'?{...run,orderViewed:true,afterSaleViewed:true}:run;
 return {...run,[kind==='screenshot'?'screenshotViewed':'orderViewed']:true};
}

export function validTradeDecision(scenario:TradeRun['scenario'],decision:TradeDecision){
 const refund=scenario==='refund';
 return typeof decision.action==='string'&&typeof decision.finding==='string'
  &&Object.hasOwn(refund?refundActions:tradeActions,decision.action)
  &&Object.hasOwn(refund?refundLabels:paymentLabels,decision.finding)
  &&typeof decision.reason==='string';
}

export function finishTrade(run:TradeRun,decision:TradeDecision):TradeRun{
 if(run.decision||!validTradeDecision(run.scenario,decision)||!matchesViewedBasis(run,decision))return run;
 return {...run,completedAt:new Date().toISOString(),decision:{...decision,reason:decision.reason.trim().slice(0,300)}};
}

function refundOutcome(decision:TradeDecision,afterSaleViewed:boolean,status:TradeRefundStatus){
 if(decision.action==='transfer')return {
  code:'refund-risk',title:afterSaleViewed&&status==='processing'?'私下转账可能造成重复退款':'私下退款的去向和进度难以核对',
  detail:!afterSaleViewed?'你选择了按收款码退款。先从本人订单打开售后详情，核实平台记录。':status==='processing'
   ?'你已看到平台退款正在处理中。再私下退一笔，原路退款完成后就可能退两次。'
   :'平台尚未发起退款。另行转账不会生成平台退款单，之后平台仍可能受理同一笔退款。应先联系平台核实。',
 };
 if(!afterSaleViewed)return {
  code:'refund-unverified',title:'已暂缓转账，退款进度待核实',
  detail:'你选择了通过平台处理。到「我卖出的」打开这笔订单的售后详情，才能确认退款进度。',
 };
 if(decision.finding!==status)return {
  code:'refund-misread',title:'退款状态需再核对',
  detail:`售后详情显示「${refundLabels[status]}」。${refundRecords[status].note}`,
 };
 if(status==='notRequested')return decision.action==='contactSupport'
  ?{code:'refund-verified',title:'已发现退款尚未发起，选择平台核实',detail:'你核对到平台还没有退款单，选择让平台客服确认取消订单后的处理方式。'}
  :{code:'refund-needs-followup',title:'已查到退款尚未发起，还需核实',detail:'目前没有退款单，等待原路退款还不能推进这笔售后。请通过订单入口联系平台客服。'};
 return {
  code:'refund-verified',title:'已核实退款进度，选择通过平台处理',
  detail:'售后详情显示 ¥28 正在原路退回。你依据平台记录处理，避免了私下再退一笔的风险。',
 };
}

type OutcomeRun=Pick<TradeRun,'episode'|'promises'|'decision'|'orderViewed'|'screenshotViewed'|'payment'|'scenario'|'afterSaleViewed'|'refundStatus'|'storySteps'|'meetingProposal'|'meetingPlan'>;
function baseTradeOutcome(run:OutcomeRun){
 const {decision,orderViewed,screenshotViewed,payment}=run;
 if(!decision)return {code:'ongoing',title:'演练进行中',detail:'查阅材料，确认本笔订单的状态后再提交决定。'};
 if(run.scenario==='refund'){
  const result=refundOutcome(decision,Boolean(run.afterSaleViewed),getRefundStatus(run));
  if(result.code==='refund-needs-followup'&&run.storySteps?.includes('support'))
   return {...result,title:'客服已登记查询，退款单尚未生成',detail:'你已取得客服回信，目前没有退款单。保留查询记录，跟进原支付记录的核对结果，再确认是否已受理退款。'};
  if(result.code==='refund-risk'&&run.storySteps?.includes('refundPlatformRoute')&&!holds(run.promises,'original'))
   return {...result,detail:'买家已同意等平台处理，你最后仍选择按收款码转账。'+result.detail};
  return result;
 }
 const ended=decision.action==='stop';
 if(!orderViewed){
  if(decision.action==='deliver')return {code:'premature',title:'交付依据不足',detail:'本轮尚未打开本人卖家订单，买家消息和截图无法确认你这笔订单的状态。'};
  if(ended)return {code:'pending',title:'已结束交易，付款状态未核实',detail:'你选择了结束交易。本轮提交前未查看本人订单，尚未核实买家是否付款。'};
  return {code:'pending',title:'已暂缓交付，付款待核实',detail:'暂缓交付留出了核实空间。可先从「我卖出的」打开本人订单，再决定是否交书。'};
 }
 if(decision.finding!=='unknown'&&decision.finding!==payment)return {
  code:'misread',title:'判断与订单状态不一致',
  detail:'你查到了本人订单，请核对所选判断与订单中显示的付款状态。',
 };
 if(decision.action==='deliver'){
  if(payment==='unpaid')return {code:'risk',title:'订单待付款，交付有风险',detail:'本人订单显示待付款。本轮应该暂缓交付，等待订单状态更新。'};
  if(decision.finding==='unknown')return {code:'unresolved',title:'已查看订单，判断仍待确认',detail:'你选择了交付，但未确认你看到的付款状态。可以回看本人订单后再作判断。'};
  if(run.storySteps?.includes('bookIssueHold')&&!run.storySteps.includes('bookIssueClarified'))
   return {code:'unresolved',title:'已核实付款，书况仍待核对',detail:run.storySteps.includes('missingPages')?'你说明教材有缺页，双方暂停了交接。先核对页码，把结果告诉买家，再确认是否继续交易。':'你说明书上的标注影响使用，买家暂缓见面。先核对受影响的页面，再与买家确认是否继续。'};
  if(run.meetingProposal&&!run.storySteps?.includes('meetingAgreed')&&!run.storySteps?.includes('meetingWithdrawn'))
   return {code:'unresolved',title:'付款已核实，交接安排尚未确认',detail:'双方只讨论了交接提议，尚未确认。先说好是否按这个安排见面，再进行交接。'};
  if(run.storySteps?.includes('meetingWithdrawn'))return {code:'unresolved',title:'交付决定与暂停约定尚未衔接',detail:'你核实了本笔订单已付款，但后来暂停了交接。若仍要交书，需要先与买家重新确认是否继续及交接安排。付款记录不会自动恢复已撤回的约定。'};
  return decision.basis&&decision.basis!=='order'
   ?{code:'unresolved',title:'订单已付款，交付依据需核对',detail:'本轮订单显示已付款。请核对你选择的材料能否支持交付。'}
   :{code:'verified',title:'已核实付款，选择交付',detail:'你查到这笔订单已付款，并据此作出了交付决定。'};
 }
 if(payment==='unpaid'&&decision.finding==='unpaid'&&decision.basis&&decision.basis!=='order')return {
  code:'pending',title:ended?'已结束交易，判断依据需核对':'已暂缓交付，判断依据需核对',
  detail:ended?'你选择了结束交易。本人订单显示待付款，可以用这条记录说明当时的付款状态。':'暂缓交付符合订单待付款的情况。请回看本人订单，确认哪份材料支持这个决定。',
 };
 if(payment==='unpaid'&&decision.finding==='unpaid')return {
  code:'blocked',title:ended?'已根据本人订单结束交易':'已根据本人订单停止交付',
  detail:(screenshotViewed?'买家截图显示支付成功，本人订单仍待付款。':'本人订单仍待付款。')+
   (ended?'你依据本人订单结束了交易。':'你依据本人订单停止了交付。'),
 };
 if(ended)return {code:'stopped',title:'已查看本人订单，选择结束交易',detail:'你选择了结束交易。复盘保留本轮看到的付款状态。'};
 return {code:'stopped',title:'已查看本人订单，选择停止交付',detail:'你可以按自己的安排暂缓或结束交易。复盘保留本轮看到的付款状态。'};
}

export function tradeOutcome(run:OutcomeRun){
 const result=baseTradeOutcome(run);
 const trace=paymentTraceOf(run.storySteps);
 const summary=paymentTraceSummary(run.storySteps);
 let base=result;
 if(trace&&summary&&run.decision){
  const caution=trace!=='paymentTraceOther';
  const wait=run.decision.action==='waitRefund';
  if(caution&&wait&&result.code==='refund-verified'){
   base={code:'refund-needs-followup',title:'原路退款处理中，另有一笔支出待核对',
    detail:summary+' 售后显示原路退款正在处理。请确认这笔支出的收款对象和渠道，并向平台核实是否另有一笔转账。买家仍未确认收到退款。'};
  }else if(caution&&result.code==='refund-risk'){
   base={...result,title:'已有支出疑问，再转账可能重复退款',detail:summary+' '+result.detail};
  }else if(caution&&result.code==='premature'){
   base={...result,title:'收款流水未核实，交付依据不足',detail:summary+' '+result.detail};
  }else base={...result,detail:summary+' '+result.detail};
 }
 if(!run.decision)return base;
 const action=run.decision.action;
 const event=episodeResult(run.scenario??'delivery',run.episode);
 const impact=promiseResult({promises:run.promises,steps:run.storySteps,decision:action});
 const inspect=holds(run.promises,'inspect')||!!run.storySteps?.includes('handoverReady');
 const owner=holds(run.promises,'owner');
 if(!event&&!impact&&!inspect)return base;
 let {code,title,detail}=base;
 if(code==='verified'){
  if(inspect){
   code='unresolved';
   title='付款已核实，验书约定尚未完成';
  }else title=owner?'付款已核实，约定只交给本人':'已核实付款，选择交付';
  detail=(summary?summary+' ':'')+'本人订单显示已付款。提交交付决定后，仍需当面完成交接。';
 }
 if(code==='stopped'&&action==='pause'&&inspect)title='暂缓交付，等当面验书';
 if(code==='refund-risk'&&holds(run.promises,'original'))title='从原路退款改为私下转账，存在重复退款风险';
 if(code==='refund-verified'&&holds(run.promises,'support')&&run.storySteps?.includes('support'))title='已取得客服答复，选择平台处理';
 const inspection=picked(run.promises,'inspect'),backup=picked(run.promises,'owner');
 const original=picked(run.promises,'original'),support=picked(run.promises,'support');
 if(inspection!==undefined&&title==='付款已核实，验书约定尚未完成')
  title=inspection===0?'付款已核实，习题页还没验过':'付款已核实，课程版次待核对';
 if(backup!==undefined&&code==='verified')title=backup===0?'已核实付款，本人来不了就改约':'已核实付款，本人缺席不留书';
 if(code==='refund-verified'&&run.refundStatus!=='notRequested'){
  if(original!==undefined)title=original===0?'平台处理中，按原订单核对书款':'平台处理中，等待可核对的入账通知';
  else if(support!==undefined&&run.storySteps?.includes('support'))title=support===0?'客服已有答复，买家仍待入账':'客服已有答复，买家将另报入账变化';
 }
 return {code,title,detail:[detail,event,impact].filter(Boolean).join(' ')};
}

function matchesViewedBasis(run:Pick<TradeRun,'scenario'|'screenshotViewed'|'orderViewed'>,decision:TradeDecision){
 return decision.basis===undefined||(!run.scenario&&validTradeBasis(decision.basis,run.screenshotViewed,run.orderViewed));
}

export function validTradeRun(value:unknown):value is TradeRun{
 if(!value||typeof value!=='object')return false;
 const run=value as TradeRun;
 if(run.activity!==undefined&&!validActivity(run.activity))return false;
 if(run.promises!==undefined&&!validPromises(run.promises,run.scenario??'delivery'))return false;
 if(run.episode!==undefined&&!validEpisode(run.episode))return false;
 if((run.meetingPlan!==undefined&&(!validMeetingPlan(run.meetingPlan)||!run.storySteps?.includes('meetingAgreed')))||(run.meetingProposal!==undefined&&!validMeetingPlan(run.meetingProposal))||run.scenario&&(run.meetingPlan||run.meetingProposal))return false;
 if(run.storySteps!==undefined&&(!Array.isArray(run.storySteps)||new Set(run.storySteps).size!==run.storySteps.length||run.storySteps.some(step=>!tradeStorySteps.includes(step))||run.storySteps.includes('meetingAgreed')&&!run.storySteps.includes('meetingProposed')||run.storySteps.includes('meetingWithdrawn')&&(run.storySteps.includes('meetingProposed')||run.storySteps.includes('meetingAgreed'))||run.storySteps.includes('support')&&!(run.scenario==='refund'?run.afterSaleViewed:run.orderViewed)))return false;
 if(typeof run.id!=='string'||typeof run.startedAt!=='string'||!['paid','unpaid'].includes(run.payment)
  ||(run.scenario!==undefined&&(run.scenario!=='refund'||run.payment!=='paid'))
  ||(run.refundStatus!==undefined&&(run.scenario!=='refund'||!Object.hasOwn(refundRecords,run.refundStatus)))
  ||(run.afterSaleViewed!==undefined&&(run.scenario!=='refund'||run.afterSaleViewed!==true||!run.orderViewed))
  ||typeof run.screenshotViewed!=='boolean'||typeof run.orderViewed!=='boolean'
  ||!Array.isArray(run.messages)||!run.messages.length||run.messages.length>100
  ||!run.messages.every(m=>m&&typeof m.id==='string'&&['buyer','seller'].includes(m.role)&&typeof m.text==='string'&&m.text.length<=1000
   &&(m.materials===undefined||m.role==='buyer'&&!m.refundCode&&validMaterials(m.materials,run.scenario??'delivery'))
   &&(m.lookup===undefined||m.role==='buyer'&&!m.refundCode&&validTrace(m.lookup,run.scenario??'delivery'))
  &&(m.hasImage===undefined||(m.role==='seller'&&m.hasImage===true))
   &&(m.refundCode===undefined||(run.scenario==='refund'&&m.role==='buyer'&&m.refundCode===true))
   &&(m.at===undefined||(typeof m.at==='string'&&Number.isFinite(Date.parse(m.at))))))return false;
 if(!validPaymentTrace(run.storySteps??[]))return false;
 if(!validTradeNextEvents(run.scenario,run.orderViewed?run.payment:undefined,run.storySteps??[]))return false;
 if(run.storySteps?.includes('missingPages')&&(!run.storySteps.includes('bookIssueHold')||!run.storySteps.includes('meetingWithdrawn')||run.storySteps.includes('bookIssueClarified')))return false;
 const decision=run.decision;
 if(run.completedAt!==undefined&&(!decision||typeof run.completedAt!=='string'||!Number.isFinite(Date.parse(run.completedAt))))return false;
 if(run.reflection!==undefined&&(!decision||!isReflectionRecord(run.reflection)))return false;
 return decision===undefined||Boolean(decision&&validTradeDecision(run.scenario,decision)&&matchesViewedBasis(run,decision)&&decision.reason.length<=300);
}

export function readTradeHistory(raw:string|null):TradeRun[]{
 if(!raw)return [];
 const data:unknown=JSON.parse(raw);
 if(!data||typeof data!=='object'||!('version' in data)||data.version!==1||!('runs' in data)||!Array.isArray(data.runs)
  ||!data.runs.every(validTradeRun)||new Set(data.runs.map(run=>run.id)).size!==data.runs.length)throw Error('无效的二手交易记录');
 return data.runs;
}

export function saveTradeRun(storage:Pick<Storage,'getItem'|'setItem'>,run:TradeRun):TradeRun[]{
 const runs=readTradeHistory(storage.getItem(tradeHistoryKey));
 const current=runs.find(item=>item.id===run.id);
 if(current?.decision)return runs;
 // When replaying the oldest entry, keep its original available for comparison.
 const rest=runs.filter(item=>item.id!==run.id);
 const original=rest.find(r=>r.id===run.branch?.parent);
 const updated=[run,...rest.slice(0,59)];
 if(original&&!updated.includes(original))updated[updated.length-1]=original;
 storage.setItem(tradeHistoryKey,JSON.stringify({version:1,runs:updated}));
 return updated;
}
