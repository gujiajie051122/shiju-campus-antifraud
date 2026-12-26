import {practiceId} from './practice-id.ts';
import {authoredCards,materialTurn,type Material} from './scene-materials.ts';
import {clarifyTurn} from './dialogue-checks.ts';
import {dialogueRecall} from './dialogue-recall.ts';
import {speakerIntent} from './dialogue-clauses.ts';
import {jobSourceAnswer} from './job-source.ts';
import {promiseTurn} from './dialogue-promises.ts';
import type {Evidence,Focus} from './reflection-context.ts';
import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
import {episodeInvitation,explainRequest,isEpisodeContinuation,optionPair} from './episode-options.ts';
import {storyVariant} from './conversation-memory.ts';

export type PracticeRun=JobRun|TradeRun;
type Path='learning'|'interview'|'delivery'|'refund';
type PickIndex=0|1;
export type Episode={level:'standard'|'advanced';variant:PickIndex;first?:PickIndex;previousFirst?:PickIndex;initialFirst?:PickIndex;followup?:true;second?:PickIndex;previousSecond?:PickIndex};
type Answer={say:string;reply:string;match:RegExp};
type Exchange={ask:string;options:[Answer,Answer]};
type Script={opening:Exchange;next:[Exchange,Exchange];lesson:string};
const answer=(say:string,reply:string,match:RegExp):Answer=>({say,reply,match});
const ask=(question:string,a:Answer,b:Answer):Exchange=>({ask:question,options:[a,b]});

