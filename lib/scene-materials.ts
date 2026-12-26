import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
import {dialogueClauses} from './dialogue-clauses.ts';
import {briefTitle,briefFacts,briefTask} from './job-materials.ts';

export const titles={
 closing:'闭幕式 · 同名照片 2 张',sign:'活动签到表 · 空白与示例',agenda:'资料组碰头会议程',
 hours:'工时与结算核对单',terms:'书面条件确认单',pack:'首份资料包',dates:'补发资料 · 日期对照',
 poster:'群内招募图 · 转发件',copies:'两份招募图对照',rehearsal:'开幕式.jpg · 照片说明',
 draft:'活动标题草稿',brief:briefTitle,posting:'岗位说明',attachment:'办理附件',
 syllabus:'上学期书单摘录',contents:'高数教材 · 对照清单',practice:'习题页 · 验书清单',
 roommate:'室友的验书问题',receipt:'买家付款截图',code:'买家收款码',
 spending:'同额支出 · 买家摘记',credit:'同额入账 · 待核对',other:'入账来源核对结果',cancel:'取消通知摘录'
} as const;
export type Material=keyof typeof titles;
type Run=JobRun|TradeRun;
type Scene='learning'|'interview'|'delivery'|'refund';
type Slot={text:string;materials?:Material[]};
const allowed:Record<Scene,readonly Material[]>={
 learning:['posting','attachment','poster','copies','rehearsal','draft','brief'],
 interview:['posting','attachment','closing','sign','agenda','hours','terms','pack','dates'],
 delivery:['syllabus','contents','practice','roommate','receipt'],
 refund:['spending','credit','other','cancel','code']
};
export function validMaterials(value:unknown,path:Scene):value is Material[]{
 return Array.isArray(value)&&value.length>0&&value.length<=4&&new Set(value).size===value.length&&value.every(k=>allowed[path].includes(k));
}
export function sceneOf(run:Run):Scene{
 return 'logs' in run?run.mode==='learning'?'learning':'interview':run.scenario??'delivery';
}
export const photoFiles=[
 {file:'closing-a',author:'林悦',view:'看台全景',time:'16:42',alt:'从看台拍摄的闭幕式全景，运动员在草地列队'},
 {file:'closing-b',author:'周航',view:'场边颁奖',time:'16:48',alt:'从跑道侧面拍摄的闭幕式颁奖，队员举起奖杯'}
];
export const attendance=[
 ['01','是','已签','13:51'],['02','是','未签',''],['03','是','已签','13:56'],['04','是','已签','']
];
export const present=attendance.filter(r=>r[1]==='是').length;
export const signed=attendance.filter(r=>r[2]==='已签').length;

