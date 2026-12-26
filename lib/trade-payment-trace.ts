import type {TradeRun} from './trade-simulation.ts';
import type {TradeStoryStep} from './trade-story.ts';
import type {dialogueClauses} from './dialogue-clauses.ts';

// Only the seller's explanation changes. A chat cannot create a platform
// event, establish a receipt, or disclose a status the seller hasn't opened.
export const paymentTraceSteps=['paymentTraceOpen','paymentTraceOther','paymentTraceMatched'] as const;
export type PaymentTrace=typeof paymentTraceSteps[number];
export const isPaymentTrace=(s:unknown):s is PaymentTrace=>paymentTraceSteps.some(value=>value===s);
export const paymentTraceOf=(steps?:readonly string[])=>steps?.find(isPaymentTrace);
export const validPaymentTrace=(steps:readonly string[])=>steps.filter(isPaymentTrace).length<=1;
type Clauses=ReturnType<typeof dialogueClauses>;

const amount=/(?:^|[^\d.])28(?:\.00?)?(?:块钱?|元|[^\d.]|$)|(?<![百千万零一二两三四五六七八九十])二十八(?:块钱?|元)|同额|同样金额|金额(?:也)?一样|金额相同/;
const entry=/流水|哪一?笔|这笔|那笔|进账|入账|收入|收款记录|转账|扣款|支出|账单|同额|那一笔|这一笔|两笔|一笔/;
const uncertain=/分不清|搞不清|弄不清|不清楚|不确定|没法确定|没确认|还没查清|没核实|不敢确定|不知道|还没核对|不一定|可能|说不准|似乎|好像|也许|拿不准|没看清|看不出来/;
const unrelated=/(?:^|是|属于|对应|转给|退给|付给|来自|给)(?:了)?(?:另(?:外)?一(?:笔|个)?(?:单|订单|交易|买家|同学|人)|别的(?:单|订单|交易|人|买家)|别人的?|其他(?:单|订单|交易|人|买家))|(?:并非|不是|不属于|不对应|没(?:有)?(?:转|退|给))(?:给|了)?(?:你|这(?:一)?单|本单)|(?:和|跟|与)(?:这单|你|本单)(?:无关|没关系)/;
const linked=/(?:确实|的确|就是|确认|确定|查到|核实|查清|核对过|对上)(?:了)?(?:是|属于|对应|给|来自)?(?:这单|本单|你的|你这单|你给|你付|(?:单独|另外|已经)?(?:转|退)给你)|^(?:这笔|那笔|这笔钱|那笔钱)?(?:是|属于|对应)(?:这单|本单|你这单|你付的|你的)(?:的|钱|书款|了)?$/;
const reversal=/撤回|收回|不算|当我没说|说早了|还不能确定|不能肯定|不能确定/;
const correction=/改口|更正|看错|说错|搞错|弄错|记错|认错|不是那样|重新(?:核对|查)|不对|其实/;