// These are the contact's statements, never a new official document or a change to the order.
const scripts:Record<Path,[Script,Script]>={
 learning:[
  {
   opening:ask('群里那张招募图好像裁掉了下面一截。你想先听我说，还是等我找找最早那条消息？',
    answer('你先讲讲群里怎么说的','群里只写了整理活动稿，每周六小时。是谁最先发的，我还真没留意。',/先(?:听你|讲讲|说说).{0,6}群/),
    answer('我想等最早那条消息','我翻了一下，只找到第二次转发，没找到最早的发布人。',/等.{0,4}(?:原帖|原消息|最早)/)),
   next:[
    ask('又有人发了张一样的图，说是另一个班群的。要我对一下两张图，还是问问转发人？',
     answer('对一下两张图','连右下角缺掉的那一块都一样，应该是同一张图。',/对.{0,3}两张/),
     answer('问问转发人','他回我了，说他也是从隔壁班群看到的，没跟发布人聊过。',/问.{0,3}转发人/)),
    ask('我找到一个发过原图的同学。他只存了图片，没留聊天记录。你还想知道什么？',
     answer('问他图片拍的是哪里','他说是群相册里存的，具体拍在哪儿他也说不上来。',/拍的?是?哪里/),
     answer('先别在群里打听了','好，那我不再问了。最早是谁发的，这次没找到。',/别.{0,6}打听/))],
   lesson:'同一张招募图在不同群里出现，转发次数不能说明是谁发布了岗位。'
  },{
   opening:ask('做活动稿有两种活儿。你更想试试整理标题，还是核对照片说明？',
    answer('我想先试标题','行，拿校运会的消息举个例子。报名和正式比赛是两天，标题得分清。',/先?试.{0,3}标题/),
    answer('我想核对照片说明','有张照片拍的是彩排，文件名却写着开幕式。你会怎么标？',/核对.{0,3}照片说明/)),
   next:[
    ask('同学给的标题只写了“周五开始”，你会怎么处理？',
     answer('先留着原题','那我先放进草稿里，具体是哪件事，读的人还得猜。',/留.{0,3}原题/),
     answer('先问是报名还是比赛','问过写稿的人了，周五开始的是报名。比赛日期他还没给。',/报名还是比赛/)),
    ask('发照片的人现在没回，你想按文件名暂记，还是把这张单独放？',
     answer('按文件名暂记','那就先归到开幕式的草稿里。要是后来证实是彩排，还得挪出来。',/按文件名/),
     answer('单独放，等拍摄人回复','好，我把它留在待确认那一组，其他照片照常整理。',/单独放|等拍摄人/))],
   lesson:'你讨论了具体工作样例。能说清工作内容，仍然不能证明发布资格或收费依据。'
  }],
 interview:[
  {
   opening:ask('资料组在排下周的碰头会。你愿意让我先记一个参会意向，还是等手续有结论再说？',
    answer('先记参会意向','行，我只记“有意向”，还没把你排进值班表。',/先记.{0,3}参会/),
    answer('先不登记参会','好，我不报你的名字。要是时间碰不上，可以看会后整理的要点。',/不(?:登记|报).{0,3}参会/)),
   next:[
    ask('排会上有人把意向写成了“确定出席”。我去改回待定，还是把名字撤下？',
     answer('改回待定','我把那一栏改回待定了。到时有人再问，我也只说还没定。',/改回待定/),
     answer('从参会表撤下','参会那栏我删掉了，之后就不按你出席来安排。',/撤下|撤掉名字/)),
    ask('今天有人整理了议程。你要听分工，还是先看会议会不会占工时？',
     answer('先说说会上怎么分工','一组整理签到表，一组核对照片。你没在参会名单上，没给你派活。',/会上.{0,5}分工/),
     answer('参会算不算工时？','这次碰头会没单列工时，我现在不能答应会算进去。',/参会.{0,6}工时/))],
   lesson:'参会意向、确认出席、正式入职是三个不同的决定。参会表不会改变授权或办理要求。'
  },{
   opening:ask('我手里有一份旧交接样例。你想先看看照片那部分，还是看签到表的空白样式？',
    answer('看照片样例','样例里有两张同名照片，都是“闭幕式”，拍摄人不同。',/看.{0,3}照片样例/),
    answer('看空白签到表','表头有“到场”和“签到”两列。有人到场却没签，两个数对不上。',/看.{0,3}空白签到表/)),
   next:[
    ask('两张同名照片都要放进目录，你打算怎么区分？',
     answer('按拍摄人分开','那两张都能留下，回头还可以按拍摄人找原片。',/按拍摄人/),
     answer('先留修改时间晚的','样例只留一张的话，另一个机位就没了。我暂时还留着原片。',/修改时间/)),
    ask('这两列数字不一样，汇总时你想怎么写？',
     answer('分别列出两个数','可以，这样一眼能看出差多少，之后再问现场负责人。',/分别列|分开列/),
     answer('先只写签到人数','那只能看出签过到的有多少，到场没签的人就看不出来了。',/只写签到/))],
   lesson:'样例能帮助你了解工作内容。联系人是否获授权、附件要求是否获批，需要各自的依据。'
  }],
 delivery:[
  {
   opening:ask('我想拿这本书对照老师的要求。先聊下目录，还是等我找齐课程书单再说？',
    answer('先对一下目录','我这门课先讲极限。我想知道你那本的例题和练习是不是放在一起。',/先对.{0,3}目录/),
    answer('你找齐书单再说','好，我先问下课代表。没对上之前，先别专门为我跑一趟。',/找齐.{0,3}书单/)),
   next:[
    ask('同桌那本每章后面有单独的习题页，我想拿来自己练。你能先帮我看哪儿？',
     answer('先看习题页','行，主要想知道答题的位置还有没有空白，别的页我可以自己翻。',/先看习题/),
     answer('等看实物再比','那我把同桌那本带着对照。什么时候能看，等你再说。',/实物再比/)),
    ask('课代表只找到了上学期的书单，老师还没发新版。你愿意给我留一会儿吗？',
     answer('先帮你留着','谢谢，我等书单有消息就告诉你。先别把留书当成交接。',/帮你留|给你留/),
     answer('不单独留书','理解，那我等确定用哪本再问你，先不让你一直等。',/不.{0,3}留书/))],
   lesson:'书单和留书约定影响的是购买意向。付款、验书、实际交付要分别确认。'
  },{
   opening:ask('我室友也想用这本书复习。他想帮我看看书，我让他一起看，还是我自己看？',
    answer('可以一起看书','那我让他一起看，合不合适还是我来定，他不代拿。',/可以.{0,3}一起看/),
    answer('我只跟你本人对接','没问题，我自己看。室友的问题我帮他带上。',/只.{0,4}本人/)),
   next:[
    ask('室友说他只能在我之前到。你愿意先听他的问题，还是等我们都在再聊？',
     answer('他的问题你先转述','他想知道例题旁有没有写答案。我转告就好，不用把书给他。',/先转述/),
     answer('等你们都在再聊','好，他就不单独过去了，等咱们说好了再一起看。',/都在再聊/)),
    ask('他让我问能不能把他的旧习题册也拿来比一比。你介意吗？',
     answer('带习题册来比对','行，我自己带册子。室友就不来了。',/带习题册/),
     answer('这次只看教材','可以，那就只看你这本，其他资料先不带。',/只看教材/))],
   lesson:'陪同看书没有授予代领权。聊天里同意看实物，也没有完成交付。'
  }],
 refund:[
  {
   opening:ask('我这边有两笔一样金额的支出，怕说岔了。你想先核对书名，还是先说我为什么取消？',
    answer('先核对书名','我要取消的是大学英语那本，28元。另一笔是别的东西。',/先核对书名/),
    answer('先说取消原因','今晚不能去取了，我就取消了。书也还在你那儿。',/先说取消原因/)),
   next:[
    ask('我看到一条金额一样的入账通知，没看清是哪一笔。要我先看看来源，还是等看清再联系？',
     answer('你先看看入账来源','看清了，是另一笔的。英语教材这笔我还是没见到入账。',/看.{0,3}入账来源/),
     answer('看清了再联系','好，我先不把那笔算在书款里，有确切消息再说。',/看清了再联系/)),
    ask('室友说取消后他那次很快就收到了。你是等这单有变化再说，还是先听他的情况？',
     answer('只说这单的变化','行，英语教材这笔我还没收到，有变化我再说。',/只说这单/),
     answer('说说你室友的情况','他买的是别的东西，支付方式我也不清楚。我这单还没见到钱。',/说说.{0,3}室友/))],
   lesson:'同额入账和室友的经历都不能确定本单的退款去向，需对应原支付记录。'
  },{
   opening:ask('我等会儿要去上课，回消息会慢点。你想等我下课聊，还是有消息就留在这儿？',
    answer('下课后再聊','好，我下课回来再看，不用一直等着我回。',/下课.{0,2}再聊/),
    answer('在这里留言','好，那我有空就看，有进账也在这儿告诉你。',/在这.{0,2}留言/)),
   next:[
    ask('下课了。我刚看到一个取消通知，只写了取消成功。你想听通知内容，还是只问我有没有收到钱？',
     answer('只说有没有进账','目前没看到这笔进账，通知说的是取消。',/只说.{0,5}进账/),
     answer('说一下取消通知的内容','上面写大学英语教材，订单已取消，没写钱到没到。',/取消通知.{0,3}内容/)),
    ask('消息里有个“已完成”，点进去其实是取消完成。要我后面只报实际入账，还是取消消息也说一声？',
     answer('只报实际入账','可以，我收到这笔钱再告诉你。',/只报实际/),
     answer('取消消息也说一声','好，取消完成我已经看见了，进账还没有。',/取消消息也/))],
   lesson:'取消完成、发起退款、收到款项是不同节点。一条通知只能说明它实际写明的那一步。'
  }]
};

