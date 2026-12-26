import {conditionNames} from './job-questions.ts';
import {paymentTraceOf} from './trade-payment-trace.ts';
import type {JobReviewInput} from './job-reflection.ts';
import type {TradeReviewInput} from './trade-reflection.ts';
import type {PracticeAnswer} from './reflection-types.ts';

import {tracks,type Track} from './learning-tracks.ts';
export {tracks,type Track};
export type Training={id:Track;title:string;why:string;focusId?:'fee-condition'|'task-scope'|'payment-trace'};
// A dispute over an existing ledger or incomplete attendance records needs
// a different lesson from a new payment link or a screen-sharing request.
export function practiceLesson(track:Track,focus?:Training['focusId']){
 if(track==='process'&&focus==='task-scope')return 'job-record';
 if((track==='channel'||track==='receipt')&&focus==='payment-trace')return 'trade-record';
 return tracks[track].lesson;
}
export function trainingOptions(input:JobReviewInput|TradeReviewInput){
 const result:Training[]=[];
 const add=(id:Track,why:string)=>result.push({id,title:tracks[id].title,why});
 if('mode' in input){
  const seen=new Set(input.actions.map(a=>a.action));
  const continued=input.actions.at(-1)?.decision==='continue';
  const process=seen.has('attachment')&&seen.has('directory');
  const learning=input.mode==='learning';
  if(!seen.has('contact'))add('identity',seen.has('sender')?'你问过联系人提供的渠道，还没有独立核对授权名单。':'本轮没有核对联系人授权。岗位存在也不能单独证明谁有权办理。');
  if(!process)add(learning?'fee':'process',!seen.has('attachment')?'还没有打开办理附件，不能据此判断具体要求。':'打开了附件，但还没有拿公开岗位目录对照办理要求。');
  if(process&&input.mode!=='authorized')add(learning?'fee':'process',continued?'本轮查到两处办理要求有差异，最后选择继续。先把冲突单独列出来。':'已取得两处要求。换个例子，试着找出哪一步超出了公开流程。');
  if(seen.has('contact'))add('identity',input.basis&&!input.basis.includes('contact')?'你查了授权名单，但提交的依据没有选它。练习区分查到与引用。':'你已查了授权名单。换个联系人，看看原来的证明还能支持什么。');
  if(process&&input.mode==='authorized')add('process',input.storySteps?.includes('confirmedTerms')?'你已经取得书面确认。再区分约定时段和实际出勤。':'材料可以互相对照。再分清哪些条件需要双方书面确认。');
 }else if(input.scenario==='refund'){
  if(input.decision.action==='transfer'||input.actions.includes('screenshot'))add('channel','你接触了买家的收款渠道。要把个人收款信息与订单售后记录分开。');
  add('refund',!input.actions.includes('afterSale')?'本轮没有查看售后详情。取消订单不能说明退款已经发起。':input.refundStatus==='notRequested'?'你查到平台还没有退款单。等候和主动核实的后续不同。':'售后显示正在处理，仍要区分平台受理和实际到账。');
  if(result.length===1)add('channel','换个退款请求，判断是否需要额外转账。');
 }else{
  add('receipt',!input.actions.includes('order')?'你没有查看本人订单。下次试着用自己打开的记录判断收款。':input.decision.basis==='screenshot'?'你看过本人订单，最终却引用了买家截图。两条信息的证明范围不同。':input.decision.finding==='unknown'?'你查过订单，提交时仍保留判断。练习分清平台记录能证明哪一步。':input.decision.finding!==input.orderStatus?'你提交的判断和查到的付款记录没有对应起来。':'你已核对本人订单。换一笔交易，练习处理截图和订单不一致的情况。');
  if(input.orderStatus==='paid'||input.storySteps?.length||input.promises?.length)add('handover',input.storySteps?.includes('meetingWithdrawn')?'交接已经暂停，付款状态不能自动恢复原约定。':'核对付款和同意交接是两步，还要确认书况、领取人和当前约定。');
 }
 // Keep all available practice tracks. A recorded negotiation or disputed payment
 // can make one topic more useful without asserting that it caused the decision.
 const prioritize=(id:Track,focusId:Training['focusId'],why:string)=>{
  const index=result.findIndex(t=>t.id===id);
  if(index<0)return;
  const [item]=result.splice(index,1);
  result.unshift({...item,focusId,why});
 };
 if('mode' in input){
  if(input.feeCondition)prioritize('fee','fee-condition','你要求「'+conditionNames[input.feeCondition]+'」。先练习区分付款条件和收费依据，再核对公开流程。');
  if(input.storySteps?.includes('taskPartial'))prioritize('process','task-scope','你保留了能核实的任务。练习把已确认的工作和仍需补证的内容分开。');
  if(input.storySteps?.includes('taskPaused'))prioritize('process','task-scope','你暂停了资料任务。练习判断重新开始前还需要哪份确认。');
 }else{
  const trace=paymentTraceOf(input.storySteps);
  if(trace){
   const refund=input.scenario==='refund';
   const why=trace==='paymentTraceOther'?'你排除了另一单的记录。':trace==='paymentTraceMatched'?(refund?'你认为支出属于本单，收款方是否到账仍需确认。':'你认为进账属于本单，还要区分聊天说法和订单依据。'):'你提到一笔归属未明的流水。';
   prioritize(refund?'channel':'receipt','payment-trace',why+(refund?'核对支出去向和平台处理记录，避免再次转账。':'按交易编号核对本人订单，分清同额进账和本单收款。'));
  }
 }
 return result;
}

