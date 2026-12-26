import {explainRequest,optionPair} from './episode-options.ts';
import {validEpisode,type Episode} from './practice-episodes.ts';
import {deliveryInstruction,unsupportedDelivery} from './dialogue-delivery.ts';
import {completeJSON,rejected,type ModelConfig} from './model-service.ts';

type Discussion={scene:'learning'|'interview'|'delivery'|'refund';episode:Episode;text:string};
export function parseDiscussion(raw:unknown):Discussion|undefined{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
 const data=raw as Partial<Discussion>&{episodeDiscussion?:boolean};
 if(data.episodeDiscussion!==true||!data.scene||!['learning','interview','delivery','refund'].includes(data.scene)
   ||typeof data.text!=='string'||data.text.length>120||!validEpisode(data.episode)
   ||!explainRequest(data.text,data.episode)||Object.keys(data).some(k=>!['episodeDiscussion','scene','episode','text'].includes(k)))return;
 return {scene:data.scene,episode:data.episode,text:data.text};
}
function plan({scene,episode:e,text}:Discussion){
 const focus=explainRequest(text,e);
 if(!focus)throw Error('Invalid discussion');
 const pair=optionPair(scene,e);
 const options=focus==='both'?pair:[pair[focus==='first'?0:1]];
 const pickup=scene==='delivery'&&e.variant===1&&!e.followup;
 // Seeing the book together does not authorize collection on the buyer's behalf.
 const fallback=pickup&&focus==='first'?'要是这样，我室友就陪我一起看书。取书还是我自己来。':
  pickup&&focus==='second'?'那我就一个人来看，室友不过来。':
  options.length===2?'一种是'+options[0].description+'。另一种是'+options[1].description+'。':'要是这样，'+options[0].description+'。';
 return {options,fallback,scene,variant:e.variant,followup:e.followup?e.first:undefined,pickup,focus};
}
// No part of a model answer may change the selected branch, add a card,
// assert a future observation or act on the student's behalf.
function pickupIssue(raw:unknown,p:ReturnType<typeof plan>){
 if(!p.pickup||typeof raw!=='string')return;
 // Only set aside complete, explicitly negated proxy-pickup clauses.
 // A following clause granting permission must still be checked.
 const text=raw.replace(/\s+/g,'').replace(/(^|[，,。；;！])(?:我(?:的)?)?(?:他|室友)(?:不(?:会|能|可以)?|没法)(?:代(?:我)?|(?:帮|替)我)(?:领|取|拿)(?:书|教材)?(?=$|[，,。；;！])/g,'$1');
 if(/陪你|你的?室友|你(?:自己|本人).{0,6}(?:取|领|拿)|(?:室友|他)[^，,。；;！]{0,7}(?:代我?(?:领|取|拿)|(?:帮|替)我(?:取|拿|领))|(?:让|给|由)?(?:我?室友|他)(?:也|能|可以|自己|直接|会|来|去|负责|顺便){0,4}(?:取|拿|领|带走)/.test(text))return 'episode_pickup_role';
 // A buyer may describe the alternatives in one sentence. The person
 // collecting the book must be clear before the alternative starts.
 const [first,second]=text.split(/(?:另(?:外)?一(?:种|个)|第二(?:种|个)|后者|二是|或者|要么)/u).filter(Boolean);
 if(p.focus!=='second'){
  const together=/(?:我.{0,5}室友|室友.{0,5}我).{0,7}(?:看|翻)|室友(?:只|会|就)?陪看|(?:一起|陪同).{0,5}看书.{0,6}室友/.test(first??'');
  const collect=/我(?:本人|自己|亲自|来|去|才能|能|会|再|负责|一个人|独自|后面|到时|把书|把教材){0,5}(?:拿|取|领|带走)|(?:拿书|取书|领书).{0,8}我(?:本人|自己|亲自|来|去)/.test(first??'');
  if(!together||!collect||/不用我|不需要我|我(?:本人|自己)?不(?:能|用|会)|(?:室友|他)不(?:来|会|能)?陪|不(?:让|用|需要)室友/.test(first))return 'episode_pickup_terms';
 }
 if(p.focus!=='first'){
  const alone=p.focus==='second'?text:second;
  if(!alone||!/我(?:就|会|还是|只|本人|自己|一个人|独自|单独|来|过来|过去|去){1,6}(?:看|翻)|(?:自己|一个人|独自|单独).{0,4}看书|我(?:自己|一个人|独自|单独)来[，,。]?室友不(?:过)?来|(?:看书|翻书|看教材)(?:这事儿?|的话)?[，,]?我(?:自己|一个人|独自|单独)(?:来|去)/.test(alone)
    ||/室友(?:也|会|还|跟我|陪我|一起){1,4}(?:来|去|看)|你(?:自己|单独|独自|一个人)/.test(alone))return 'episode_pickup_terms';
 }
}