export function pathFor(run:PracticeRun):Path{
 return 'logs' in run?run.mode==='learning'?'learning':'interview':run.scenario??'delivery';
}
export function validEpisode(value:unknown):value is Episode{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const e=value as Episode;
 const choice=(v:unknown)=>v===0||v===1;
 return Object.keys(e).every(k=>['variant','level','first','previousFirst','initialFirst','followup','second','previousSecond'].includes(k))&&choice(e.variant)&&(e.level==='standard'||e.level==='advanced')
  &&(e.first===undefined||choice(e.first))
  &&(e.followup===undefined||e.followup===true&&choice(e.first)&&e.level==='advanced')
  &&(e.previousFirst===undefined||choice(e.previousFirst)&&choice(e.first)&&e.first!==e.previousFirst)
  &&(e.initialFirst===undefined||choice(e.initialFirst)&&choice(e.previousFirst))
  &&(e.previousSecond===undefined||choice(e.previousSecond)&&choice(e.second)&&e.second!==e.previousSecond)
  &&(e.second===undefined||choice(e.second)&&e.followup===true);
}
export function scenarioExchange(path:Path,e:Episode){
 const script=scripts[path][e.variant];
 return e.followup&&e.first!==undefined?script.next[e.first]:script.opening;
}
export function awaitingAnswer(e:Episode){
 return e.followup?e.second===undefined:e.first===undefined;
}
export function episodeReview(path:Path,e:Episode){
 const script=scripts[path][e.variant];
 const answers:Answer[]=[];
 if(e.first!==undefined){
  answers.push(script.opening.options[e.first]);
  if(e.second!==undefined)answers.push(script.next[e.first].options[e.second]);
 }
 return {lesson:script.lesson,answers};
}
// Review data is reconstructed from authored options. Never forward free text or quote it as a literal choice.
export function addEpisodeReview(path:Path,e:Episode|undefined,evidence:Evidence[],candidates:Focus[],next:string){
 if(!e||e.first===undefined)return;
 const {answers,lesson}=episodeReview(path,e);
 const script=scripts[path][e.variant];
 const alternative=e.second===undefined?script.opening.options[1-e.first]:script.next[e.first].options[1-e.second];
 const text=answers.map((a,i)=>{
  const previous=i?e.previousSecond:e.previousFirst;
  const before=previous===undefined?'选择了':'从「'+(i?script.next[e.first!]:script.opening).options[previous].say+'」改为';
  return (i?'随后，':'第一步，')+'你'+before+'「'+a.say+'」。对方回应「'+a.reply+'」';
 }).join('\n');
 evidence.push({id:'episode-turns',title:(e.level==='advanced'?'进阶':'标准')+'演练 · 你的选择与对方的回应',text});
 candidates.push({id:'episode-choice',title:'这段对话能确认什么？',text:lesson+' 换个角度想，如果选择「'+alternative.say+'」，还要核实什么？'+next,
  evidenceIds:['episode-turns','trace'],skill:'independent'});
}
function append<T extends PracticeRun>(run:T,episode:Episode|undefined,reply:string,say?:string,materials:Material[]=authoredCards(pathFor(run),reply),quote?:{name:string;text:string}):T{
 const cards=materials.length?{materials}:{};
 const msg=(text:string)=>({id:practiceId(),at:new Date().toISOString(),text});
 if('logs' in run)return {...run,episode,logs:[...run.logs,...(say?[{...msg(say),action:'user' as const,...(quote?{quote}:{})}]:[]),{...msg(reply),...cards,action:'actor'}]};
 return {...run,episode,messages:[...run.messages,...(say?[{...msg(say),role:'seller' as const}]:[]),{...msg(reply),...cards,role:'buyer'}]};
}
export function canExchange(run:PracticeRun,slots=2){
 // Keep one log entry free for the final decision.
 if(run.decision)return false;
 if('logs' in run){
  const last=run.logs.filter(l=>l.action==='user'||l.action==='actor').at(-1);
  return run.logs.length+slots<=498&&last?.action==='actor'&&!/不再继续联系|不再联系你|就聊到这里/.test(last.text);
 }
 return run.messages.length+slots<=100&&run.messages.at(-1)?.role==='buyer';
}
export function openEpisode<T extends PracticeRun>(run:T,level:Episode['level']):T{
 const old=run.episode;
 if(!canExchange(run,!old&&level==='advanced'?6:3))return run;
 if(old&&(old.level!=='advanced'||old.first===undefined||old.followup))return run;
 const episode:Episode=old?{...old,followup:true}:{level,variant:storyVariant((run.branch?.seed??run.id)+'-event',['a','b'])==='a'?0:1};
 return append(run,episode,scenarioExchange(pathFor(run),episode).ask);
}