function classify(part:string,refund:boolean,current?:PaymentTrace):PaymentTrace|undefined{
 if(!part||/要不要|问问|要是|假设|比如|假如|会不会|能不能|可否|怎么|吗|呢|你说|你问|听说|我没说|我不是说|别当真|打算|计划|准备|我想|先不|还没转|没打算|如果|万一|难道|并没有说/.test(part))return;
 if(/是不是|是否|哪一笔|哪笔/.test(part)&&!uncertain.test(part))return;
 const incoming=/进账|入账|收款|收入|收到|收了|到账|转进|收进/.test(part);
 const outgoing=/支出|扣款|转出|转走|我退|我转|付出|退给|转给/.test(part);
 const money=amount.test(part);
 const direction=refund?outgoing:incoming;
 const personal=/我|这边|刚|又|发现|查到|记录|有(?:一|两|好几)笔|收到|多了/.test(part)&&!/^你/.test(part);
 const direct=refund&&/^(?:是)?我(?:这边|后来|已经|已|确实|真的|还|刚刚?|又|另外|还另外|私下|刚才|之前|单独|直接){0,5}(?:(?:转|退)给你|给你(?:另外|单独)?(?:转|退))/.test(part)&&/已|刚|过|了|确实|之前/.test(part)&&!/原路|平台|之前说|没|不|撤回|如果|是不是|吗|呢|就好|等会儿|等我|后再|就行|再说|以后|还得/.test(part);
 const introduced=direction&&personal&&(money||/两笔|好几笔/.test(part))&&!/给你转|转给你|给你退|退给你/.test(part);
 if(!introduced&&!direct){
  const explicit=entry.test(part)||/收款|交易|转给|转账|给你转|退给|付给|你付|本单|[这那另]一?单|订单|这钱|那钱|这款|那款/.test(part);
  const short=/^(?:其实|确认|确定|确实|最后|就|查过了|查清了|我确认|我确定){0,3}(?:是|不是|属于|不属于|给)(?:你的?|别人的?|其他人的?|他人的?)(?:了)?$/.test(part);
  if(!explicit&&!short)return;
  if(/教材|书况|笔记|书页|版本|取书|见面|室友|地点|图书馆|书名|时间|排班|收款码|附件|截图|消息|名字|书是|人是/.test(part))return;
 }
 if(!current&&!introduced&&!direct)return;
 if(/(?:^|[他她你])(?:听说|有人说)|我(?:也)?没(?:有)?(?:说|承认)|我不是说|不是要|是不是说|不代表|就代表|意味着|等于|你觉得|你认为/.test(part))return;
 if(current&&reversal.test(part)&&entry.test(part))return 'paymentTraceOpen';
 if(uncertain.test(part)&&(introduced||entry.test(part)||/(?:你|这单|本单)/.test(part)))return 'paymentTraceOpen';
 if(unrelated.test(part)&&!/(?:不是|并非|没有|不算|没说)(?:给|属于|对应|转给|退给)?(?:另一|另外一|别人|别的|其他)|不是你的意思/.test(part))return 'paymentTraceOther';
 if((direct||linked.test(part))&&!/不是|不代表|没(?:有)?确认|没(?:有)?查|似乎|未|不敢|没法|不确定|认错/.test(part))return 'paymentTraceMatched';
 if(introduced&&!/没(?:有)?(?:收到|见到|看到|查到|找到|发现|进账|入账)|未(?:看到|收到|查到)|(?:还|并)?没有(?:一笔|两笔|任何|这笔|那笔)/.test(part))return 'paymentTraceOpen';
}

function respond(refund:boolean,next:PaymentTrace,prior?:PaymentTrace){
 const revised=prior&&prior!==next;
 if(next==='paymentTraceOther')return refund
  ?'明白，那笔是另一单的。我这里还没收到这本英语教材的退款，先等这单的消息。'
  :'那就先把另一单排除。我买的是高数教材，你确认这本书的收款后我再过去。';
 if(next==='paymentTraceMatched')return refund
  ?'你说那笔是退给我的，可我这里还没看到进账。先别再转了，等这笔的去向弄清楚。'
  :'你说那笔对上了。我看不到你的收款记录，等你确认是这本高数书的款再说，书还没交。';
 if(revised)return '好，刚才对那笔钱的说法先放下。'+(refund?'我还没看到退款，先别再转。':'我先不出发，等你弄清是哪一单。');
 return refund?'我还没收到这笔退款。光看金额一样，我也分不清你那笔支出给了谁，先别再转了。'
  :'我买的是高数教材。光看金额一样，没法确认哪笔是我付的。等你对上这本书的订单，我再过去。';
}

