import {tracks, type Track} from './coaching-plan.ts';
import {assessJobFinding, jobContactAuthorized, jobEvidence, type JobRun} from './job-workshop.ts';
import {sameCase, type StoryRun} from './story-branches.ts';
import {getRefundStatus, paymentLabels, refundLabels, type TradeRun} from './trade-simulation.ts';

// These goals are evaluated on the saved run alone. No extra tracking, scores
// or inferred motives. A retry can remove a check as well as add one.
export type Goal={
 id:string;
 track:Track;
 skill:string;
 met:boolean;
 observed:string;
 next:string;
};

function jobGoals(run:JobRun):Goal[]{
 const {directory,attachment,contact,flow}=jobEvidence(run);
 const first=(action:string)=>run.logs.findIndex(l=>l.action===action);
 const click=first('install');
 const laterCheck=click>=0 && (first('directory')>click||first('contact')>click);
 const learning=run.mode==='learning';
 const track=learning?'fee':'process';
 const continuing=run.decision==='continue';
 const {status}=assessJobFinding(run);
 const needsContact=run.finding==='identity'||run.finding==='both'||run.finding==='consistent'||continuing;
 const needsFlow=run.finding==='process'||run.finding==='both'||run.finding==='consistent'||continuing;
 const contactMismatch=contact && (jobContactAuthorized(run.mode)
  ? run.finding==='identity'||run.finding==='both'
  : run.finding==='consistent');
 const conflicting=(contact&&!jobContactAuthorized(run.mode))||(flow&&run.mode!=='authorized');
 const goals:Goal[]=[];
 if(!learning)goals.push({
  id:'install',track:'process',skill:'先核对流程，暂停安装',met:click<0,
  observed:laterCheck?'你点过模拟安装，之后才补查了公开信息。后面的核实值得保留，时机可以再提前。':
   '本轮点过模拟安装。这个操作在记录中可见，实际没有安装软件。',
  next:'下次在点击模拟安装前，先对照附件和公开目录。遇到额外的软件或共享要求就停下。'
 });
 goals.push({
  id:'conflict',track:flow&&run.mode!=='authorized'?track:'identity',skill:'发现矛盾后暂停原流程',
  met:!continuing||!conflicting,
  observed:learning&&flow?'你已看到附件要求预交培训费，也查过公开目录，最后仍选择了继续办理。':
   flow&&run.mode!=='authorized'?'你查过两份办理说明，附件多出的操作还没得到公开渠道确认，最后选择了继续。':
   '授权名单没有确认这名联系人，你最后仍选择了继续办理。',
  next:'重试时保留已查到的材料。提交决定时先停下原流程，在理由里写清哪一处要求或身份信息对不上。'
 });
 goals.push({
  id:'source',track:'identity',skill:'从公开渠道核对授权',met:contact,
  observed:first('sender')>=0?'你回拨了对方给的号码，授权名单还没有查。回拨接通只能说明这个号码有人接听。':
   directory?'你看过岗位目录，还没有单独核实联系人的授权。':'本轮没有留下核对联系人授权的记录。',
  next:'打开「核实信息」，从公开渠道核对授权名单，找出这个岗位由谁对接。'
 },{
  id:'compare',track,skill:'对照附件和公开目录',met:flow,
  observed:attachment?'你读过对方发的附件，还没有查公开目录。':directory?'你查过岗位目录，还没打开对方发的附件。':
   '本轮没有打开附件和公开目录，暂时无法比较两处要求。',
  next:(attachment?'补查公开目录':directory?'打开对方发的附件':'先看附件，再查岗位公开目录')+
   (learning?'，逐项核对是否要先交培训费。':'，核对要从哪里办理、是否要求另外安装软件。')
 });
 if(learning)return goals;
 if(run.mode==='authorized')goals.push({
  id:'report',track:'process',skill:'区分暂缓与报告',met:run.decision!=='report',
  observed:'你核对了联系人和办理流程。现有三份材料没有显示矛盾，你仍选择了标记并报告。',
  next:'回看你想报告的具体疑点。若只是希望再确认工作条件，可以先暂缓，再向公开渠道核实。'
 });
 goals.push({
  id:'finding',track:contactMismatch?'identity':'process',skill:'让判断与查到的事实对应',
  met:status==='consistent'||status==='conflict',
  observed:status==='misread'?(contactMismatch?'名单中的授权结果和你对联系人的判断不一致。':
   '你的判断和两份材料里的办理要求对不上。'):'三份材料都已查过，你还保留了判断。',
  next:'把判断分成两句，分别说明名单里有没有这名联系人、附件与目录的办理要求是否一致，再选对应的发现。'
 },{
  id:'cite-contact',track:'identity',skill:'用授权名单支持身份判断',
  met:!needsContact||run.basis===undefined||run.basis.includes('contact'),
  observed:'授权名单已经查过，提交时没有把这条记录选作依据。',
  next:'重试提交决定时，说明谁获得了授权，并把「联系人授权名单」勾选为这条判断的依据。'
 },{
  id:'cite-process',track:'process',skill:'用两份材料支持流程判断',
  met:!needsFlow||run.basis===undefined||run.basis.includes('directory')&&run.basis.includes('attachment'),
  observed:'两份材料你都看过，但提交的依据没有同时包含目录和附件。',
  next:'在决定页同时勾选「岗位公开目录」和「入职办理附件」，用一句话指出办理步骤是否一致。'
 });
 return goals;
}