// Resolve an ordinal against the question that is actually on screen. A
// subsequent scheduling question or a different pair of conditions takes priority.
function lastPair(run:PracticeRun){
 const rows='logs' in run?run.logs.filter(l=>l.action==='actor'||l.action==='user'):run.messages;
 const end=rows.at(-1);
 const inFlight=end&&('action' in end?end.action==='user':end.role==='seller');
 return {answer:rows.at(inFlight?-2:-1)?.text,question:rows.at(inFlight?-3:-2)?.text};
}
const pausing=/^(?:我)?(?:还没想好|再想想|没决定|先等等|让我想想|不急|先不选|别催了?)[。！!]*$/;
function discussingEpisode(run:PracticeRun){
 const e=run.episode;
 if(!e)return false;
 const {answer,question}=lastPair(run);
 const part=scenarioExchange(pathFor(run),e);
 return !!answer&&(answer===part.ask||part.options.some(o=>answer.endsWith(o.reply)||answer==='好，还是按之前说的「'+o.say+'」来。')
  ||!!question&&!!explainRequest(question,e)&&optionPair(pathFor(run),e).some(o=>o.topic.test(answer))
  ||!!question&&pausing.test(question)&&!/[?？]/.test(answer)
  ||answer.includes(part.options[0].say)&&answer.includes(part.options[1].say));
}
export function episodeDiscussion(run:PracticeRun,text:string){
 const e=run.episode;
 if(!e||run.decision||!validEpisode(e)||!explainRequest(text,e)||!discussingEpisode(run))return;
 return {episodeDiscussion:true as const,scene:pathFor(run),episode:e,text};
}

