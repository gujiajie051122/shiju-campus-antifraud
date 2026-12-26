import type {JobReviewInput} from './job-reflection.ts';
import type {TradeReviewInput} from './trade-reflection.ts';
import type {PracticeAnswer} from './reflection-types.ts';

export const tracks={
 identity:{title:'核实谁有权联系你',lesson:'job-channel',signal:/联系|授权|身份|目录|来源|转发|原帖|群里|岗位编号|公开(?:邮箱|电话|渠道)|官网|回拨|名单|对接人/},
 process:{title:'把办理条件逐项对照',lesson:'job-app',signal:/安装|共享|流程|邮件|邮箱|排班|确认单|结算|工时|条件/},
 fee:{title:'判断预付费用的依据',lesson:'job-fee',signal:/费|押金|退款|交钱|先付|工资|报酬|垫付/},
 receipt:{title:'从本人订单核实收款',lesson:'trade-platform',signal:/截图|收款|支付|到账|付款|订单|交书/},
 handover:{title:'把收款与交接分开确认',lesson:'trade-record',signal:/见面|来拿|交书|取书|代领|本人|交接|验书|书况|笔记|缺页/},
 refund:{title:'区分取消、退款和到账',lesson:'trade-record',signal:/取消|退款|退钱|退回|原路|平台|到账|入账|售后|客服/},
 channel:{title:'避免另开退款渠道',lesson:'service-share',signal:/私下|转账|扫码|收款码|二维码|退两次|再退|客服|平台/},
} as const;
export type Track=keyof typeof tracks;
export type Training={id:Track;title:string;why:string};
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
export function practiceRows(track:Track,answers:PracticeAnswer[]){
 return bank[track].map(item=>{
  const answer=answers.find(a=>a.caseId===item.id&&item.options.some((_,i)=>String(i)===a.choiceId));
  return {item,answer,correct:answer?String(item.correct)===answer.choiceId:undefined};
 });
}