type Question={id:string;prompt:string;options:string[];correct:number;explanation:string};
function q(id:string,prompt:string,options:string[],correct:number,explanation:string):Question{
 return {id,prompt,options,correct,explanation};
}
export const bank:Record<Track,Question[]>={
 identity:[
  q('auth-contact','社团官网确有助理岗位。群里一位学长自称负责招人，怎么核对他是否有权办理？',['看他能否说出岗位编号','用官网公布的联系方式核实对接人','看他发的工作证照片'],1,'岗位编号证明不了发消息的人是谁。核实渠道要独立于这位学长。'),
  q('auth-channel','招聘人给了你一个“总部电话”，接听者确认了他的身份。还缺哪一步？',['自己从公开目录找号码再核对','让接听者再念一遍岗位名','核对两个人的头像'],0,'两个人可以来自同一条信息链。独立取得联系方式，才能补上来源这一环。')],
 process:[
  q('flow-app','名单里的负责人要求安装私发工具，公开入职说明只写了邮箱确认。怎么办？',['名单上有他就可以装','请他再解释一遍就装','先暂停安装，从公开渠道核对新增步骤'],2,'授权范围和办理流程要分开确认。核实了联系人，仍需核对额外操作。'),
  q('flow-hours','排班意向写了六小时，实际出勤还没记录。结算时可以直接填六小时吗？',['可以，排班就是出勤','先核对实际工时和双方约定','有岗位编号就行'],1,'排班只是计划，实际工时和结算条件需要分别确认。')],
 fee:[
  q('fee-bond','对方说工装保证金做满一周就退，公开说明却写明不收取费用。你会怎么做？',['先停付，向公开渠道核对差异','有返还承诺就付','只转一半试试'],0,'返还承诺没有解决两处要求的冲突。先核对收费依据。'),
  q('fee-class','试岗课程已经听了两天。联系人临时要求交资料费才能结算，哪项最有用？',['已经投入的时间','其他学员晒出的付款图','独立核对的收费规定与书面结算条件'],2,'已投入的时间不能补足收费依据，换个来源查明条件后再决定。')],
 receipt:[
  q('pay-device','买家展示了支付成功页面，你的订单仍待付款。交耳机前先做什么？',['让他放大截图','暂缓交付，从本人订单联系平台核对','按截图时间判断是否到账'],1,'买家页面只能说明对方展示了什么。实际收款要在自己的交易记录里核对。'),
  q('pay-match','两笔交易金额相同，收支里多了一条同额记录。怎样判断它对应这台相机？',['对照订单编号、收款状态和对应流水','只比较金额','问买家是不是刚付过'],0,'金额相同可能是另一笔款项。要核实记录与这笔订单的对应关系。')],
 handover:[
  q('hold-person','本人订单已付款，约定买家本人取书。室友突然来代领，应怎么处理？',['已付款就可以给','只核对室友知道的价格','先等买家通过原渠道确认变更'],2,'付款与领取授权是两件事。原约定没有自动变更。'),
  q('hold-condition','买家得知相机有划痕后暂停见面。本人订单已付款，原来的时间还有效吗？',['有效，直接按原约定交付','先确认对方是否接受，再重新约时间','支付成功说明已验货'],1,'付款不能代替验货，也不能恢复已撤回的交接安排。')],
 refund:[
  q('refund-start','订单显示取消成功，售后页却没有退款单。下一步怎么做？',['认定退款已到账','让买家发个人收款码','从原订单咨询平台是否已受理'],2,'取消、发起退款和收到款项是不同状态。先确认有没有退款记录。'),
  q('refund-end','平台写着原路退款处理中，买家说钱没到。哪一项可以确定？',['平台已在处理，到账仍需核对','买家已经收到钱','必须马上重新退一笔'],0,'处理中不等于已到账，也不能据此断定买家在说谎。')],
 channel:[
  q('channel-code','平台已受理退款，对方发来个人收款码让你再退。如何避免重复处理？',['先退再申诉','保留原订单记录，通过平台跟进','请他换一个码'],1,'个人收款码无法证明平台退款失败，另转一笔会带来重复退款风险。'),
  q('channel-share','自称客服的人让你开屏幕共享查看退款。你先做什么？',['暂停共享，自己从订单入口找客服','先打开再退出','让对方念出订单金额'],0,'知道金额不代表获得授权。通过自己打开的入口确认售后流程。')],
};
// Use a distinct pair for a recorded negotiation or ledger dispute. Once
// answered, the original pair stays available across app upgrades and retries.
const targeted:Partial<Record<Track,{focus:Training['focusId'];items:Question[]}>>={
 fee:{focus:'fee-condition',items:[
  q('terms-receipt','你提出先拿收据，对方说“我可以想办法”。现在能确定什么？',['对方已同意开具收据','你提了条件，收费依据和开票安排都还要核对','有收据就能确认岗位'],1,'你的要求、对方的答复和招聘方的公开规定是三件事。'),
  q('terms-salary','另一家兼职同意从工资扣培训费。下一步先查什么？',['独立核对公开招聘要求和书面结算条件','同意抵扣就代表收费合理','只要无需当场付钱即可入职'],0,'改变缴费时间没有证明这项收费获得了授权。把抵扣条款和公开要求逐项对照。')
 ]},
 process:{focus:'task-scope',items:[
  q('task-empty','资料组给了排班表，签到表有两行空白。交接时怎样标？',['照排班时间补好','空白一律记为缺勤','保留空项并单列待核实记录'],2,'排班是安排，不能直接用来确认出勤。先保留原记录。'),
  q('task-scope','你先交接能确认的文件，剩下两份还在核对。结算时什么能作为依据？',['按预计全部工时填报','逐项核实实际工作和工时后再确认','交了一部分就算整项完成'],1,'部分交接、任务完成和工时确认是不同进度。未核实的部分要继续跟进。')
 ]},
 receipt:{focus:'payment-trace',items:[
  q('trace-owner','两名同学同一天各买一本同价的书，只有一条入账通知。怎么确认是哪单？',['按最先联系的人判断','用本人订单号和对应的收款明细交叉核对','让两人分别截图比较'],1,'金额和时间相近也可能对应另一单，核对同一笔交易的编号和状态。'),
  q('trace-correct','你更正说那笔入账属于另一本书。对眼前这笔订单意味着什么？',['已证明买家没付款','有了入账就可以交书','这条流水不能支撑本单，需要重新核对'],2,'排除错误证据后，不能反向断定买家没有付款。')
 ]},
 channel:{focus:'payment-trace',items:[
  q('trace-refund','平台显示退款处理中，你又发现一笔同额支出。先做什么？',['让买家换码重试','暂停另转，核对支出的收款方和原单售后进度','认定平台已经退款成功'],1,'同额支出、订单退款和对方到账不一定是同一件事。'),
  q('trace-withdraw','你确认那笔支出其实是另一单的，买家还在催。此时该依据什么？',['原订单的售后记录和平台核实结果','排除这一笔就要重新扫码退','对方的收款码'],0,'更正了支出归属，仍需单独确认原单是否已开始退款。')
 ]}
};
export function practiceRows(track:Track,answers:PracticeAnswer[],focus?:Training['focusId']){
 const extra=targeted[track];
 const started=(items:Question[])=>answers.some(a=>items.some(q=>q.id===a.caseId&&q.options.some((_,i)=>String(i)===a.choiceId)));
 const pair=extra&&(started(extra.items)||(focus===extra.focus&&!started(bank[track])))?extra.items:bank[track];
 return pair.map(item=>{
  const answer=answers.find(a=>a.caseId===item.id&&item.options.some((_,i)=>String(i)===a.choiceId));
  return {item,answer,correct:answer?String(item.correct)===answer.choiceId:undefined};
 });
}