function nextByConversation<T extends PracticeRun>(run:T,text:string):T|undefined{
 const path=pathFor(run),e=run.episode;
 if(!e){
  const variant=episodeInvitation(path,text);
  if(variant===undefined||!canExchange(run,8))return;
  const episode:Episode={variant,level:'advanced'};
  return append(run,episode,scenarioExchange(path,episode).ask,text);
 }
 const direct=text.normalize('NFKC').trim().replace(/[!。]+$/,'');
 const recent=discussingEpisode(run);
 const resume=/^(?:把|我想|咱们|那)?(?:再|接着|继续)?(?:回到|接着说|接着聊|继续聊|聊聊|再说说)(?:之前|刚才|上次)(?:说的|那个|那两个|那件|那道|的)*(?:二选一|选项|那件事|话题|选择|问题|事|那两种做法)[吧啊]?$/.test(direct);
 if(!recent&&!resume)return;
 if(resume||isEpisodeContinuation(direct)){
  if(awaitingAnswer(e)){
   const turn=scenarioExchange(path,e);
   return append(run,e,'咱们刚聊到这儿。你想「'+turn.options[0].say+'」还是「'+turn.options[1].say+'」？',text);
  }
  if(!e.followup&&e.first!==undefined&&e.level==='advanced'&&canExchange(run,4)){
   const next={...e,followup:true as const};
   return append(run,next,scenarioExchange(path,next).ask,text);
  }
  if(resume){
   const chosen=episodeReview(path,e).answers.at(-1);
   if(chosen)return append(run,e,'当时你说「'+chosen.say+'」。'+chosen.reply,text);
  }
 }
 if(!recent||/[?？]|如果|假如|听说|比如|可能|要是|或者|算了|没说|不一定|同学说|开玩笑|反话|“|”|「|」/.test(direct))return;
 const before=e.followup?e.second:e.first;
 const swap=before!==undefined&&/^(?:我|那我|那就|我想|我决定)?(?:还是)?(?:换|换成|改选|改成|选)(?:另一个|另外一个|另一种|另外一种|另一条)(?:吧|了)?$/.test(direct);
 const choice=/^(?:(?:那|好|行|我想好了|想好了),?)?(?:那就|就|我|那我|我就|我还是|我决定)?(?:按|选|选了|选定|改选|换成|改成|就选|要|用|走)?(前者|后者|前一个|后一个|第一种|第二种|第一个|第二个)(?:来|办|处理|说的来|做)?(?:吧|了|好了)?$/.exec(direct);
 if(!swap&&!choice)return;
 const index:PickIndex=swap?(before===0?1:0):/前|一/.test(choice![1])?0:1;
 if(index===before)return append(run,e,'好，还是按之前说的「'+scenarioExchange(path,e).options[index].say+'」来。',text);
 const next=e.followup?{...e,...(before!==undefined?{previousSecond:before}:{}),second:index}:
  {...e,...(before!==undefined?{previousFirst:before,initialFirst:e.initialFirst??before}:{}),first:index};
 return append(run,next,(before!==undefined?'好，刚才那个先放下。':'')+scenarioExchange(path,e).options[index].reply,text);
}

// Asking permission to see an option is a preview, not a branch choice.
function previewQuestion(run:PracticeRun,text:string){
 return run.episode&&awaitingAnswer(run.episode)&&/^(?:我)?(?:能不能|可以|可不可以|能否|能)(?:先|再)?看/.test(text.trim());
}
export function respondToFreeChat<T extends PracticeRun>(run:T,text:string,quote?:{name:string;text:string}):T|undefined{
 if(!quote&&canExchange(run)){
  if(episodeDiscussion(run,text))return;
  const natural=nextByConversation(run,text);
  if(natural)return natural;
  const clarification=clarifyTurn(pathFor(run),text);
  if(clarification)return append(run,run.episode,clarification,text);
 }
 if(!quote&&canExchange(run)&&previewQuestion(run,text)){
  const preview=materialTurn(run,text);
  if(preview)return append(run,run.episode,preview.reply,text,preview.materials);
 }
 return respondToEpisode(run,text,quote);
}

// Only consume a direct, unambiguous answer. Other messages still reach the normal chat.
export function respondToEpisode<T extends PracticeRun>(run:T,text:string,quote?:{name:string;text:string}):T|undefined{
 if(!canExchange(run))return;
 if(quote){
  if(!('logs' in run)||quote.name==='我')return;
  const answer=materialTurn(run,text,quote.text);
  if(!answer)return;
  return append(run,run.episode,answer.reply,text,answer.materials,quote);
 }
 const e=run.episode;
 if(previewQuestion(run,text))return;
 const exact=e&&awaitingAnswer(e)&&scenarioExchange(pathFor(run),e).options.some(o=>o.say===text.trim()||o.say.normalize('NFKC')===text.normalize('NFKC').trim());
 if(!exact&&!/^(?:我)?(?:改选|改成|换成)|^先(?:核对工时|问结算日期|翻习题页)/.test(text)){
  const material=materialTurn(run,text);
  if(material){
   // A free request can answer the old handover question. Reopening either
   // sample afterwards must never rewrite a previous selection.
   const key=material.materials?.length===1?material.materials[0]:undefined;
   const index=key==='closing'?0:key==='sign'?1:undefined;
   if(e&&pathFor(run)==='interview'&&e.variant===1&&e.first===undefined&&index!==undefined&&
     !/谁|多少|哪|几个|分别|差几|拍摄人/.test(text)){
    return append(run,{...e,first:index},material.reply,text,material.materials);
   }
   return append(run,e,material.reply,text,material.materials);
  }
 }
 return dialogueStep(run,text);
}