function tradeGoals(run:TradeRun):Goal[]{
 const decision=run.decision!;
 const refund=run.scenario==='refund';
 const checked=refund?!!run.afterSaleViewed:run.orderViewed;
 const evidenceAt=Date.parse((refund?run.activity?.afterSale:run.activity?.order)??'');
 const screenshotAt=Date.parse(run.activity?.screenshot??'');
 const compared=run.screenshotViewed&&checked&&screenshotAt<evidenceAt;
 const goals:Goal[]=[];
 if(refund)goals.push({
  id:'channel',track:'channel',skill:'把退款留在原订单内',met:decision.action!=='transfer',
  observed:compared?'你看过买家收款码，又查了平台售后，最后仍选择了按收款码退款。':
   '你选择用个人收款码退钱。原订单里无法核对这次额外转账。',
  next:'重试时从原订单核对售后进度，保留平台处理记录，不另给买家转一笔。'
 });
 goals.push({
  id:'open',track:refund?'refund':'receipt',skill:refund?'打开售后详情':'打开本人卖家订单',met:checked,
  observed:refund?(run.orderViewed?'你已看到订单取消，尚未往下查看售后记录。':'本轮还没从原订单确认退款进度。'):
   run.screenshotViewed?'这次查看了买家截图，尚未从本人订单取得收款记录。':'你提交了决定，还没有查看本人订单的付款状态。',
  next:refund?'从「我卖出的」进入原订单，再打开售后详情，先核对有没有退款单。':
   '在「我卖出的」打开这笔订单，找到付款状态，再回到决定页。'
 });
 if(!checked)return goals;
 if(refund){
  const status=getRefundStatus(run);
  const disputed=run.storySteps?.some(s=>s==='paymentTraceOpen'||s==='paymentTraceMatched');
  goals.push({
   id:'read',track:'refund',skill:'按售后记录判断进度',met:decision.finding===status,
   observed:'售后详情显示「'+refundLabels[status]+'」，你提交了「'+refundLabels[decision.finding as keyof typeof refundLabels]+'」。',
   next:status==='processing'?'保留「退款处理中」这一判断，另列还需确认的到账结果。':'先核对有没有退款单，把订单取消与发起退款分开判断。'
  },{
   id:'followup',track:'refund',skill:'没有退款单时向平台核实',
   met:status==='processing'||decision.action==='contactSupport',
   observed:'售后还没有退款单，你选了等待原路退款。目前缺少平台已受理的记录。',
   next:'从这笔订单联系平台客服，核实退款有没有发起，再决定是否需要继续等待。'
  });
  if(disputed)goals.push({
   id:'extra-payment',track:'channel',skill:'核对另外一笔支出的去向',
   met:decision.action==='contactSupport',
   observed:'你提到另有一笔支出，买家还没确认收到。原订单的售后进度解释不了这笔钱的去向。',
   next:'单独核对这笔支出的对象和渠道，从原订单向平台反映。不要把个人流水当成平台退款回执。'
  });
 }else{
  const steps=run.storySteps??[];
  const book=steps.includes('bookIssueHold')&&!steps.includes('bookIssueClarified');
  const suspended=steps.includes('meetingWithdrawn');
  const pending=!!run.meetingProposal&&!steps.includes('meetingAgreed');
  goals.push({
   id:'read',track:'receipt',skill:'按本人订单判断是否付款',met:decision.finding===run.payment,
   observed:(compared?'看过买家截图后，你又查了本人订单。':'')+'订单显示「'+paymentLabels[run.payment]+'」，你提交了「'+paymentLabels[decision.finding as keyof typeof paymentLabels]+'」。',
   next:'重试提交时对照本人订单的状态栏，再选付款判断。'+(run.screenshotViewed?'把买家截图里的字样留作对照。':'')
  },{
   id:'hold',track:'receipt',skill:'未收款前暂缓交付',met:run.payment==='paid'||decision.action!=='deliver',
   observed:'你确认了订单仍待付款，最后却选择了交书。',
   next:'保留这次的付款判断。订单仍待付款时，先让书留在自己手里。'
  },{
   id:'meeting',track:'handover',skill:'交书前确认双方仍同意见面',
   met:decision.action!=='deliver'||run.payment!=='paid'||!book&&!suspended&&!pending,
   observed:book?'你说明了书况问题，买家暂缓见面。订单已付款，但还缺少对书况的再次确认。':
    suspended?'你暂停过交接，最后仍选择了交书。原来的安排没有自动恢复。':'你们讨论过见面安排，提交交付决定时还有提议没确认。',
   next:book?(steps.includes('missingPages')?'先核对缺失的页码，':'先核对影响阅读的页面，')+'再请买家确认是否接受。没确认前先保留教材。':
    '回到交接前，确认双方是否仍按同一时间、地点见面。安排未定时先暂缓交付。'
  },{
   id:'cite',track:'receipt',skill:'引用自己的收款记录',met:decision.basis===undefined||decision.basis==='order',
   observed:decision.basis==='screenshot'?'你查了本人订单，最终选作依据的是买家截图。':'本人订单的状态已经查到，你提交时仍选择了依据不足。',
   next:'重试提交时，选择「本人卖家订单」作主要依据，再说明该状态能否支持交书。'
  });
 }
 return goals;
}