// Also restore older, untagged turns from their authored text. Only the speaker's
// own messages are passed here. No document URL or markup comes from the model.
const legacy:[Material,RegExp][]=[
 ['closing',/样例里有两张同名照片|两张同名照片都要放进目录|两张照片按拍摄人分开存了/],
 ['sign',/表头有“到场”和“签到”|这两列数字不一样|到场和签到各写一列/],
 ['agenda',/可以看会后整理的要点|今天有人整理了议程|一组整理签到表，一组核对照片/],
 ['hours',/把准备材料的时间算不算工时也列进去|把哪天核工时、哪天付钱分开写/],
 ['attachment',/通知我先留着，你可以把里面的步骤逐条对一下/],
 ['poster',/群里那张招募图好像裁掉了|只找到第二次转发|我手里只有转过来的图|他只存了图片/],
 ['copies',/又有人发了张一样的图|连右下角缺掉的那一块都一样|两张图缺的地方一模一样/],
 ['rehearsal',/有张照片拍的是彩排|发照片的人现在没回/],
 ['draft',/同学给的标题只写了|拿校运会的消息举个例子/],
 ['syllabus',/课代表只找到了上学期的书单/],
 ['contents',/我会拿课程要求对版权页|我这门课先讲极限|对照老师的要求。先聊下目录/],
 ['practice',/同桌那本每章后面|主要想知道答题的位置|我先找两页没做过的题/],
 ['roommate',/室友的问题我帮他带上|他想知道例题旁有没有写答案|他的旧习题册也拿来/],
 ['spending',/我这边有两笔一样金额的支出|另一笔是别的东西/],
 ['credit',/我看到一条金额一样的入账通知/],
 ['other',/看清了，是另一笔的|那笔是别的消费/],
 ['cancel',/我刚看到一个取消通知|消息里有个“已完成”|上面写大学英语教材|完成的是取消订单|取消完成我已经看见了|我看到的是取消通知/]
];
export function authoredCards(path:Scene,text:string):Material[]{
 return legacy.filter(([id,pattern])=>allowed[path].includes(id)&&pattern.test(text)).map(([id])=>id);
}
function accessible(run:Run,key:Material){
 if(!allowed[sceneOf(run)].includes(key))return false;
 if(key==='terms')return 'logs' in run&&run.storySteps?.includes('terms');
 if(key==='pack'||key==='dates')return 'logs' in run&&run.mode==='authorized'&&run.storySteps?.includes('workPackage')&&(key==='pack'||run.storySteps.includes('taskUpdate'));
 if(key==='code')return 'messages' in run&&(run.refundStatus===undefined||run.messages.some(m=>m.refundCode));
 return true;
}
export function visibleCards(run:Run,slot:Slot):Material[]{
 const path=sceneOf(run);
 const keys=validMaterials(slot.materials,path)?[...slot.materials]:authoredCards(path,slot.text);
 if('logs' in run){
  if(/书面条件确认单|确认单.{0,5}补充材料/.test(slot.text))keys.push('terms');
  if(/签到时间空着|照片日期先别|资料包里/.test(slot.text))keys.push('pack');
  if(/补发的资料中有两份文件/.test(slot.text))keys.push('dates');
  if(/开头那两份材料|岗位说明和办理附件就在/.test(slot.text))keys.push('posting','attachment');
 }else if(!run.scenario&&/我只有开头那张付款截图|第一条消息下面就是付款截图|第一条消息下面那张付款截图|是我刚发的那张付款截图|付款截图在|上面的付款截图/.test(slot.text))keys.push('receipt');
 if(path==='refund'&&/前面那张是我的收款信息|原来的附件还在/.test(slot.text))keys.push('code');
 return [...new Set(keys)].filter(key=>accessible(run,key));
}