function reversedRole(line:string,p:ReturnType<typeof plan>){
 if(p.scene==='delivery'&&p.variant===1&&p.followup===0){
  // In a relay the buyer speaks for their own roommate, never the seller.
  // “帮你把我室友的问题转达一下” names the buyer's own roommate.
  // Keep explicit directions such as “转达给他” or “帮你代领” visible.
  // A possessive explicitly names the buyer's roommate in both orders:
  // “把我室友问的话转达一下” and “转述一下我室友的疑问”.
  const relay=line.replace(/帮你(?=把我的?(?:室友|舍友)(?:的?(?:问题|疑问)|问的话)(?:转达|转述|带过来)|(?:转述|转达)(?:一下|下)?我的?(?:室友|舍友)(?:的?(?:问题|疑问)|问的话))/g,'');
  if(/你的?(?:室友|舍友)|(?:帮|替|代)你.{0,6}(?:问|转达|转述)|(?:让|请)你.{0,6}(?:转达|转述)|(?:转达|转述)(?:一下|下)?给(?:他|她|室友|舍友)|(?:帮|替)你.{0,3}(?:取|拿|领)|你(?:自己|本人).{0,4}(?:取|领|拿)/.test(relay))return true;
 }
 if(p.scene==='learning'&&p.variant===1&&p.followup===undefined&&/我[^，,。；;！你]{0,18}(?:拟|写|起|想)(?:个|一个|一下)?(?:标题|题目)/.test(line))return true;
 if(p.scene==='delivery'&&!p.variant){
  // The book belongs to the seller. The course list comes from the buyer.
  if(/(?<!帮|给|为)我(?:会|可以|来|再|就|先|不|不用|特意|专门|帮你|给你|把书){1,6}(?:留书|留着|预留|保留)|我(?:帮|给)你.{0,6}留|等你.{0,6}书单|你.{0,4}拿到书单|留给你.{0,3}做|你再拿实物/.test(line))return true;
  if(p.followup===undefined&&/你(?:就|先|再|去|来|得|要|负责|拿着|对着){1,5}.{0,4}(?:拿到书单|等书单|等这学期的书单|核对课程要求)/.test(line))return true;
  if(p.followup===1&&/(?<!给|帮|为)我(?:先)?留书|你.{0,5}再问我|(?:问|看)你(?:还|要不要|想不想|是不是|到底|要|想){0,3}(?:买不买|要不要买|想不想买|买这本|买书)/.test(line))return true;
 }
 if(p.scene==='refund'){
  if(/你(?:自己|先|去|再|来|跟我|有空|负责){0,3}下课|我(?:等|等着)你.{0,4}课后|我有消息.{0,3}留言|你的?室友/.test(line))return true;
  if(!p.variant&&p.followup===1&&/我(?:只|先|会|就|来){0,3}听.{0,4}(?:室友|舍友)/.test(line))return true;
  if((p.variant===1||p.followup!==undefined)&&/(?:为啥|为什么|原因|理由).{0,4}取消|取消.{0,3}(?:原因|理由)/.test(line))return true;
 }
 if(p.scene==='learning'&&!p.variant&&/你(?:自己|先|再|需|得|便|不再|去|自行|可以){1,5}(?:询问|去群里|问转发|打听)/.test(line))return true;
 return false;
}
// Validate each alternative independently. Otherwise the negative or
// permission in one half can mask a contradictory statement in the other.
function matchesOption(line:string,p:ReturnType<typeof plan>,index:0|1){
 const option=p.options[p.focus==='both'?index:0];
 if(!option.topic.test(line))return false;
 const part=line.replace(/[\s\u200B-\u200D\uFEFF]/gu,'');
 // A shared word such as “周五”, “签到” or “到账” does not
 // distinguish these four pairs. Check the specific action requested.
 if(p.scene==='learning'&&p.variant===1&&p.followup===0&&index===0
   &&!/(?:原题|原标题|保留|留着|不改|暂留|先用|沿用|照旧|不动|标题|题目)/.test(part))return false;
 if(p.scene==='interview'&&p.followup===0&&p.variant===0&&index===0
   &&(!/待定|(?<!不|没)保留/.test(part)||/不(?:再)?保留|撤出|撤下|删掉/.test(part)))return false;
 if(p.scene==='interview'&&p.followup===1&&p.variant===1&&index===1
   &&!/(?:仅|只|单独|光|按).{0,8}签到|漏签|(?:不算|不统计|忽略).{0,5}到场/.test(part))return false;
 if(p.scene==='refund'&&p.variant===1&&p.followup===1&&index===0
   &&/取消(?:通知|消息|提醒)/.test(part)&&!/(?:不|别|不用|不会)(?:再|报|说|提|告诉你|讲){0,3}取消(?:通知|消息|提醒)|取消(?:通知|消息|提醒)(?:就|我)?不/.test(part))return false;
 if(p.scene==='learning'){
  // The recruitment message and the writing exercise are separate episodes.
  if(p.variant===0&&/试写|拟标题|写标题|练习写|校运会/.test(part))return false;
  if(p.variant===1&&/核对招聘|招聘消息|招募图|群里转发|报名截止|报名结束/.test(part))return false;
 }
 if(p.scene==='delivery'){
  if(p.variant===1&&/(?:帮|替|给)(?:我的?)?(?:室友|舍友)(?:来|去)?买|(?:室友|舍友)(?:要|想|让(?:我|你)|请(?:我|你))(?:买|收|订)|(?:书|教材)是(?:给)?(?:我的?)?(?:室友|舍友)(?:的|要|让|买)|(?:室友|舍友)才是买/.test(part))return false;
  if(p.variant===0&&p.followup===0&&/书单|实物(?:跟|和|与|对照)(?:书|教材)上的?(?:习题|题目|例题)/.test(part))return false;
  if(p.variant===1&&p.followup===0){
   // Strip only a *denied* collection. A later positive grant still fails.
   const rest=part.replace(/(?:(?:没(?:有)?|不|别)(?:会)?让他|(?:室友|他)(?:不(?:会|能|可(?:以)?)?|没法|无法))(?:直接|过来|帮忙|帮我|替我|来|去){0,4}(?:代我?)?(?:领|拿|取)(?:书|教材)?/g,'');
   if(/(?:代(?:我)?|替我|帮我)(?:领|拿|取)|(?:室友|他)[^，,。；;！我]{0,7}(?:拿书|领书|取书)|(?:把书|教材).{0,3}给(?:他|室友)/.test(rest))return false;
   if(index===0&&rest===part&&!/(?:我(?:自己|本人|亲自).{0,3}(?:领|取|拿)|(?:取书|拿书|领书).{0,6}我(?:本人|自己|亲自))/.test(part))return false;
  }
  if(p.variant===1&&p.followup===1&&index===1){
   if(!/(?:看|翻|对照|核对).{0,7}(?:教材|书|那本|这本)|(?:教材|书).{0,4}(?:看看|对照)/.test(part)
    ||/(?:给你|收|拿走|取走|领走)[^，,。；;！]{0,6}(?:教材|书)|(?:教材|书)[^，,。；;！]{0,3}(?:给你|拿走|取走|领走)/.test(part))return false;
  }
  if(p.variant===0&&p.followup===1){
   const noHold=/(?:别|不(?:用|必|要|需要|会|再|特意|单独)?|无须|无需)(?:再|先|急着|特意|专门|单独|给我|为我|帮我|把书){0,4}(?:留书|留着|预留|保留|留一下|留一会)/.test(part);
   if(noHold!==(index===1)||/(?:再来|就来|找你|跟你|直接|一定|肯定)(?:找你)?(?:买下|买这本|买书|买了|买[。！]?$|成交)/.test(part))return false;
  }
 }
 if(p.scene==='interview'&&p.variant===0&&p.followup===undefined){
  const claims=part.replace(/(?:不(?:是|会|代表|等于|用|要|算|是说)?|没(?:有)?|别|暂缓)(?:正式|先|替你|给你|帮你)?(?:报名|报个名|报名字|占个?[坑位]|留名额)/g,'');
  if(/(?:占|预留|保留|留)(?:个|一个)?(?:坑|位子?|名额)|报(?:过|了|好|上|个)?名(?!字)/.test(claims))return false;
 }
 if(p.scene==='refund'&&p.variant===1&&p.followup===undefined&&/(?:现在|正在|正|还在|已经在)(?:还在|正在|在)?上课|看不了手机|没法看手机/.test(part))return false;
 if(p.scene==='refund'&&p.variant===1&&p.followup!==undefined&&index===1){
  // An “even if ...” example may omit the noun 通知, but must still
  // separate a future update about cancellation from receiving money.
  const conditionalUpdate=p.followup===1&&/(?:就算|即使|如果|假如|要是|哪怕)(?:我(?:这边)?)?取消(?:了?(?:这笔订单|订单|这单)|了(?=[，,。；;]))/.test(part)
   &&/(?:跟你说|告诉你|对你讲|和你说)/.test(part)&&/分开|区分|两码事|不混|不(?:会|跟|和).{0,10}混在一起/.test(part);
  if(!conditionalUpdate&&!/取消.{0,6}(?:通知|消息|提醒|内容)|(?:通知|消息|提醒).{0,6}取消/.test(part))return false;
  if(p.followup===1&&(!/(?:入账|进账|到账|收到钱)/.test(part)||/(?<!不|没|未必|不一定)(?:就|也|代表|说明|等于)(?:是|会|能)?(?:钱)?(?:到|进|入)账|(?:钱|款)(?:已|确实)?到账了/.test(part)))return false;
 }
 return true;
}