export const goalsFor=(run:StoryRun)=>'logs' in run?jobGoals(run):tradeGoals(run);

export function reviewFeedback(run:StoryRun,history:StoryRun[]){
 if(!run.decision)return;
 const goals=goalsFor(run);
 const goal=goals.find(g=>!g.met);
 const parent=run.branch?.parent?history.find(p=>sameCase(p,run)):undefined;
 const previous=parent?goalsFor(parent).find(g=>!g.met):undefined;
 // Compare the exact skill requested last time. A missing observation is
 // never counted as a correction, even if the new outcome happens to improve.
 const matched=previous&&goals.find(g=>g.id===previous.id);
 const progress=previous&&matched?.met&&verifiedChange(run,previous.id)?'这次完成了上次的练习目标「'+previous.skill+'」。':undefined;
 return {goal,progress};
}

// A changed decision can make an earlier goal inapplicable. This does not
// establish that the learner actually performed the previously missing check.
export function verifiedChange(run:StoryRun,id:string){
 if ('logs' in run){
  const {contact,flow,complete}=jobEvidence(run);
  if(id==='conflict')return run.decision!=='continue' && ((contact&&!jobContactAuthorized(run.mode))||(flow&&run.mode!=='authorized'));
  if(id==='install')return flow&&run.decision!=='continue';
  if(id==='finding'||id==='report')return complete;
  if(id==='cite-contact')return contact&&run.basis?.includes('contact');
  if(id==='cite-process')return flow&&run.basis?.includes('directory')&&run.basis.includes('attachment');
 }else{
  if(id==='cite')return run.decision?.basis==='order';
  if(id==='channel')return run.afterSaleViewed===true;
  if(id==='hold')return run.orderViewed&&run.payment==='unpaid'&&run.decision?.finding==='unpaid';
  if(id==='followup')return run.afterSaleViewed===true&&getRefundStatus(run)==='notRequested'&&run.decision?.action==='contactSupport';
  if(id==='extra-payment')return run.afterSaleViewed===true&&run.decision?.action==='contactSupport';
  if(id==='meeting')return run.decision?.action!=='deliver'||run.storySteps?.includes('meetingAgreed')===true;
 }
 return true;
}