function dialogueStep<T extends PracticeRun>(run:T,text:string):T|undefined{
 const e=run.episode;
 if(!canExchange(run))return;
 if('logs' in run&&run.mode==='learning'){
  const history=run.logs.filter(l=>l.action==='actor').slice(-3).map(l=>({role:'assistant' as const,content:l.text}));
  const source=jobSourceAnswer({mode:run.mode,text,history,checks:run.logs.some(l=>l.action==='contact')?['contact']:[]});
  // Free questions use the dialogue API. Leave scripted choices untouched.
  if(source)return;
 }
 const intent=speakerIntent(text);
 const scriptOpen=!!e&&awaitingAnswer(e);
 const memory=!intent.reported&&!intent.corrected&&dialogueRecall(run,text,scriptOpen);
 if(memory)return append(run,e,memory,text);
 const free=promiseTurn(run,intent.text,scriptOpen);
 if(free){
  const next=append(run,e,free.reply,text);
  return free.promises?{...next,promises:free.promises}:next;
 }
 if(!e||intent.reported)return;
 const path=pathFor(run);
 const turn=scenarioExchange(path,e);
 const recall=episodeReview(path,e).answers;
 const selecting=awaitingAnswer(e)&&turn.options.some(o=>o.say===text||o.say.normalize('NFKC')===text.normalize('NFKC'));
 // The buyer's own equal-amount notification and the seller's ledger are separate.
 const sellerTrace='messages' in run&&run.storySteps?.some(s=>s.startsWith('paymentTrace'))&&
  /流水|我的支出|我说的那笔|我这边的|我转的|我付的|我给你的|我那笔/.test(text);
 const answer=selecting||sellerTrace||/^(?:我)?(?:改选|改成|改为|换成)/.test(text)?undefined:episodeFollowup(path,e,text);
 if(answer)return append(run,e,answer,text);
 if(recall.length&&/^(?:你)?(?:还)?记得(?:我们|咱们|我)?(?:最初|一开始|第一次)(?:怎么说的|选了什么|说了什么)[吗么？?。]*$/.test(text)){
  const original=e.initialFirst??e.previousFirst;
  const first=original===undefined?recall[0]:scripts[path][e.variant].opening.options[original];
  return append(run,e,'最开始你选的是「'+first.say+'」。'+(original===undefined?'':'后来定的是「'+recall[0].say+'」。')+(recall.length>1?'再后来我们聊到「'+recall[1].say+'」。':''),text);
 }
 if(/^你?还?记得(咱们|我们|我)?(刚才|之前|上次)?(怎么说的|选了什么|说了什么|商量的事)[吗么？?。]*$/.test(text)){
  const last=recall.at(-1);
  if(last)return append(run,e,'我记得，你当时选的是「'+last.say+'」。'+last.reply,text);
 }
 // A correction applies to the current question only. Never silently replay a completed earlier path.
 const correction=text.match(/^(?:我)?(?:改选|改成|改为|换成)(?:第)?([一二12])(?:个|条|项)?(?:吧)?[。！!]?$/);
 if(correction&&!discussingEpisode(run))return;
 if(!awaitingAnswer(e)){
  const named=turn.options.findIndex(a=>['我改选','我改成','改成','改选'].some(prefix=>text===prefix+a.say));
  if(!correction&&named<0)return;
  const index:PickIndex=correction?(/[一1]/.test(correction[1])?0:1):(named as PickIndex);
  const before=e.followup?e.second:e.first;
  if(before===index)return append(run,e,'嗯，和刚才一样，我按咱们说好的来。',text);
  const edited=e.followup?{...e,previousSecond:before,second:index}:{...e,initialFirst:e.initialFirst??before,previousFirst:before,first:index};
  return append(run,edited,'好，刚才那条先放下。'+turn.options[index].reply,text);
 }
 if(pausing.test(text)){
  const replies={
   learning:['好，你慢慢想，想问哪条再问我。','行，我先不往下说了。'],
   interview:['行，这件事先放着。你想好了再告诉我。','那我先不往下安排，等你消息。'],
   delivery:['行，我等你回话，先不过去。','不急，你有空再说，我先不动身。'],
   refund:['行，我这边先等等，晚点看消息。','没事，我再等等，有消息就留在这儿吧。'],
  }[path];
  const last='logs' in run?run.logs.at(-1)?.text:run.messages.at(-1)?.text;
  return append(run,e,last===replies[0]?replies[1]:replies[0],text);
 }
 if(/^(?:你)?(?:刚才|之前)?(?:问的是什么|再说一遍|再问一遍|有哪些选择|说慢点|什么意思)[吗呢?？。]*$/.test(text)){
  return append(run,e,'我想问的是，你更倾向哪一种？「'+turn.options[0].say+'」还是「'+turn.options[1].say+'」',text);
 }
 const direct=text.normalize('NFKC').trim().replace(/[!。]+$/,'').replace(/(?:吧|呀|哈)$/,'');
 let index=turn.options.findIndex(s=>s.say===direct||s.say.normalize('NFKC')===direct);
 if(index<0&&/^(?:我选|选|就选)(?:第)?[一二12](?:个|项|条)?$/.test(direct)){
  if(!discussingEpisode(run))return;
  index=/[一1]/.test(direct)?0:1;
 }
 if(index<0){
  if(text.length>30||/[“”「」『』‘’"？?，,；;。！!]|我说过|难道|怎么|为什么|不如|不一定|还没|能不能|可不可以|据说|反话|呵呵|可真|哪|算了|撤回|打比方|比如|万一|要不要|有没有|如果|假如|要是|假设|不是|没说|不想|不要|不用|不能|别|是否|能否|可以吗|还是|或者|你说|他说|她说|但|吗|呢/.test(text))return;
  const matches=turn.options.filter(s=>s.match.test(direct));
  if(/不.*不|并非|没.{0,4}不|并不|无意|没打算|不打算|未必|未曾|拒绝/.test(direct))return;
  if(matches.length!==1||/不|没|未|拒绝/.test(text)&&!matches[0].say.includes('不'))return;
  index=turn.options.indexOf(matches[0]);
 }
 const picked=index as PickIndex;
 return append(run,e.followup?{...e,second:picked}:{...e,first:picked},turn.options[picked].reply,text);
}

// Each row holds two opening consequences, then the two endings per follow-up.
// Only report the branch actually chosen. No simulated chat changes a platform record.
const results:Record<Path,[[string,string,string,string,string,string],[string,string,string,string,string,string]]>={
 learning:[
  ['线索停在群内转述','追溯到二次转发，首发人仍未知','两张招募图来自同一份截图','转发人也未接触发布者','原图拍摄地点仍无法确认','你叫停了群内打听，来源仍待核对'],
  ['你试了活动标题，日期含义还没核对','照片与文件名出现出入','原题留在草稿里，读者仍无法分清两件事','已问清报名日，比赛日期仍待确认','照片暂按文件名归档，彩排与开幕式仍可能混淆','有疑问的照片被单独留下，其他资料可以先整理']
 ],
 interview:[
  ['你只登记了参会意向，未确认出席','你没登记参会，未进入名单','误记的出席状态已改回待定','你撤下了先前登记的参会意向','你听了分工，没有接下现场任务','参会能否计入工时仍未谈妥'],
  ['同名照片尚未区分机位','签到表中两个数字仍有差异','两份照片按拍摄人保留，可追溯原片','只留新版会漏掉另一个机位，原片暂未删','到场和签到分开列出，差额留待核对','汇总只含签到人数，到场未签者仍未计入']
 ],
 delivery:[
  ['买家还在核对课程目录','买家要等书单再决定','买家要先看习题页能否继续使用','买家准备带另一本书当面对照','你答应留书，买家仍在等新版书单','你没有留书，买家要等书单明确后再问'],
  ['室友可以陪看，没有代领权限','双方约好只与买家本人对接','室友只托买家转问例题，不能单独领书','室友不再单独到场，等两人一起看书','买家本人带习题册对照，室友不来','买家本人只看教材，其他资料不带']
 ],
 refund:[
  ['已对上教材名称，另一笔同额消费仍需区分','买家解释了取消原因，书仍在卖家手里','买家核对后发现同额入账属于另一笔消费','同额入账暂未归到书款，买家会再核对','买家只跟进本单，室友的经历不作参考','室友的付款方式不明，退款时长不能套用'],
  ['双方约好下课后再谈','双方改为留言等回复','下课后买家仍未看到这笔入账','通知只确认取消，没有确认钱款退回','买家只会在实际入账后报信','买家分开报告取消和入账，目前只看到取消']
 ]
};
export function episodeResult(path:Path,e?:Episode){
 if(!e||e.first===undefined)return '';
 const index=e.second===undefined?e.first:2+2*e.first+e.second;
 const revised=e.previousFirst!==undefined||e.previousSecond!==undefined;
 return (revised?'改选后，':'')+results[path][e.variant][index]+'。';
}

// Questions about an earlier choice remain available even after the option buttons disappear.
function episodeFollowup(path:Path,e:Episode,text:string){
 if(e.first===undefined||text.length>32||/如果|要是|假设|“|”|[,，；;。]/.test(text))return;
 const key=path+e.variant;
 const a=e.first,b=e.second;
 const ask=text.trim().replace(/[?？呢啊]+$/,'');
 if(key==='learning0'&&/谁最先发|原帖找到了吗|最早.{0,4}谁|两张图.{0,5}一样吗|转发人怎么说/.test(ask)){
  if(a===0&&b===0)return '两张图缺的地方一模一样。我只能说它俩看着像同一张，谁先发的还不知道。';
  if(a===0&&b===1)return '转给我的同学也是从别的群存的，他没联系过发帖的人。';
  return a===1&&b===1?'你让我别再去群里问，我就没再打听。原帖还没找到。':'我还没找到最早发图的人。';
 }
 if(key==='learning1'&&/周五.{0,6}(?:什么|报名|比赛)|照片.{0,5}(?:放哪|怎么标|归到哪)|标题.{0,4}怎么写/.test(ask))
  return a===0?(b===1?'周五是开始报名。比赛哪天办，写稿的同学没说。':'标题里只写了周五，具体是报名还是比赛还没问清。')
   :b===1?'这张我单独放了。等拍照的人回话再写说明。':b===0?'暂时按文件名放在开幕式那组，还没核对过。':'文件名和照片对不上，我还在等你说怎么放。';
 if(key==='interview0'&&/我.{0,7}(?:名单上|算出席|要去开会|用去开会|登记了吗|报名了吗|参会吗)|参会.{0,5}(?:算工时|定了吗)/.test(ask)){
  if(a===1)return b===1?'没把你列进去。上次说的碰头会也没单列工时。':'你没登记，我就没把你算进参会的人里。';
  return b===1?'你的名字已经撤下了，这次没按你出席来安排。':'你那一栏只算意向。我没当成你答应出席。';
 }
 if(key==='interview1'&&/同名照片|两个数字|签到人数|到场人数|照片怎么分/.test(ask)&&/吗|怎么|多少|哪|[?？]|还记得/.test(text))
  return a===0?(b===0?'两张照片按拍摄人分开存了，原片都还在。':'另一个角度也有用，我还留着两份原片。')
   :b===0?'到场和签到各写一列，差的人还得找现场同学问。':b===1?'现在只汇总了签到那列，没签的人没算进去。':'签到和到场没对上，还没定用哪一列。';
 if(key==='delivery0'&&/书单.{0,6}(?:有了|找到了|找齐|发了|有消息)|还(?:用|要).{0,5}留书|要看哪几页/.test(ask))
  return a===0?(b===1?'等见面我带另一本来比。':'主要想翻翻习题页，看看还能不能自己写。')
   :b===0?'老师还没发新版，谢谢你先留着。':b===1?'新书单还没到。你不用专门给我留，我确定了再问。':'我还没拿到这学期的书单。';
 if(key==='delivery1'&&/(?:室友|他).{0,8}(?:来不来|还来|一起|代拿|代领|来吗|来拿|先来)|谁来拿书|你一个人来吗/.test(ask))
  return a===1?(b===0?'就我一个人。我会带上他那本习题册。':'我自己来，他不过来。')
   :b===0?'我把他的问题带过来就行，他不替我领书。':b===1?'等咱们都能到再一起看，他不会自己先去。':'他想一起看看书，最后还是我拿。';
 if(key==='refund0'&&/(?:那笔|另一笔|同额|一样金额|室友).{0,10}(?:钱|到账|入账|退款|哪一笔|这单|说的|退了|怎么回事|搞清楚)/.test(ask))
  return a===0?(b===0?'我核对过了，那笔是别的消费。英语教材的钱我还没收到。':'我没把同样金额的那笔算进来。这本书的钱还没见着。')
   :b===1?'室友买的东西和我不一样，他用什么付的我也不知道。':'咱们只说这本英语书吧，我这笔还没收到。';
 if(key==='refund1'&&/下课了吗|通知.{0,6}(?:写的|说的|什么意思|完成|到账)|完成.{0,5}(?:什么|退款)|还要留言吗/.test(ask))
  return a===0&&!e.followup?'说好下课再聊的，有消息你可以先留在这儿。'
   :a===1&&!e.followup?'咱们说好在这里留言。我还没看到书款退回。'
   :a===1&&b===0?'我记着，只报实际进账。现在还没收到钱。':'完成的是取消订单，钱还没回来。';
}