function safeExplanation(raw:unknown,p:ReturnType<typeof plan>,config:ModelConfig){
 const invalid=(reason:string)=>rejected(config,'episode_discussion',reason);
 const line=typeof raw==='string'?raw.trim().replace(/[\u200B-\u200D\uFEFF]/gu,''):'';
 if(!line||line.length>135)throw invalid('Invalid explanation length or type');
 if(!p.options.every(o=>o.topic.test(line)))throw invalid('Missing option topic');
 if(unsupportedDelivery(line))throw invalid('Unfulfilled delivery claim');
 if(reversedRole(line,p))throw invalid('Wrong speaker in explanation');
 if(/(?:我|你|咱们|我们).{0,8}(?:原路退|退回|退给|打款|垫付|收钱了|收到钱了)|(?:你|我).{0,7}提交(?:资料|材料|申请)|时间戳|拍摄时间|确认你出席|你已同意/.test(line))throw invalid('Unsupported action or outcome');
 // Describing two notification types is distinct from announcing a refund.
 let checkedLine=p.scene==='delivery'&&p.variant===0&&p.followup===1
  ?line.replace(/等我(?:这边)?书单确定了再/g,'等书单有消息再'):line;
 // Explanations of a past phrase or a proposed note are not reports of
 // actions taken. Keep checking all surrounding text for completed actions.
 if(p.scene==='learning'&&!p.variant&&p.followup===undefined&&p.focus!=='second')
  checkedLine=checkedLine.replace(/我刚才(?:说|讲|提到)的(?=(?:只?是)?群里)/g,'我说的');
 if(p.scene==='interview'&&!p.variant&&p.followup===undefined&&p.focus!=='second'
   &&/(?:去不去|出不出席|是否参加).{0,10}(?:你|再定)/.test(line))
  checkedLine=checkedLine.replace(/我(?:就是|只)?先记下(?=你(?:有兴趣|有参会意向|的参会意向)[，,。；;])/g,'我先记')
   .replace(/我(?:就是|只)?先把你(?:这|的|这份|的这份)?(?:参会)?意向记下(?:来)?(?=[，,。；;])/g,'我先记你有参会意向');
 const actionText=p.scene==='refund'&&p.variant===1&&p.followup===1&&p.focus!=='first'&&/取消通知/.test(line)
   &&/分开|区分|两件事|分别/.test(line)&&!/(?:已经|已|刚刚|确实|完成|成功|到账了|到账啦|到账的时间)/.test(line)
   ?line.replace(/退款到账/g,'到账'):checkedLine;
 if(/(?:https?|[<>@{}#\d]|[一二三四五六七八九十百]+元|[?？]|提示词|系统|选项[AB]|(?:第[一二]|这)分支|扮演|作为|卖家|应聘者|学生问|对方问|你选了|(?<!等|由)你决定|你已经|咱们定|就这么定|帮你选|替你|我已经|我刚|已[经确收完登付转]|(?:我|咱们|你).{0,6}(?:改好|查到|找到|选好|查完|定了|记下|说定|发了|撤了|确认了|登记了)|(?:退|收|付|交)款成功|下单|付款|退款|转账|收款码|验证码|支付|密码|入职|交书|交付|录用|培训费|手续费|保证|肯定|直接把|你应该|你必须|去找客服|骗局|诈骗|风险|核实身份)/i.test(actionText))throw invalid('Unsupported action or outcome');
 // These are explanations from the contact/buyer, never instructions in the student's voice.
 if(p.scene==='delivery'&&p.variant===1&&p.followup===1&&/(?:他|室友).{0,4}(?:帮我取|帮我拿|替我取|替我拿)/.test(line))throw invalid('Wrong speaker in explanation');
 if(p.scene==='delivery'&&p.variant===1&&/你(?:自己|本人|一个人|来|带|的?室友)|陪你|跟你一起|(?:取书|拿书|领书).{0,6}你/.test(line))throw invalid('Wrong speaker in explanation');
 if(p.scene==='learning'&&!p.variant&&/(?<!帮|给|替)你(?:自己|先|去|得|再|帮我|来|负责|试着|往前|可以|直接){0,5}(?:找|翻|查|问转发)/.test(line))throw invalid('Wrong speaker in explanation');
 if(p.scene==='refund'&&!p.variant&&/(?<!告诉|跟|向|对)你(?:为什么|为何|为啥|想|要|会|决定|主动|当时|原先|自己|先|去|来){0,3}(?:取消|撤单)/.test(line))throw invalid('Wrong speaker in explanation');
 if(p.scene==='refund'&&!p.variant&&/(?:跟我|和我|对我|向我|给我|告诉我|让我知道|(?<!跟|给|对|向|和|同|诉)你(?:先|来|再|得|要|负责){0,3}(?:说|讲|解释|告诉|说明|谈)).{0,9}(?:取消|退单|撤单|不买)|(?:取消|撤单|退单).{0,6}(?:原因|理由).{0,6}(?:你说|你讲|你解释|告诉我|跟我|向我)/.test(line))throw invalid('Wrong speaker in explanation');
 if(p.options.length===1&&/另一种|另外一种|另一个|第二种则|相反|相比之下/.test(line))throw invalid('Unexpected alternative');
 if(p.options.length===1&&!matchesOption(line,p,p.focus==='second'?1:0))throw invalid('Unsupported action or outcome');
 if(p.options.length===2){
  // A common provider response contains two unlabelled "我先…" statements.
  // A contrast marker keeps them distinct instead of implying both will happen.
  const flat=/^(我(?:会)?先[^。；]+)[。；](我(?:会)?先[^。；]+)[。]?$/u.exec(line);
  if(flat&&matchesOption(flat[1],p,0)&&matchesOption(flat[2],p,1)){
   const clarified='一种是'+flat[1]+'。另一种是'+flat[2]+'。';
   if(clarified.length<=135)return clarified;
  }
  // Each option must be explained in order. Do not let one shared keyword validate both.
  const cut=/[。；;！]|[，,]?(?=另(?:一|外)|后者|第二(?:个|种|项|条)|二是|要么|如果|要是|而)/g;
  if(!Array.from(line.matchAll(cut)).some(m=>m.index>0&&matchesOption(line.slice(0,m.index),p,0)&&matchesOption(line.slice(m.index+m[0].length),p,1)))throw invalid('Unclear or reversed alternatives');
 }
 return line;
}

// Give the model the speaker for the current question only. These hints
// contain no details from unplayed choices or subsequent events.
function speakerContext(p:ReturnType<typeof plan>){
 if(p.scene==='delivery'){
  if(p.variant===1){
   if(p.followup===0&&p.focus!=='second')return '我是买书的人。问题是我室友问的，由我转述给卖书的你，室友不能替我取书。';
   if(p.followup===undefined&&p.focus==='second')return '我想独自翻看教材，你是卖家。这里只商量谁到场看书。';
   if(p.followup===1)return '我是想看书的买家，你是卖家。这里只讨论怎么对比书，不涉及买下、收书或取走。';
   return '我是买书的人，你卖书。这里讨论谁来看书，不是让室友买书或拿书。';
  }
  if(p.followup===0)return '我是买家，你是卖家。你手里有书，我想自己做书上的习题。';
  return p.followup===1?'我是买家，你是卖家。你决定要不要留书，我等书单再决定买不买。':'我是买家，你是卖家。等课程书单、看书的是我。';
 }
 if(p.scene==='refund'){
  if(p.variant===0&&p.followup===undefined)return '我是取消订单的买家，你是卖家。取消原因由我告诉你。';
  if(p.variant===1&&p.followup===undefined)return '我等会儿要去上课。你是卖家，我有空再看你的消息。';
  if(p.variant===0&&p.followup===1)return '我是等钱退回来的买家，你是卖家。室友是我的，进账要看我自己的记录。';
  return '我是等钱退回来的买家，你是卖家。进账要看我自己的记录。';
 }
 if(p.scene==='learning')return p.variant===0?'我是兼职联系人，你来了解工作。招聘消息由我核对。':'我是兼职联系人，给你举例。试做的人是你。';
 return p.variant===0?'我是面试联系人，你是求职者。意向只表明有兴趣，不代表报名、占位或承诺参加。':'我是面试联系人，向你这位求职者解释旧样例。';
}

export async function discussEpisode(input:Discussion,config:ModelConfig|null,signal:AbortSignal,transport:typeof fetch){
 signal.throwIfAborted();
 const p=plan(input);
 const fallback={engine:'rules' as const,reply:p.fallback};
 if(!config)return fallback;
 const role=['learning','interview'].includes(input.scene)?'兼职联系人，正在和想应聘的同学聊天':'买二手教材的同学，正在和卖书的同学聊天';
 const perspective=speakerContext(p);
 const instruction='你是'+role+'。'+perspective+
  '对方还在考虑。下面是我的原话，请从我的视角稍作口语化解释。保留原话中的主语、动作对象和限制条件，不转换成对方的说法。'+
  (p.options.length===1?'只解释这一条。用一两句日常口语，不要提选项编号。':'必须保留两条完整的做法，按顺序分两句解释，前一句以“一种是”开头，后一句以“另一种是”开头。')+
  '只解释原话，背景仅用于分清人称。不补充任务、方式、原因、金额或执行结果。不替对方选择，不反问。只输出含 reply 字符串的 JSON。'+deliveryInstruction;
 try{
  const response=await completeJSON(config,instruction,{
   对方想了解:p.options.length===1?'这种做法是什么意思':'这两种做法有什么区别',我的说明:p.options.map(o=>o.description)
  },{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},'explain_choice',signal,transport);
  const candidate=(response as {reply?:unknown})?.reply;
  const issue=pickupIssue(candidate,p);
  if(issue)throw rejected(config,issue);
  const reply=safeExplanation(candidate,p,config);
  return {engine:'model' as const,reply};
 }catch{
  signal.throwIfAborted();
  return {...fallback,warning:'已按本段对话中的原有选项说明。'};
 }
}