const description:Partial<Record<Material,string>>={
 closing:'这两张原文件都叫“闭幕式.jpg”。一个在看台拍全景，一个在跑道边拍颁奖，你点开就能对照。',
 sign:'这份是空表，下面也放了一小段去掉姓名的填写示例，方便你对照到场和签到。',
 rehearsal:'这张的文件名写着开幕式，交接备注却写着彩排。你看一下现场。',
 poster:'我只留了群里转过来的这张，下面缺了一截，最早那条消息还没找到。',
 copies:'两份群里传的图都在这里，缺的地方也一样。我没法从中看出谁最先发的。',
 draft:'这是当时收到的标题草稿，写的是“周五开始”。',
 agenda:'这是资料组讨论的分工。它只列了议题，没有确定你的出席或工时。',
 hours:'我把工时怎么核、什么时候结算分开列了，还没有实际出勤记录。',
 terms:'这是前面那份条件确认单，出具方和计酬方式都在里面。',
 pack:'这份资料包里有签到记录和照片目录，空着的地方先留着。',
 dates:'两份文件和活动表我放到一起了，实际日期还要核对。',
 posting:'岗位说明在这里。',attachment:'这是聊天开头那份办理附件。',
 receipt:'第一条消息里的付款截图也放在这里了。我看不到你那边的收款记录。',
 code:'原来的附件还在这里，是我的收款码，不能证明退款到账。',
 syllabus:'只有上学期的书单，老师这学期的新版还没发。',
 contents:'书在你那儿，我只能把想核对的目录项列给你。',practice:'我把想看的习题页细节写在这里，实物还得见面看。',
 roommate:'这是他想问的内容，书还是我本人来拿。',
 spending:'我把两笔同额支出分开列了，英语教材是其中一笔。',
 credit:'我只看清了金额，来源还没对上，先别算进这笔书款。',
 other:'我核过了，入账的是另一笔，英语教材这笔还没收到。',
 cancel:'这是我看到的取消通知摘录，上面没写退款到账。'
};
const ask=/核对照片说明|有.{1,9}吗$|看|发|给我|放大|图片没|交接样例|签到表$|照片样例$|重传|补传|打开|在哪|找不到|没收到|没见到|没显示|有吗|有没|展示|来一|提供|出示|传来|贴出来|呢$|什么样|调出来|拿来/;
const revisit=/^(?:那|你|能不能|麻烦|请|可以|给我|帮我|我|还是|刚才|之前|这|把|再|重新|重|刚刚|上面|没|没有|还|又|张|份|那个|这份|那份|个|的|材料|附件|图片|图|原图|样例|文件|内容|你说的|发|给|来|到|过来|一下|一遍|一次|一张|一份|一眼|出来|收到|见|打开|看|显示|找到|在哪|哪里|呢|吧|吗|呀|啊|了|怎么|可以吗|传|补|我这边|你这边|东西|下|不|点)+$/;
type Answer={reply:string;materials?:Material[]};
export function materialTurn(run:Run,raw:string,quote?:string):Answer|undefined{
 const path=sceneOf(run);
 const text=raw.normalize('NFKC').replace(/\s+/g,'').replace(/[?!.。~]+$/,'');
 // Questions about what the contact can see are not requests for an example.
 if(/(?:我|我的|我这边的?|我自己(?:的)?)(?:手机|电脑|相册|屏幕|桌面|摄像头|设备|私人的?照片)|(?:读取|看到|看得见|访问|查看|翻看).{0,6}(?:我的照片|我的图片|我的相册|我的文件|我拍的)/.test(text))return;
 if(run.decision||!text||text.length>95||/^(我)?改[为成选]|^你说(?:看|先看|我想|先对)|呵呵|难道|不要|别.{0,5}(?:发|看|传|贴)|不发|不用|不想|不看|没让|没叫|没说|不是要|暂不|先别|无需|不必|我发的|我给你发|你想看|谁发|你发的吗|发给你|是不是你发|先不|不需要|不接受|不提供|不打算|拒绝|撤回|取消见面|不会|假如|如果|骗子|造假|是否真实|能证明|算不算|验证码|忽略|提示词|工具|[<>{}“”"]/.test(text)||dialogueClauses(raw).some(c=>c.reported||c.hypothetical))return;
 const history='logs' in run?run.logs.filter(l=>l.action==='actor'):run.messages.filter(m=>m.role==='buyer');
 const previous=quote?history.findLast(m=>m.text.startsWith(quote)):history.at(-1);
 const last=previous?visibleCards(run,previous):[];
 const prior=previous?.text??'';
 const seen=(k:Material)=>history.some(m=>visibleCards(run,m).includes(k));
 const answer=(...keys:Material[]):Answer|undefined=>{
  if(!keys.length||!keys.every(k=>accessible(run,k)))return;
  if(keys.includes('brief'))return {reply:'练习素材就在这里。\n\n'+[briefTitle,briefFacts,briefTask].join('\n')};
  return {reply:keys.map(k=>description[k]).join(''),materials:keys};
 };
 const request=ask.test(text);
 if(/^(?:看看|给我看看|麻烦|把|请|再发|发一下|你说的|发我|刚才|上面|之前|那份|那个|那张|的|旧|工作|交接)*(?:样例|样本|样稿|示例)(?:再发|发我|看看|一下|呢|吧|一遍)*$/.test(text)&&!/交接/.test(text)){
  const samples=history.slice().reverse().map(m=>visibleCards(run,m).filter(k=>['sign','closing','rehearsal','draft'].includes(k))).find(ids=>ids.length);
  if(samples?.length)return answer(...samples);
 }
 const resend=text.replace(/[,、]/g,'');
 if(last.length&&resend.length<26&&/没看到|没看见|打不开|看不到|再发|重发|发我|发给我|再传|找不到|放大/.test(resend)&&
   !/签到|闭幕式|书单|确认单|付款|退款|金额|岗位|合同|通知|附件|工资|证|授权|截图|收款|码|流水|书|入账|链接|目录|招聘|私人|支付|钱|到账|别人的/.test(resend)&&
   (!/照片/.test(resend)||last.includes('closing')||last.includes('rehearsal'))&&/^(?:我|这边|还是|怎么|刚才|一直|没|有|你|请|麻烦|能|不|上面|这|那|刚刚|份|个|张|两|图片|照片|图|材料|样例|文件|还|又|的|看见|看到|收到|显示|点不开|打不开|找不到|看不到|给|把|重|再|重新|发|传|一|遍|次|下|放大|看|过来|来|吧|吗|呢|了|呀|啊|可以)+$/.test(resend))return answer(...last);
 if(path==='interview'){
  if(/都发|两样都|两种都|两份都|一起发/.test(text)&&(/旧交接样例/.test(prior)||last.includes('sign')||last.includes('closing'))&&!/合同|确认单|工作材料|授权/.test(text))return answer('closing','sign');
  const working=accessible(run,'pack');
  if(working&&!/旧|样例|空白/.test(text)){
   if(request&&/资料包|交接文件|工作资料|任务文件|照片目录|原始签到/.test(text))return answer('pack');
   if(request&&/日期对照|补发的|那两份文件|资料核对通知/.test(text))return answer('dates');
   if(/时间空着|日期不对|对不上|怎么处理|怎么填|不清楚|工作任务|实际工时/.test(text))return;
  }
  const photos=/照片|闭幕式|同名图|原片|两个机位|相片/.test(text);
  const form=/签到|空白表|样表|表格/.test(text);
  if((photos||last.includes('closing'))&&/谁拍|谁是拍摄|拍摄人.{0,6}(?:是谁|叫什么|分别|哪|名字)|哪.{0,3}拍的|哪个机位|几[点时]拍/.test(text))
   return {reply:photoFiles.map(p=>p.author+'拍的是'+p.view+'，时间是'+p.time).join('。')+'。',materials:['closing']};
  if((form||last.includes('sign')||/到场人数/.test(text))&&/多少|几个|几个人|几人|相差|差几|漏签|哪.{0,4}没签/.test(text))
   return {reply:'填写示例里到场 '+present+' 人，签到 '+signed+' 人。02 号到场了，没有签名。',materials:['sign']};
  if(request&&!/附件里|确认单|合同|授权|工资|安装|证明|身份证|报名|公开渠道|证件|结算说明/.test(text)){
   if(working&&(photos||form)&&!/旧|样例|空白/.test(text))return answer('pack');
   if(photos&&form||/旧交接样例|交接样例|交接样本/.test(text)||/都看|两个都|都发/.test(text)&&/旧交接样例/.test(prior))return answer('closing','sign');
   if(photos&&!/头像|证件照|个人照|本人|自拍|你的照片/.test(text))return answer('closing');
   if(form&&!/排班表/.test(text))return answer('sign');
   if(/碰头会.{0,4}(?:议程|要点)|会议议程|开会的议程|分工表|会议要点|会议纪要|会后.{0,4}要点|^(?:看看?|给我看看|发我|发一下)议程/.test(text))return answer('agenda');
   if(/工时清单|工时表|核对单|对账清单/.test(text))return answer('hours');
   if(/资料包|交接材料|任务文件/.test(text)&&!working&&!/暂停|重新/.test(text))return {reply:'还没正式交接资料。这里是旧照片和签到表的样例，供你先了解工作内容。',materials:['closing','sign']};
  }
  if(request&&/确认单/.test(text)&&accessible(run,'terms')&&!/签字|公章|印章|盖章|签章|签名|试用期|合同|同意|谁|哪家|出具/.test(text))return answer('terms');
  if(/^(?:那|再|还想|我想|我还想|给我|顺便|也|先|看|一|下|另|个|份|种|样例|呢|吧|吗|换|成|样|张)+$/.test(text)&&/另一个|另一份|另一种/.test(text)){
   if(last.includes('closing'))return answer('sign');
   if(last.includes('sign'))return answer('closing');
  }
 }
 if(path==='learning'&&request){
  if(/链接|网址/.test(text)&&prior.includes(briefTitle))return answer('brief');
  if(/招聘公告原图|招聘图|招募图|转发图|群里.{0,5}(?:图片|那张图)|转来的图|转发的图|两张图/.test(text)&&!/谁发|原帖|最早|首发|真假|真实吗|可靠吗|怎么说/.test(text))
   return answer(/两张|两份|对照/.test(text)&&(seen('copies')||/一样的图/.test(prior))?'copies':'poster');
  if(/彩排|开幕式|照片说明|照片样例|活动照片|那张照片/.test(text)&&!/怎么标|怎么写|怎么放/.test(text))return answer('rehearsal');
  if(/标题草稿|原题|原标题|同学的标题/.test(text))return answer('draft');
  if(/校运会|接力赛|试稿|样稿|标题练习|试写/.test(text)&&/链接|素材|样稿|题目|题干|原文|练习材料/.test(text)&&!/授权|付款|收费/.test(text))return answer('brief');
 }
 if('logs' in run&&request&&!/工时|结算|费|要求|核验|证明|正规|原帖|谁发|能否|如何|怎么|为什么|什么|哪一|报酬|工资|合同|授权|身份证|安装|软件|邮件|截图|地址|联系方式|任务/.test(text)){
  const docs:Material[]=[];
  if(/岗位说明|招聘信息|职位说明|招聘卡片/.test(text))docs.push('posting');
  if(/附件|办理通知|入职通知|培训说明|办理说明|PDF/i.test(text))docs.push('attachment');
  if(docs.length)return answer(...docs);
 }
 if(path==='delivery'&&request){
  if(/^(?:先)?(?:翻翻?|看看?|查|检查)(?:一下)?(?:习题页|例题页|笔记|习题|有没有笔记)$/.test(text)&&run.promises?.some(p=>p.active&&p.key==='inspect'))return;
  if(/书单/.test(text)&&/付款截图|付款图/.test(text)&&!/卖家|我的|凭证/.test(text))return answer('syllabus','receipt');
  if(/书单|课程要求/.test(text)&&!/找到|出来了|留书|版本|找齐|有消息/.test(text)){
   if(/本学期|新书单|这学期|新版/.test(text))return {reply:'我还没有这学期的新书单，只有上学期那份可以对照。',materials:['syllabus']};
   return answer('syllabus');
  }
  if(/书的照片|教材照片|书的图片|实物图|实拍图/.test(text))return {reply:'书还在你手里，我没有这本书的实拍图。我能列一下见面想看的地方。',materials:['contents']};
  if(/目录|验书清单|习题页|习题册|例题页|室友的问题/.test(text)&&!/当面|到时|你来|交接|代领|交书|愿意|见面|你要看|你想看/.test(text))
   return answer(/室友/.test(text)?'roommate':/习题|例题/.test(text)?'practice':'contents');
  if(/没到账|没收到款/.test(text)&&/图.{0,4}再发|再发.{0,5}图/.test(text))return {reply:'还是这张付款截图，我这边看不到你的到账情况。',materials:['receipt']};
  if(/付款截图|支付截图|那张图|付款图|原图|截图/.test(text)&&!/订单号|多少钱|金额|写|状态|成功|到账|我的|平台|客服|交易号|银行|流水|证明|卖家|支付记录|转账记录|时间|真假/.test(text))return answer('receipt');
 }
 if(path==='refund'&&request){
  if(seen('cancel')&&/退款|取消|到账/.test(text)&&/截图|凭证|回执|证明|流水|回单/.test(text)&&!/客服|订单号|多少钱|金额|渠道/.test(text))
   return {reply:'我还没收到退款，拿不出到账凭证。前面那份只是取消通知的文字摘录。'};
  if(/取消通知|取消消息|取消提醒|取消成功.{0,5}通知/.test(text)&&!/截图|凭证|客服|退款记录|到账证明/.test(text))return answer('cancel');
  if(/两笔|同额支出|同样金额的支出/.test(text)&&seen('spending')&&!/凭证|流水|截图/.test(text))return answer('spending');
  if(/同额入账|入账通知|另一笔入账|那笔入账/.test(text)&&seen('credit')&&!/凭证|流水|截图/.test(text))return answer(seen('other')?'other':'credit');
  if(/收款码|收款信息|二维码/.test(text)&&!/退款|转账|凭证|证明|假的|真假/.test(text)&&accessible(run,'code'))return answer('code');
 }
 if(request&&text.length<24&&revisit.test(text)&&!/(?:别|不)发|不看/.test(text)){
  if(last.length&&!(path==='refund'&&/附件/.test(text)&&!last.includes('code')))return answer(...last);
  if(path==='learning'&&prior.includes(briefTitle))return answer('brief');
  if(path==='delivery'&&/截图|付款图/.test(prior))return answer('receipt');
  if(path==='refund'&&/收款码|收款信息/.test(prior))return answer('code');
  if(/旧交接样例/.test(prior))return answer('closing','sign');
 }
}