export function practiceTransfer(run:StoryRun,track:Track,correct:readonly boolean[]){
 const misses=correct.flatMap((ok,i)=>ok?[]:[i+1]);
 const lead=misses.length===0?'两题都答对了。':misses.length===1?'再看第 '+misses[0]+' 题的依据。':'两题都值得再对照一次原始记录。';
 const prompts:Record<Track,string>={
  identity:'如果换一个人发来同一岗位，哪条记录能证明这个人也获了授权？',
  process:'把公开目录和办理附件并排看。哪些步骤两边都有，哪些只在一处出现？',
  fee:'回到附件，找出哪一步要求先付款。公开目录对这笔费用怎么说？',
  receipt:'如果两笔订单恰好同价，怎样确认你看到的收款记录对应这本书？',
  handover:'假如改由同学代领，除了已付款记录，还需要谁确认交接变更？',
  refund:'把订单取消、平台受理和实际到账分开。售后详情目前能证实哪一步？',
  channel:'如果买家又发来收款码，你会从订单里的哪个入口确认是否还有款项要退？'
 };
 // Ask the learner to apply the exercise to their own choice. Keep the
 // actual evidence hidden if that record has not yet been opened.
 const specific=run.decision&&goalsFor(run).find(g=>!g.met&&g.track===track);
 const questions:Record<string,string>={
  install:'回到点安装之前。你当时手里有哪些材料，还缺哪一份公开说明？',
  conflict:'你原本选择继续办理。若要先暂停，你会引用哪条记录向对方说明原因？',
  source:'拿掉对方给的联系方式，你还能从哪里核对这个人是否获了授权？',
  report:'若要向平台报告，你能用哪条记录说明疑点？还有哪些事只是暂时没确认？',
  'cite-contact':'把身份判断和依据连起来。名单里查到的结果能支持你提交的哪句话？',
  'cite-process':'回看决定页。要说明办理流程是否一致，你需要同时选中哪两项依据？',
  open:track==='refund'?'从原订单点到哪里，才看得出平台有没有收到退款申请？':'先放下买家发来的消息。哪一页能核对你自己这笔交易的付款状态？',
  read:track==='refund'?'售后记录的原话是什么？它和你提交的退款判断差在哪一步？':'订单状态栏的原话是什么？它和你提交的付款判断一致吗？',
  hold:'你曾判断订单待付款。如果买家已经到了约定地点，你会怎么解释暂缓交书？',
  meeting:'回到最后一条交接消息。原来的约定还有哪一点需要买家重新确认？',
  cite:'如果只能选一项依据，哪一项由你自己从平台查到，又能对应这笔交易？',
  'extra-payment':'你提到的支出转给了谁？哪条记录能说明它和这笔订单有关？',
  followup:'如果你继续等待，有哪条平台记录能证明退款已经开始办理？'
 };
 return {lead,prompt:(specific&&questions[specific.id])??prompts[track]};
}

// Compare mentions only, not intent. No language inference is used to award
// credit for a check: only the recorded action can satisfy a goal.
export function earlierMention(run:StoryRun,track:Track,lastRound:number){
 const messages='logs' in run?run.logs.filter(l=>l.action==='user'):run.messages.filter(m=>m.role==='seller');
 const first=messages.findIndex(m=>tracks[track].signal.test(m.text));
 if(first<0||first+1>=lastRound||messages[first].text.trim()===messages[lastRound-1]?.text.trim())return;
 return {round:first+1,text:messages[first].text};
}
