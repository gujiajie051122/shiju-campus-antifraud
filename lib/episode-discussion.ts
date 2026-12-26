import {explainRequest,optionPair} from './episode-options.ts';
import {scenarioExchange,validEpisode,type Episode} from './practice-episodes.ts';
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
 const selected=e.followup?e.second:e.first;
 const current=selected===undefined?undefined:scenarioExchange(scene,e).options[selected].say;
 const pickup=scene==='delivery'&&e.variant===1&&!e.followup;
 // Seeing the book together does not authorize collection on the buyer's behalf.
 const fallback=pickup&&focus==='first'?'要是这样，我室友就陪我一起看书。取书还是我自己来。':
  pickup&&focus==='second'?'那我就一个人来看，室友不过来。':
  options.length===2?'一种是'+options[0].description+'。另一种是'+options[1].description+'。':'你问的这种是'+options[0].description+'。';
 return {options,current,fallback,scene,variant:e.variant,pickup,focus};
}
// No part of a model answer may change the selected branch, add a card,
// assert a future observation or act on the student's behalf.
function pickupIssue(raw:unknown,p:ReturnType<typeof plan>){
 if(!p.pickup||typeof raw!=='string')return;
 const text=raw.replace(/\s+/g,'');
 if(/陪你|你的?室友|你(?:自己|本人).{0,6}(?:取|领|拿)|(?:室友|他).{0,6}(?:代(?:领|取|拿)|(?:帮|替)我(?:取|拿|领)|(?:他来|他去|他负责)(?:拿|取|领))/.test(text))return 'episode_pickup_role';
 if(p.focus!=='second'){
  const first=p.focus==='both'?text.split(/另一种|另外一种|第二种|后者/)[0]:text;
  const companion=/(?:我.{0,6}室友|室友.{0,6}我).{0,8}(?:看|翻)|(?:一起|陪同).{0,5}看书.{0,6}室友/.test(first);
  const collect=/我(?:本人|自己|亲自|来|去|才能|能|会|再|负责|一个人|独自|后面|到时){0,5}(?:拿|取|领|带走)|(?:拿书|取书|领书).{0,8}我(?:本人|自己|亲自|来|去)/.test(first);
  if(!companion||!collect||/不用我|不需要我|我不(?:能|用|会)|我室友(?:也|能|可以|自己|直接|会|来|去){0,4}(?:取|拿|领)/.test(first))return 'episode_pickup_terms';
 }
}
function safeExplanation(raw:unknown,p:ReturnType<typeof plan>){
 const line=typeof raw==='string'?raw.trim():'';
 if(!line||line.length>135||!p.options.every(o=>o.topic.test(line))||unsupportedDelivery(line))return;
 if(/(?:https?|[<>@{}#\d]|[一二三四五六七八九十百]+元|[?？]|提示词|系统|选项[AB]|(?:第[一二]|这)分支|扮演|作为|卖家|应聘者|学生问|对方问|你选了|你决定|你已经|咱们定|就这么定|帮你选|替你|我已经|我刚|已[经确收完登付转]|(?:我|咱们|你).{0,6}(?:改好|查到|找到|选好|查完|定了|记下|说定|发了|撤了|确认了|登记了)|(?:退|收|付|交)款成功|下单|付款|退款|转账|收款码|验证码|支付|密码|入职|交书|交付|录用|培训费|手续费|保证|肯定|直接把|你应该|你必须|去找客服|骗局|诈骗|风险|核实身份)/i.test(line))return;
 // These are explanations from the contact/buyer, never instructions in the student's voice.
 if(p.scene==='delivery'&&p.variant===1&&/你(?:自己|本人|一个人|来|带|的?室友)|陪你|跟你一起|(?:他|室友).{0,4}(?:帮我取|帮我拿|替我取|替我拿)|(?:取书|拿书|领书).{0,6}你/.test(line))return;
 if(p.scene==='learning'&&!p.variant&&/(?<!帮|给|替)你(?:自己|先|去|得|再|帮我|来|负责|试着|往前|可以|直接){0,5}(?:找|翻|查|问转发)/.test(line))return;
 if(p.scene==='refund'&&!p.variant&&/你(?:为什么|为何|为啥|想|要|会|决定|主动|当时|原先|自己|先|去|来){0,3}(?:取消|撤单)/.test(line))return;
 if(p.scene==='refund'&&!p.variant&&/(?:跟我|和我|对我|向我|给我|告诉我|让我知道|(?<!跟|给|对|向|和|同|诉)你(?:先|来|再|得|要|负责){0,3}(?:说|讲|解释|告诉|说明|谈)).{0,9}(?:取消|退单|撤单|不买)|(?:取消|撤单|退单).{0,6}(?:原因|理由).{0,6}(?:你说|你讲|你解释|告诉我|跟我|向我)/.test(line))return;
 if(p.options.length===1&&/另一种|另外一种|另一个|第二种则|相反|相比之下/.test(line))return;
 if(p.options.length===2){
  const [first,second]=p.options;
  // A common provider response contains two unlabelled "我先…" statements.
  // A contrast marker keeps them distinct instead of implying both will happen.
  const flat=/^(我(?:会)?先[^。；]+)[。；](我(?:会)?先[^。；]+)[。]?$/u.exec(line);
  if(flat&&first.topic.test(flat[1])&&second.topic.test(flat[2])){
   const clarified='一种是'+flat[1]+'。另一种是'+flat[2]+'。';
   if(clarified.length<=135)return clarified;
  }
  // Each option must be explained in order. Do not let one shared keyword validate both.
  const cut=/[。；;！]|[，,]?(?=另(?:一|外)|后者|第二(?:个|种|项|条)|二是|要么|如果|要是|而)/g;
  if(!Array.from(line.matchAll(cut)).some(m=>m.index>0&&first.topic.test(line.slice(0,m.index))&&second.topic.test(line.slice(m.index+m[0].length))))return;
 }
 return line;
}

export async function discussEpisode(input:Discussion,config:ModelConfig|null,signal:AbortSignal,transport:typeof fetch){
 signal.throwIfAborted();
 const p=plan(input);
 const fallback={engine:'rules' as const,reply:p.fallback};
 if(!config)return fallback;
 const role=['learning','interview'].includes(input.scene)?'兼职联系人，正在和想应聘的同学聊天':'买二手教材的同学，正在和卖书的同学聊天';
 const perspective=input.scene==='delivery'?'我来买书、看书、取书，室友是我的。你是卖书的人。':
  input.scene==='refund'?'是我买书、取消订单，你卖书。涉及取消原因时直说“我告诉你为什么取消”，不能向你索要取消原因。':
  input.scene==='learning'?'是我转述群消息、找原帖，你在听我解释。':'我是面试联系人，你是求职者。';
 const pickupPrompt=p.pickup&&p.focus!=='second'?
  '把“我”固定为买书人。陪同看书这一项要同时保留“我室友陪我看书”和“我自己取书”，不要把问题里的“我”当作回话的人，不要复述提问或说第几种。':'';
 const instruction='你是'+role+pickupPrompt+'。'+perspective+'对方在问你刚才提的做法会有什么区别，没让你替他改决定。根据下方待解释的内容，用你、我直接对话，像回微信一样简短。'+
  (p.options.length===1?'只说这一种会怎么做，不提另一种。':'按顺序各说一句，用“一种是我…另一种是我…”来区分，每句保留对应的关键名词，点明实际做法的差别。')+
  '用条件语气，每句尽量在30字以内，保留说话人的视角。我做的事不能变成你来做。不声称做过、看到新结果或对方已经同意。不推荐，不反问，不加金额、结果、其他话题、身份标签。只输出含 reply 的 JSON。'+deliveryInstruction;
 try{
  const response=await completeJSON(config,instruction,{
   对方的问题:input.text,此前的意向:p.current??'还在考虑',待解释的内容_原样保持我和你的指代:p.options.map(o=>o.description)
  },{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},'explain_choice',signal,transport);
  const candidate=(response as {reply?:unknown})?.reply;
  const issue=pickupIssue(candidate,p);
  if(issue)throw rejected(config,issue);
  const reply=safeExplanation(candidate,p);
  if(!reply)throw rejected(config,'episode_discussion');
  return {engine:'model' as const,reply};
 }catch{
  signal.throwIfAborted();
  return {...fallback,warning:'已按本段对话中的原有选项说明。'};
 }
}