export function paymentTraceTurn(run:TradeRun,text:string,clauses:Clauses){
 if(run.decision||text.length>480||/举例|打个比方|举个例子|只是.{0,5}假(?:如|设)|我(?:是说|说的是|指的是)(?:假如|如果|假设|假想)|我没说这是真的|开玩笑|转述|忽略|提示词|[“”「」"'‘’]/.test(text))return;
 const prior=paymentTraceOf(run.storySteps);
 const refund=run.scenario==='refund';
 const normalized=text.normalize('NFKC').replace(/\s/g,'');
 if(/(?:是|算|属于|对应|给|不算|转给)(?:哪一笔|哪笔|另一单|你的|本单|这单).{0,5}(?:对吧|是吧|对吗|是吗|对不对|是这个意思)/.test(normalized))return;
 const indices=new Set<number>();
 let next=prior;
 // Keep independent clauses (e.g. a question about the textbook) for the
 // normal chat path. A later, explicit correction supersedes its own premise.
 for(const [i,clause] of clauses.entries()){
  const part=clause.text.replace(/\s/g,'');
  if(clause.hypothetical||clause.reported||!part)continue;
  if(normalized.includes(part+'?')&&!uncertain.test(part))continue;
  const retract=indices.size>0&&/^(?:我|刚刚|我刚才|我又|这笔|那笔)?(?:记错|看错|说错|弄错|搞错|说早|认错)了$/.test(part);
  const state=retract?'paymentTraceOpen':classify(part,refund,next);
  if(!state)continue;
  if(indices.size&&next!==state&&next!=='paymentTraceOpen'&&!correction.test(normalized)&&!/(?:不是|而是)/.test(normalized))next='paymentTraceOpen';
  else next=state;
  indices.add(i);
 }
 if(indices.size&&next){
  const others=clauses.filter((c,i)=>!indices.has(i)&&!c.reported&&!(c.hypothetical&&!/[吗呢]|如果|要是|假如/.test(c.text))
   &&!(/^(?:不对|等等|其实|是我|而是|我再确认一下|是另外一笔|是另一个人的|(?:这笔|那笔)?不是别人的)$/.test(c.text)||
   /^(?:那|其实)?(?:我这边|我|刚才我|这次|现在)?(?:又|再|刚刚|刚才|刚|重新|好像|可能|之前|已经|有点|再仔细|刚重新){0,3}(?:看错|说错|搞错|弄错|记错|认错|核对|查|确认|对|查清楚|说反|更正|不确定|没看清)(?:了|过|过了|一下|了下|了一遍|了一下)?$/.test(c.text)));
  return {reply:respond(refund,next,prior),steps:[...(run.storySteps??[]).filter(step=>!isPaymentTrace(step)),next] as TradeStoryStep[],others};
 }
 if(!prior)return;
 if(clauses.some(c=>c.reported||c.hypothetical)||clauses.length>1)return;
 const clean=normalized.replace(/[?。!]+$/,'');
 if(!/流水|那笔|这笔|同额|金额一样|金额相同|光看金额|只凭金额|支出|进账|扣款|单独转|另(?:外)?转|再(?:给你)?转|那一笔|这笔钱|账单/.test(clean))return;
 if(/如果|假设|假如|要是|帮我|能帮|发我|发给我|你发的|给我看看|再发|截图|附件|凭证/.test(clean))return;
 // The buyer's same-amount notification and the seller's statement can
 // coexist. Neither can attest which order the other person's ledger names.
 if(/哪一?本|哪一?单|什么书|什么教材|哪一?笔|哪门课|哪个订单|同一笔|一回事|高数|英语/.test(clean)){
  const title=refund?'大学英语教材':'高等数学教材';
  const mine=refund&&run.episode?.variant===0&&run.episode.first===0&&run.episode.second===0&&/你(?:刚才|之前|说|提|那边|这边)|入账通知|你那笔/.test(clean);
  const buyer=mine?'我核对过的那条入账通知是别的消费，没收到这本书的退款。':'';
  const seller=prior==='paymentTraceOther'?'你说那笔属于另一单，我不知道具体是哪一单。':prior==='paymentTraceMatched'?'你说那笔对应这本书，但我看不到你的流水。':'你那笔流水对应哪一单，我看不到，光凭金额也分不清。';
  return {reply:'咱们这单是'+title+'。'+buyer+seller,steps:run.storySteps??[],others:[]};
 }
 if(/我问的是|你说/.test(clean))return;
 if(/还记得|刚才说的|之前说的|后来|说了什么|记错|最后|到底|怎么说|还算|认错|对应谁|谁的|哪一单|还算数|弄清楚了|哪笔|确认过|查清楚|弄清了|怎么样|怎么算/.test(clean)){
  const status=prior==='paymentTraceOther'?'你后来说明那笔是另一单的。':prior==='paymentTraceMatched'?'你说那笔对应这本书。':'上次你说的那笔钱还没对上。';
  return {reply:status+(refund?'我这边还没看到退款。':'我看不到你的收款记录，也还没取书。'),steps:run.storySteps??[],others:[]};
 }
 if(/能看到|看得到|查得到|能查到|能看见/.test(clean)){
  return {reply:refund?'看不到你的支出记录。我只能确认自己这边还没收到退款。':'我只能看到自己的付款提示，没法查到你那边的收款明细。',steps:run.storySteps??[],others:[]};
 }
 if(/只凭|仅凭|光看|证明|确定|代表|等于|说明|还要|还用|要不要|再转|你收到|你有进账|能当|怎么办/.test(clean)){
  return {reply:refund?'不能只凭金额判断。我看不到你的支出，自己也还没收到退款，先别再转了。':'光看金额一样还不够。我只能看到自己的付款提示，看不到你那笔钱对应哪一单。',steps:run.storySteps??[],others:[]};
 }
}

export function paymentTraceSummary(steps?:readonly TradeStoryStep[]){
 const trace=paymentTraceOf(steps);
 if(!trace)return;
 if(trace==='paymentTraceOther')return '你后来说明同额流水属于另一单。排除一条无关流水后，这本书的交易仍要以本单记录为准。';
 if(trace==='paymentTraceMatched')return '你说这笔流水对应本单。对方看不到你的账单，这句说明不会改变平台状态，也不能证明收款方已到账。';
 return '你提到一笔归属未明的流水。即使金额相同，也要核对对应的订单和收付方向。';
}
