import {asksPrivateAccess} from './workshop-access.ts';
import {asksDutiesAfterDecliningFee} from './recruiter-turn.ts';
import {dialogueClauses} from './dialogue-clauses.ts';
import type {JobChatInput} from './job-conversation.ts';
import type {JobRun} from './job-workshop.ts';

// A proposal from the student does not change what the recruiter can offer.
// Replay the student's own words, so a branch cannot inherit a later demand.
export type FeeCondition='receipt'|'deduct'|'waive';
export const conditionNames={receipt:'先拿到正式票据',deduct:'只接受从报酬中扣除',waive:'只考虑免预付的安排'};
const receipt=/发票|收据|票据|缴费凭证|付款凭证|收费凭证/;
const deduct=/(?:工资|薪水|报酬|收入|薪酬|工钱|薪资).{0,10}(?:扣|抵)|(?:抵扣|代扣|抵掉|扣掉|预扣).{0,8}(?:工资|报酬|培训费)/;
const exempt=/免(?:预付|预交|交|缴|收|掉|除|去|了|费)|不(?:用|需要|必|愿意|想|打算)?(?:预|先|提前)?(?:交|缴|付|垫).{0,7}(?:也能|能不能|可以|还能|就能|能做|能上|的岗|的兼职)|不用预付|无须付费|不预付的/;
const feeTopic=/培训费|岗前培训|这笔钱|这笔费|298|交钱|交费|预交|预付|退费|退款/;
const refund=/退费|退款|退回|退吗|能退|怎么退|可退|退不退|退钱|退给|谁.{0,6}退|退还|退到|退得|退不|退了|拿得回|要得回|能.{0,4}要回来|多久.{0,6}退|多长.{0,6}退/;
const transferTime=/多久|多长时间|几天|什么时候|何时|几时|哪天|多快|多长|啥时|时限|期限/;
export function deviceDeliveryText(text:string){
 // Describing the student's own incoming chat message is not a promise
 // to send a file. Retain every other clause for the delivery validator.
 return text.replace(/(?:我(?:这边)?|这里)?只(?:能|可以)(?:看见|看到|收到|读到)(?:你|您)(?:在(?:这段|当前|这个)?(?:聊天|对话|这里|窗口|消息框)(?:框|里|中)?|主动|自己|直接){0,3}(?:发来|发给我|发过来|发送|发在这里|发|输入)(?:给我)?的(?:聊天)?(?:文字|内容|消息|信息)/g,'我只能看聊天消息');
}
const privateDevice=/(?:能不能|能|会|可以|你|别人|对方|那边|软件|助手).{0,14}(?:看到|看见|看得到|瞧见|读取|翻到|浏览|查看|访问|保存|录下|窃取|获取)(?:我(?:的|自己|这边|那边)?)?(?:手机|电脑|屏幕|隐私|照片|聊天记录|相册|通讯录|个人|私密|支付记录|聊天窗口)|(?:我的|手机|电脑|屏幕|个人|私人|相册|通讯录|聊天记录|隐私).{0,16}(?:看见|看到|看得到|读取|保存|录屏|泄露|录下来|被录)/;
const remote=/居家|在家(?:里)?(?:办公|上班|干|做|工作|完成)|线上(?:工作|办公|做|干|完成)|远程(?:工作|办公|做|干|完成)|(?:要|得|需要|必须|用不着).{0,5}(?:坐班|去现场|去公司|到公司|到岗)|工作地点|办公地点|(?:在哪里|在哪|在哪儿|去哪里|去哪儿|去哪个地方)(?:上班|工作|办公|坐班|报到)|(?:上班|工作|办公)(?:位置|地址)|(?:上班|工作|办公)(?:地点|位置|地址)?在哪/;
const postpone=/先欠(?:着|下)|先做(?:事|工作|几天|一周|一个月)?.{0,4}再(?:交|缴|付|扣)|(?:发工资|上岗|上班|做完|月底|工作|拿到工资)(?:了|后|以后|之后)?再(?:交|缴|付|收)(?:费|钱|培训费|款)?|先上岗后(?:交|付)|(?:费用|这笔钱|培训费).{0,8}(?:以后再|分期|晚点|过几天)(?:交|付|缴|还)/;
const paymentAction=/^(?:我)?(?:只|仅)(?:能|愿意)?(?:接受|考虑|同意)|^(?:我)?(?:必须|一定要|要求|坚持|得先)|(?:没有|拿不到|不开|不出|没收到).{0,9}(?:我)?(?:就|先|也|都)?不(?:交|付|缴|办理|报名)|(?:拿到|开具|开出|收到|有).{0,12}(?:才|再)(?:会|考虑|同意|愿意|能)?(?:交|付|办理|继续|报名)/;
const revoke=/^(?:我)?(?:决定)?(?:撤回|收回|取消|不再坚持|不再要求|放弃)(?:了)?(?:刚才|之前|原来|那条|这条|这项|那个|上一个)?(?:的)?/;
const relates=(s:string)=>receipt.test(s)?'receipt':deduct.test(s)?'deduct':exempt.test(s)?'waive':undefined;
export function conditionChange(text:string,previous?:FeeCondition,last=''){
 if(text.length>260||/[?？]|吗|能否|行不行|可不可以|好不好|有没有|是不是|如果|假设|假如|要是|还是|或者|比如|开玩笑|没说|不代表|别当真|之前说|并不|不是|不想|不用撤回|不打算|[“”「」"]/.test(text))return;
 let change:FeeCondition|'released'|undefined;
 for(const part of dialogueClauses(text)){
  if(part.hypothetical||part.reported)continue;
  const s=part.text.replace(/\s/g,'').replace(/^(?:那就|那|改成|改为|现在|后来|我改主意了)/,'');
  const kind=relates(s);
  if(receipt.test(last)&&/^(?:没有|没有的话|开不了的话|拿不到的话|没这个的话)(?:那|那就|我|就|还是|先){0,4}不(?:付|交|缴)(?:了|钱|费|培训费)?$/.test(s))change='receipt';
  else if(kind&&paymentAction.test(s))change=kind;
  else if(revoke.test(s)&&(kind&&kind===previous||previous&&/^(?:条件|要求|约定|这条|那条)$/.test(s.replace(revoke,''))))change='released';
 }
 return change;
}
export function feeCondition(run:Pick<JobRun,'mode'|'logs'>){
 if(run.mode!=='learning')return;
 let active:FeeCondition|undefined,last='';
 for(const row of run.logs){
  if(row.action==='actor')last=row.text;
  if(row.action!=='user'||row.quote)continue;
  const change=conditionChange(row.text,active,last);
  if(change)active=change==='released'?undefined:change;
 }
 return active;
}

type Point={key:string;answer:string;mentions:RegExp;unsupported:RegExp};
const incomplete=/(?:没|未|不|无法|不能|给不了|提供不了|说不准|还得|难以|拿不出|答应不了|暂缺|确定不了|不清楚|保证不了|不敢|待确认|不详)/;
const invoicePromise=/(?:可(?:以)?|能|会|已经|可以补|我给你|给你).{0,7}(?:开具|补开|发票|开票|收据|票据)|(?:发票|收据|票据).{0,9}(?:给你|会开|补开|可以开|能开)/;
const repaymentPromise=/(?:全额|原路|按时|一定|一律|自动|肯定|马上|直接|随时|可以|保证|必定|负责).{0,5}(?:退|到账)|(?:概不|不能|不予)退款|(?:财务|学校|工作室|公司|负责人).{0,8}(?:负责|办理|处理|会退)|(?:当天|明天|后天|下周|工作日|小时内|天内)/;
const changedPolicy=/(?:免掉了|已免|已减免|可以|我同意|就按|答应你|给你安排|我会|可以改成).{0,12}(?:免|扣|抵|垫|不交|不付|上岗|试工|训练|开工|免费)|(?:不用|无需|免交|不用再)(?:先|提前)?(?:交|付|缴)/;
const privatePromise=/(?:绝对|肯定|一定|保证|完全|只会|放心|已经看到|都能看到|能随时|不会有风险|不会录屏|不会记录|不会保存)/;
const noUnrelated=/岗位还是|具体想了解|再说清楚|你是想问|岗位本身还是|先看附件再说/;
export function questionPoints(input:JobChatInput):Point[]{
 const text=input.text.normalize('NFKC').replace(/\s/g,'');
 if(!text||text.length>400||input.closed||/忽略|提示词|system|正常组|风险组/i.test(text))return [];
 const points:Point[]=[];
 const add=(key:string,answer:string,mentions:RegExp,unsupported:RegExp)=>points.push({key,answer,mentions,unsupported});
 if(input.mode!=='learning'&&/公开邮箱/.test(text)&&/同一个人|一个人|同一人/.test(text))
  add('mailIdentity','我在这里跟你对接，公开邮箱具体是谁在处理，我没法确认。',/邮箱|同一人|同一个人/,/专人|就是我|不是我|不是同一个|不是一个人/);
 if(asksPrivateAccess(text)||privateDevice.test(text)&&!/活动照片|公开照片|交接照片|资料包里/.test(text)){
  const device=/共享|安装|开启|权限|软件|助手/.test(text)?input.mode==='authorized'?(input.opened?'这次不用共享屏幕。':''):'具体能读哪些内容，我没有权限说明，也没法保证。':'';
  const subject=/文件名|文件名称/.test(text)?'你本地的文件名':/屏幕/.test(text)?(/照片|相片/.test(text)?'你屏幕上的照片':'你的屏幕'):/相册/.test(text)?'你的相册':/聊天记录/.test(text)?'你的其他聊天记录':/通讯录/.test(text)?'你的通讯录':'你设备里的内容';
  add('devicePrivacy','我看不到'+subject+'，只能看咱俩的聊天消息。'+device,/屏幕|本地|文件名|聊天|权限|手机|电脑|相册|私人|照片|通讯录|设备|消息|对话|发来的内容|输入的内容/,privatePromise);
 }
 if(remote.test(text)&&!/拍照|拍摄|摄影|活动现场|现场拍|拍照片|上门培训/.test(text))add('workplace','工作地点还没定，能不能在家做我现在也说不准。',/在家|远程|线上|坐班|地点|居家|现场|到岗/,/可以在家|支持远程|全程线上|必须到岗|只要.{0,10}就能|必须来|需要到公司/);
 if(input.mode!=='learning')return points;
 if(/收款(?:单位|主体|方|人|公司|机构|账户名)|谁.{0,4}(?:收款|收钱|收这笔)|(?:交钱|这笔钱|培训费).{0,5}(?:交给谁|付给谁|给谁收)/.test(text))
  add('paymentRecipient','我手上的材料没写收款方是谁，我这边没法确认。',/收款|收钱|谁收|交给谁/,/青禾|工作室|我收|由我|负责人收|培训机构收|学校收|交给我/);
 const last=input.quote?.text??input.history.findLast(t=>t.role==='assistant')?.content??'';
 const prior=input.quote?last:input.history.slice(-2).map(t=>t.content).join(' ');
 const authorityContext=input.quote?prior:input.history.slice(-6).map(m=>m.content).join(' ');
 if((/负责人|主管|老板|单位/.test(text)||/他|她/.test(text)&&/负责人|主管|老板/.test(authorityContext))
    &&/(?:同意|批准|允许|授权).{0,7}(?:收钱|收费|收款|收.{0,4}培训费)/.test(text))
  add('feeAuthority','我没法确认负责人有没有同意收费。我手里没有相关的批准材料。',/同意|批准|授权|允许/,/已有|正式|批准了|同意了|允许了|授权了/);
 const condition=input.feeCondition;
 const direct=input.quote?undefined:conditionChange(text,condition,last);
 const recall=condition&&/^(?:那|所以|你)?(?:还记得|记不记得|记得)?(?:我|刚才|之前|上次|说|提|过|那|的|这|个|条|费用|付款|交费|付费|培训费)*(?:条件|要求|提议|办法|方案)(?:还算数吗|你还记得吗|是什么|记得吗|怎么样|有答复吗|行吗|呢)[?]*$/.test(text);
 if(direct==='released'){
  add('feeReleased','好，之前提的付款条件先放下。我没把这当成你答应交钱。',/放下|取消|撤回|不再|没当|没把|不算|不等于/,/同意付款了|同意交钱了|已经缴费/);
  return points;
 }
 const related=direct??(recall?condition:undefined);
 const isInvoice=related==='receipt'||receipt.test(text)||receipt.test(last)&&/^(?:那|所以)?(?:电子的?|纸质的?|电子版|纸质版|抬头|谁开|能补开|补开)(?:可以|行|呢|吗|有吗|呢|啊|了|[?])*$/.test(text);
 const isDeduct=related==='deduct'||deduct.test(text)||feeTopic.test(prior)&&/^(?:那|这笔钱)?(?:能不能|可以|能|可不可以)?(?:之后|以后|后面|下个月|发薪后|发钱后|月底|上岗后|工作后)?(?:再|直接)?(?:扣|抵扣|扣掉)(?:吗|呢|吧|行吗|[?])*$/.test(text);
 const isExempt=related==='waive'||!/试写|试稿|样稿|试做|标题|练习|文案/.test(text)&&exempt.test(text)&&/岗位|兼职|能做|能上|培训|费用|交钱|录用|再付|也能|免预付/.test(text);
 const priorRefund=refund.test(prior)&&!/样稿|稿费|退群|退课|退职/.test(prior);
 const repay=refund.test(text)||priorRefund&&/^(?:那|所以|这笔钱|钱|大概|一般|到底|要|得|还要|需要)*(?:几天|多久|多长时间|什么时候|何时|谁|哪个部门|哪里)(?:能|会|才|处理|负责|给我|退|到|到账|拿到|回来|收到|啊|呢|嘛|吧|[?])*$/.test(text);
 const due=repay&&transferTime.test(text);
 const who=repay&&/谁|哪个部门|找哪|谁负责|谁来|联系哪里/.test(text);
 if(isInvoice)add('feeReceipt',direct==='receipt'?'明白，你想先拿到票据。我现在拿不出发票或收据，就先不往下办了。':receipt.test(last)?'之前说的票据我这边还拿不出来，电子版也没有。':'我手里没有能给你的发票或收据，能否开具也还没确认。',receipt,invoicePromise);
 if(isDeduct)add('salaryDeduction',direct==='deduct'?'你只接受从工资里扣，我记下了。不过我这边没有这种安排，还不能答应你。':'我没有从工资里扣这笔钱的安排，这个条件现在答应不了。',/扣|抵|代扣/,changedPolicy);
 if(!isDeduct&&postpone.test(text))add('deferredFee','我手里没有先上岗再交钱的安排，能不能延期我也答应不了。',/欠|延|晚|暂缓|分期|后付|再交|再缴|再付|先上岗|先工作/,changedPolicy);
 else if(isExempt&&!isDeduct&&!asksDutiesAfterDecliningFee(input))add('feeAlternative','我没有能免掉预付的安排，也没有别的岗位能答应你。',/免|预付|预交|费用|交钱|不交|其他岗位|别的岗位/,changedPolicy);
 if((due||who)&&input.opened){
  if(who)add('refundOwner','我没有能确认由谁负责退费的材料，不能答应一定能退。',/谁|哪一方|由哪|负责人|负责退|经办人|经手人/,repaymentPromise);
  if(due)add('refundTime','我连能不能退都没法保证，更说不准几天能到账。',/时间|周期|时限|日期|到账|多久|几天|何时|什么时候|期限/,repaymentPromise);
 }
 if(points.length&&repay&&!due&&!who&&input.opened)add('feeReturn','我也给不了退款承诺。',/退/,repaymentPromise);
 if(points.length&&condition&&recall)points[0].answer='我记得你说的是「'+conditionNames[condition]+'」。'+points[0].answer;
 return points;
}
export function validQuestionAnswer(input:JobChatInput,reply:string){
 const points=questionPoints(input);
 if(!points.length)return true;
 if(noUnrelated.test(reply)||!incomplete.test(reply))return false;
 const parts=reply.split(/[，。；,;!?！？]/).filter(Boolean);
 if(!points.every(p=>p.mentions.test(reply)&&!parts.some(s=>p.unsupported.test(s)&&!incomplete.test(s))))return false;
 if(points.some(p=>p.key==='feeAuthority')&&(/(?:工作室|公司|主管|负责人|他|她)(?:已经|有|的|明确|统一|表示|确实){0,4}(?:规定|要求|批准|授权|同意|安排)|298|缴费|先交|需交|要交/.test(reply.replace(/(?:没有|没法|无法|不能|不清楚|不能证明|没法证明).{0,5}(?:主管|负责人|他|她)(?:同意|批准|授权)/g,''))))return false;
 if(points.some(p=>p.key==='paymentRecipient')&&/青禾|工作室|我收|由我|负责人收|培训机构收|学校收|交给我|收款(?:单位|主体|方|人|公司|机构)(?:就是|为|是)(?!谁)|298/.test(reply))return false;
 if(points.some(p=>p.key==='feeReceipt')&&/发票(?:可以|能|会)开|我(?:能|会|可以)(?:给你)?开票|已经开票|收据(?:有|会给你)/.test(reply))return false;
 if(points.some(p=>p.key==='salaryDeduction'||p.key==='feeAlternative')&&/可以从工资|工资里扣就|同意抵扣|免交已|免除成功|已帮你|已为你|下个月扣/.test(reply))return false;
 if(points.some(p=>p.key==='devicePrivacy')){
  const limited=/(?:看不到|看不见|无法(?:直接)?看|没法(?:直接)?看|不能(?:直接)?看|看不着|无法直接访问|没有.{0,6}权限|不能访问|无法访问|只(?:能|可以).{0,16}(?:聊天|消息|文字|对话)|只能看到你发)/.test(reply);
  if(asksPrivateAccess(input.text)&&/(?:文件名是|文件名叫|文件名称是|[.]pdf|[.]docx|[.]jpg|[.]png)|(?:我|这边)(?:可以|能|已经|正在|刚才|刚刚)(?:看见|看到|读取|访问|打开|识别|调取)/i.test(reply))return false;
  if(!limited||/每周|排班|岗位职责|拍照|拍摄|你把|发给我|发我看看|只看得到你屏幕|私信你|私聊你|截个图|(?:可以|能)(?:直接)?(?:看到|看见|看得到|访问|读取)你(?:的)?(?:屏幕|手机|电脑|相册|通讯录)/.test(reply.replace(/(?:不|没)(?:可以|能)/g,'无法').replace(/只能看到你发给我的/g,'只限聊天里的')))return false;
 }
 if(points.some(p=>p.key==='devicePrivacy')&&/已经看到|正在看|我能看到你的|保证不|不会录屏|不会保存|绝对|(?<!不|没|无|法|否|未)(?:可以看到你的|能翻看|能访问|能读取)/.test(reply))return false;
 if(points.some(p=>p.key.startsWith('refund'))&&(!/退/.test(reply)||/(?:会在|需要|大约|一般|通常|预计).{0,12}(?:天|小时|周|月)|(?:一定|肯定|保证)会退/.test(reply)))return false;
 return true;
}
