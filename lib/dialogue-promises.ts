import {speakerIntent} from './dialogue-clauses.ts';
import {continuation,threads,summary,validProgress,type Progress} from './dialogue-continuation.ts';
import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
import type {Evidence,Focus} from './reflection-context.ts';

type Scene='learning'|'interview'|'delivery'|'refund';
type Rule={scene:Scene;label:string;match:RegExp;topic:RegExp;accept:string;remind:string;reason:string;release:string};
const rules={
 source:{scene:'learning',label:'先查岗位出处',topic:/出处|来源|岗位目录|原帖|发布人/,
  match:/^(?:我)?(?:得|要|想|决定|打算)?先(?:自己|去|独立)?(?:查|核实|核对|确认|找)(?:一下|清楚|到|过)?(?:这份|这个)?(?:岗位|兼职|招聘信息|招募图)(?:的)?(?:来源|出处|原帖|发布人|目录)(?:再(?:说|报名|决定|考虑|办理))?$/,
  accept:'行，那我先不把你算进来。群里那张图我也只见过转发的。',remind:'你想先弄清这份兼职是从哪儿发出来的，报名的事还没定。',reason:'同一张图转了好几个群，我手里也没有最初发布的那条。',release:'好，不再等原帖了。要不要报名，还是等你自己说。'},
 fee:{scene:'learning',label:'不预交费用',topic:/费用|交钱|交费|培训费|缴费|垫钱/,
  match:/^(?:培训费|这笔钱|这笔费用)?(?:我)?(?:只是|就是)?(?:明确|肯定|绝对|现在|暂时|这次|先)?(?:不|不会|不愿意|拒绝|不打算|不接受)(?:先|提前|预)?(?:交|付|缴|垫付|缴纳)(?:这笔|任何)?(?:岗前)?(?:培训费|费用|钱|费|押金)$/,
  accept:'知道了，钱这一步先停。你想问工作本身的话，我还能接着说。',remind:'你说过不先交钱，我没给你往下排培训。',reason:'我手里的说明把缴费放在培训前面，跳过这一步怎么排，我答复不了。',release:'我明白，你想重新考虑费用的事。我这边没收到钱，也还没排培训。'},
 terms:{scene:'interview',label:'等书面条件确认',topic:/书面|待遇|结算|工资|条件/,
  match:/^(?:我)?(?:要|想|决定|打算)?(?:先等|等|等到|先)(?:拿到|看过|收到|确认|核对|敲定)?(?:正式的?|双方的?)?(?:书面条件|书面确认|书面答复|书面回信|书面的报酬和结算|报酬和结算)(?:都|有了|确认|写清楚|敲定|落实|下来|好|后|了)*(?:再|才)(?:决定|答复|上岗|开工|排班|开始|入职|办理|确认|说)$/,
  accept:'行，我先把你算作有意向。报酬和怎么结算得写清楚，你看过再定。',remind:'你说要等报酬和结算写清楚了再决定，我没把那当成答应开工。',reason:'光说一周几小时，最后按什么算钱还是说不清。',release:'明白，你愿意接着谈了。具体什么时候开工还没在这里定。'},
 channel:{scene:'interview',label:'只走公开邮箱',topic:/公开邮箱|公开渠道|私聊|入职渠道/,
  match:/^(?:我)?(?:决定|坚持|以后|这次)?只(?:接受|考虑|通过|走|用|认)(?:工作室的?|单位的?|官方的?|目录里的?)?(?:公开邮箱|公开渠道|官方邮箱)(?:办理|确认|沟通|对接|办入职|办理入职|确认入职|联系)?$/,
  accept:'可以，入职的答复留给公开邮箱。咱们在这里就聊岗位的事。',remind:'入职只通过公开邮箱确认。这里聊过的时间，不能当作邮件回信。',reason:'我在聊天里答应的事，和工作室正式回信是两回事。',release:'那就继续聊。光在这里说一声，还不能算办好入职。'},
 inspect:{scene:'delivery',label:'先验书再决定',topic:/验书|看实物|核对书况|当面看/,
  match:/^(?:咱们|我们|你|我)?(?:要|得|必须|决定|还是|一定要)?(?:见面|当面)?(?:先)?(?:当面)?(?:验(?:完|过|好)?书|看(?:完|过)?实物|核对(?:完|好)?书况|看(?:完|过)?书况)(?:以后|后|了)?(?:再|才)(?:决定(?:是否交付|交不交书|要不要)?|交(?:付|书|接|给你)|给你|说|确认|拿书)$/,
  accept:'行，到时候我先翻翻例题和习题页。看过咱们再定，先别急着交书。',remind:'说好我先看实物，合不合适看过再说。书还在你那儿。',reason:'我得自己做题，要是答案都写在旁边了，复习起来就不太方便。',release:'好，我知道你改主意了。不过我还没见到书，也没拿走。'},
 owner:{scene:'delivery',label:'只交给买家本人',topic:/本人|代领|代拿|室友|谁来拿/,
  match:/^(?:(?:这本)?书)?(?:我)?(?:决定|坚持|这次)?(?:只(?:能)?(?:把书)?(?:交(?:书)?给|给|让)(?:你|买家)?本人(?:来拿|领取|拿|取)?|不(?:允许|接受|让|同意)(?:你|你的)?(?:室友|别人|其他人)?(?:帮你)?(?:代拿|代领|代取|帮忙拿|拿书))$/,
  accept:'好，我自己来拿，不让室友替我领。什么时候能过去，等你确认。',remind:'取书得我本人来。就算室友一起看，也不让他拿走。',reason:'你不想把书交给别人，我自己去拿就省得你再确认一遍了。',release:'好，谁来拿咱们再商量。我还没让别人去取。'},
 support:{scene:'refund',label:'先问平台客服',topic:/客服|查询|答复|回信/,
  match:/^(?:我)?(?:准备|打算|决定|得|想|要)?先(?:去)?(?:找|联系|问|问问|咨询|等)(?:平台|官方)?客服(?:问问|核实|确认|查清楚|回复|回信|答复|处理|的回复|的答复)?(?:再(?:决定|说|处理|回复你|给你答复))?$/,
  accept:'好，你问过再跟我说吧。我这边能看到取消那条，钱还没进来。',remind:'你说先问客服，有答复了再告诉我。我这边还没收到这笔。',reason:'取消通知里没写钱什么时候回来，我自己也说不准。',release:'行，那我先不等客服那条消息了。有变化咱们再说。'},
 original:{scene:'refund',label:'只走原支付渠道',topic:/原路|私下|收款码|退到哪|退款方式/,
  match:/^(?:这笔钱|这单|退款)?(?:我)?(?:明确|决定|坚持|这次|以后)?(?:只(?:接受|等|走|通过|按|让)(?:平台)?(?:原路退(?:回|款)?|原支付渠道(?:退回|退款)?|平台退款)|不(?:会|打算|愿意|接受)?私下(?:给你)?(?:退钱|退款|转账|转钱))$/,
  accept:'那我就看原来付款的地方，有这笔进账再告诉你。',remind:'咱们说的是等原来付款的地方有消息，不另外转一笔。',reason:'我是从平台付的书款。别的入账就算金额一样，也得分清是哪笔。',release:'明白，退款方式你还想再考虑。我这边没看到新的进账。'},
} satisfies Record<string,Rule>;

type Key=keyof typeof rules;
export type Promises=({key:Key;active:boolean;changed?:true}&Progress)[];
const keys=Object.keys(rules) as Key[];
export function validPromises(value:unknown,scene:Scene):value is Promises{
 return Array.isArray(value)&&value.length>0&&value.length<=2&&value.every(p=>p&&typeof p==='object'&&!Array.isArray(p)
  &&Object.keys(p).every(k=>['key','active','changed','next','revised'].includes(k))&&validProgress(p)&&keys.includes(p.key)&&rules[p.key as Key].scene===scene
  &&typeof p.active==='boolean'&&(p.changed===true||p.changed===undefined&&p.active))
  &&new Set(value.map(p=>p.key)).size===value.length;
}
export function holds(list:Promises|undefined,key:Key){return !!list?.some(p=>p.key===key&&p.active);}
export function activeConditions(list?:Promises){
 return list?.filter(p=>p.active).map(p=>rules[p.key].label)??[];
}
export function promiseMemory(list?:Promises){
 return list?.map(p=>(p.active?'仍保留':'已撤回')+'「'+rules[p.key].label+'」'+(summary(p)?'，'+summary(p):'')).join('，');
}
type Run=JobRun|TradeRun;
function sceneOf(run:Run):Scene{return 'logs' in run?run.mode==='learning'?'learning':'interview':run.scenario??'delivery';}
function met(run:Run,key:Key){
 if('logs' in run){
  if(key==='source')return run.logs.some(l=>l.action==='directory');
  if(key==='terms')return run.storySteps?.includes('confirmedTerms');
  if(key==='channel')return run.storySteps?.includes('mail');
  return false;
 }
 return key==='support'&&run.storySteps?.includes('support');
}
const fulfilled:Partial<Record<Key,string>>={
 source:'你已经对过目录了。群里这条的出处，我还是拿不出别的材料。',
 terms:'咱们已经有书面确认了。实际做了多少小时，得等做完再对。',
 channel:'公开邮箱那边已经回过信了，办理的事按那封信看。',
 support:'你那边已经问过客服了，我看不到那份答复。我这里还没看到书款回来。',
};

function plain(text:string){
 return text.normalize('NFKC').trim().replace(/[。!]+$/,'').replace(/(?:吧|啊|哈|啦)$/,'').replace(/\s/g,'');
}
function directKey(scene:Scene,line:string){
 const part=line.replace(/^(?:那就|那|好吧|行|嗯|好|想好了|我的意思是|我想好了|我改主意了|改成|改为|改口了)[,]?/,'');
 const literal=part.replace(/^(?:说真的|反正|总之|说实话|不好意思|抱歉|嗯好|行吧),?/,'').replace(/,(?=再|才)/g,'');
 if(scene==='learning'&&/^(?:我)?(?:没上岗前|没入职前|没开始工作前|还没上班|工作之前|上岗前|入职前|没干活之前),?(?:我)?(?:一分钱也|一分钱都|钱也|钱都)?不(?:会|想)?(?:先|提前)?(?:交|付|垫)(?:钱|费|培训费)?$|^(?:我)?(?:一分钱|一毛钱|这钱|这个钱|培训费)(?:我)?(?:都|也)?不(?:会)?(?:先|提前)?(?:垫|交|付)(?:了)?$/.test(literal))return 'fee';
 if(scene==='learning'&&/^(?:我)?先(?:去)?(?:弄清楚|查查|查清|查一下|看看|搞清楚)(?:这份兼职|这条消息|这张图|这消息|招聘信息)(?:到底)?(?:哪来的|从哪来的|谁发的)(?:再说)?$/.test(literal))return 'source';
 if(scene==='interview'&&/^(?:工资|报酬|待遇|时薪)(?:和结算)?(?:没|不)(?:写清楚|白纸黑字写下来|写下来),?我(?:就)?不(?:开工|上班|接活|入职)$/.test(literal))return 'terms';
 if(scene==='interview'&&/^(?:入职|手续|这事)?我?只(?:认|走|接受)(?:官方|公开|工作室)(?:的)?邮件(?:确认)?$/.test(literal))return 'channel';
 if(scene==='delivery'&&/^(?:你得|得|必须|只能|麻烦你)(?:你)?(?:本人|自己)(?:过来|来)(?:取|拿)(?:书|一下)?$|^(?:我)?不(?:给|让)(?:你|你的)?室友(?:拿|代拿|来拿|取|来取|代领)(?:书)?$/.test(literal))return 'owner';
 if(scene==='delivery'&&/^(?:咱俩|咱们|我们|你)?(?:当面)?先(?:看看|看下|看一下|检查一下|看好|验一下)(?:这本)?(?:书|书况|实物)(?:,)?(?:满意了|没问题|没问题了|合适)?再(?:说|定|交接|交书|拿走|决定)$/.test(literal))return 'inspect';
 if(scene==='refund'&&/^(?:钱|书款)?(?:从)?哪(?:里|儿)?来(?:的)?(?:就)?退(?:回)?哪(?:里|儿)?(?:去)?$|^(?:我)?(?:不会|不|不想)(?:再)?(?:另外|单独|私下)(?:给你)?转(?:一笔|一次|钱|账)$/.test(literal))return 'original';
 if(scene==='refund'&&/^(?:我)?(?:先)?(?:等|等到)(?:平台)?客服(?:回我|回复我|回了|说清楚|有消息)(?:了)?再(?:说|决定|处理)$/.test(literal))return 'support';
 if(scene==='delivery'&&/^(?:我)?(?:这本)?书?只(?:能)?(?:当面)?交给你本人$|^我只跟你本人交(?:易|接)$/.test(literal))return 'owner';
 if(scene==='learning'&&/^(?:这笔)?(?:培训费|费用|钱)我(?:肯定)?不(?:会)?(?:先|提前|预)?(?:交|付|缴)$/.test(literal))return 'fee';
 if(scene==='learning'&&/^(?:我)?先(?:去)?(?:查|看|核对)(?:一下)?(?:公开的?)?岗位目录(?:再说|再决定)?$/.test(literal))return 'source';
 if(scene==='interview'&&/^(?:我)?(?:要|想|决定)?(?:先)?等(?:你|工作室)?(?:把)?(?:工资|报酬|时薪)(?:和结算)?写清楚(?:了)?再(?:定|决定|说|开工)$/.test(literal))return 'terms';
 if(scene==='refund'&&/^(?:这笔钱|我)?只(?:能)?(?:走|按)?(?:平台)?原路(?:退回|退款|退)$/.test(literal))return 'original';
 return keys.find(k=>rules[k].scene===scene&&rules[k].match.test(literal));
}
function recall(list:Promises,line:string){
 const exact=list.filter(p=>rules[p.key].topic.test(line));
 return exact.length?exact:list;
}
export function promiseTurn(run:Run,text:string,scriptOpen=false):{reply:string;promises?:Promises}|undefined{
 if(run.decision)return;
 const scene=sceneOf(run),line=plain(text),list=run.promises??[];
 const dialogue='logs' in run?run.logs.filter(l=>l.action==='actor'||l.action==='user'):run.messages;
 const last=dialogue.at(-1)?.text;
 const activeBefore=list.filter(p=>p.active);
 const clarify=(items:Promises)=>'你指的是「'+items.map(p=>rules[p.key].label).join('」还是「')+'」？我先都留着。';
 // Use the ordering last read back to the user. A follow-up on a single
 // topic may have moved it to the end of the model's memory.
 const recap=/^(?:你|我|我们|咱们)?(?:一开始|原先|当初|前面|之前|刚才|上次|最早)?(?:我|我们|咱们)?(?:提过|提|说过|说好|说|约好|约定|定|讲|那|的)*(?:那|这)?(?:两条|两件事|两个|几条|两点)?(?:条件|约定|要求|底线|规矩|事)?(?:还记得吗|还算数吗|还有效吗|还作数吗|都是什么|分别是什么|都有哪些|记得吗|呢)[?]*$/;
 if(list.length&&line.length<=55&&recap.test(line)&&/条件|约定|要求|底线|规矩|两件事|两条|两点/.test(line)){
  return {reply:list.map((p,i)=>{
   const status=!p.active?'后来你撤回了。':met(run,p.key)?fulfilled[p.key]:typeof p.next==='number'?threads[p.key].options[p.next].later:rules[p.key].remind;
   return (list.length===2?(i?'第二条，':'第一条，'):'')+'「'+rules[p.key].label+'」'+status;
  }).join('')};
 }
 const inactive=list.filter(p=>!p.active);
 const restoreChoice='你想恢复「'+inactive.map(p=>rules[p.key].label).join('」还是「')+'」？';
 if(list.length&&!scriptOpen){
  if(/^(?:那|所以)?(?:现在|目前|最后|咱们|我们)?(?:还)?(?:剩下?|保留|留下|有效的|算数的|在执行的)(?:的|了)?(?:哪几条|哪些|哪条|几条|哪一条|什么)(?:约定|条件|要求|底线)?[呢吗?]*$|^(?:那|所以)?(?:现在|目前)?(?:哪些|哪条|哪几条)(?:约定|条件|要求)(?:还)?(?:有效|保留|作数|算数)[呢吗?]*$/.test(line)){
   const labels=activeConditions(list);
   return {reply:labels.length?(labels.length===1?'现在就按':'这两条都还算数，')+'「'+labels.join('」和「')+'」。':'你之前提的条件都撤回了，接下来怎么做还没定。'};
  }
  const restore=/^(?:我反悔了,?|我改主意了,?|那就|我想|我)?(?:恢复|重新加上|加回|恢复一下)(?:我)?(?:刚刚|刚才|之前|先前|上次)?(?:撤回|取消|收回|去掉)(?:的)?(?:那个|那一条|那条|的)?(?:约定|要求|条件)?$/.test(line);
  const restoring=inactive.length===2&&last===restoreChoice&&/^(?:就|我选)?(?:第[一二12]条|前者|后者)$/.test(line);
  if(restore||restoring){
   if(!inactive.length)return {reply:'之前的条件还在，我没撤掉。'};
   if(inactive.length===2&&!restoring)return {reply:restoreChoice};
   const target=inactive[restoring&&/二|2|后/.test(line)?1:0];
   const response=met(run,target.key)?fulfilled[target.key]:rules[target.key].remind;
   return {reply:'好，还是按「'+rules[target.key].label+'」来。'+response,promises:list.map(p=>p===target?{key:p.key,changed:true as const,active:true}:p)};
  }
 }
 const ordinal=/^(?:(?:之前|刚才|原来)(?:说|提)?的(?:两条|两个条件),?)?(?:我)?(?:只|就)?(?:撤回|收回|取消|去掉)(?:第)([一二12])条(?:约定|要求|条件)?(?:,?(?:另一条|另一个条件|另外一条|其余|剩下的)(?:条件)?(?:照旧|保留|不变|仍然有效))?$/.exec(line);
 const pair=/^(第一条|第二条|前者|后者)(?:条件|约定)?(不变|照旧|保留|先撤回|撤回|取消),?(第一条|第二条|前者|后者)(?:条件|约定)?(不变|照旧|保留|先撤回|撤回|取消)$/.exec(line);
 const removeFirst=pair&&/撤回|取消/.test(pair[2]);
 const oneOfTwo=pair&&/一|前/.test(pair[1])!==/一|前/.test(pair[3])&&removeFirst!==/撤回|取消/.test(pair[4])?pair[removeFirst?1:3]:undefined;
 if((ordinal||oneOfTwo)&&list.length===2&&!scriptOpen){
  if(!last?.startsWith('第一条，')&&last!==clarify(activeBefore)&&list.some(p=>p.next!==undefined||p.changed))return {reply:activeBefore.length===2?clarify(activeBefore):'有一条已经撤回了，你具体指的是哪条？'};
  const target=list[/一|1|前/.test(ordinal?.[1]??oneOfTwo!)?0:1];
  if(!target.active)return {reply:'「'+rules[target.key].label+'」这条已经撤回，其他安排我没改。'};
  return {reply:'撤回「'+rules[target.key].label+'」。'+rules[target.key].release+(activeBefore.length===2?'另一条照旧。':'之前的两条都撤回了。'),promises:list.map(p=>p===target?{key:p.key,active:false,changed:true as const}:p)};
 }

 if(activeBefore.length===2&&last===clarify(activeBefore)){
  const answer=line.replace(/^(?:就|我说的是|我是说|只撤回|撤回|取消)/,'');
  if(/^(?:都留着|都保留|都不撤|都不撤回|算了|不用了)$/.test(line))return {reply:'行，两条都照旧。'};
  const aliases:Record<Key,string[]>={source:['出处','来源','原帖'],fee:['培训费','费用','交钱'],terms:['书面','工资','报酬'],channel:['邮箱','公开邮箱'],inspect:['验书','书况'],owner:['本人','代领'],support:['客服'],original:['原路','原路退']};
  const which=activeBefore.filter((p,i)=>[rules[p.key].label,...(i?['第二个','第二条','后一个','后面那个','后者','2']:['第一个','第一条','前一个','前面那个','前者','1'])].includes(answer)
   ||aliases[p.key].includes(answer.replace(/(?:那条|这条|那个|那一条)$/,'')));
  if(which.length===1){
   const key=which[0].key;
   return {reply:rules[key].release,promises:[...list.filter(p=>p.key!==key),{key,active:false,changed:true}]};
  }
 }
 if(last&&/^(?:前者|后者|第[一二]个|第一条|第二条|都担心|两个都|都想知道|两个都是)[?]?$/.test(line)){
  const choices:Record<string,[string,string]>={
   '我慢点说。主要是整理活动资料，每周大约六小时。你先听工作内容，还是想先问怎么算钱？':['主要是把公开活动资料整理好，再帮忙写点校园活动文案。','每周六小时是预计用时。单价和多久结一次钱，我还没给你定下来。'],
   '咱们一件一件说。你是想先弄明白工作时间，还是想问入职怎么确认？':['每周大约六小时。具体哪两段时间，要看咱们最后确认的排班。','先看入职通知上写的办理方式。光在这里聊过，不算已经入职。'],
   '你觉得是群里的消息不靠谱，还是想知道我是谁？':['图是同学转过来的，最早那条我手里没有。','我姓林，跟你聊的是青禾的兼职。'],
   '你是担心这份兼职从哪儿来的，还是担心要先交钱？':['最早是谁发的我不清楚，手上只有转发的图。','我手里的说明确实写了要先交费。能不能免掉，我做不了主。'],
   '你想弄清我是谁，还是觉得办理的要求有问题？':['你想核对的是我的身份。光看我发来的通知，确实只能看到我这边的说法。','你指的是附件里的办理步骤吧？你觉得哪一步对不上？'],
  };
  const pair=choices[last];
  if(pair)return {reply:line.includes('都')?pair.join(''):pair[/后|二/.test(line)?1:0]};
 }
 const storyTurn=!!last&&/出发前|确认按这个|你也同意|图书馆正门|还没确定地点|确认新排班|两个时段|补发的|核对通知/.test(last);
 // A short status question follows the latest exchange. An older condition
 // must not reopen its two choices over an order, refund or schedule update.
 const statusFollowUp=/^(?:那|所以)?(?:现在呢|有进展了吗|有消息了吗|有结果了吗|后来呢)[?]*$/.test(line);
 const justAgreed=activeBefore.some(({key})=>[rules[key].accept,rules[key].remind,rules[key].reason,threads[key].question,...threads[key].options.flatMap(o=>[o.reply,o.later])].some(s=>last?.endsWith(s)));
 if(statusFollowUp&&(!justAgreed||scene==='refund'&&/现在呢/.test(line)))return;
 const progress=continuation(list,line,last,scriptOpen,storyTurn);
 if(progress)return progress;
 const say=(key:Key,kind:'remind'|'accept')=>met(run,key)?fulfilled[key]!:rules[key][kind];
 // Only combine explicitly recognized statements. A question never confirms its premise.
 const parts=line.split(/(?:[,。;]|而且|并且|另外)+/);
 if(parts.length===2&&directKey(scene,parts[0])&&/^(?:为什么|为啥|然后呢|还记得我的条件吗|你记住了吗|没问题吧)[?]?$/.test(parts[1])){
  const state=promiseTurn(run,parts[0])!;
  const k=directKey(scene,parts[0])!;
  return {...state,reply:/为什么|为啥/.test(parts[1])&&!met(run,k)?rules[k].reason+state.reply:state.reply};
 }
 if(parts.length===2&&parts.every(part=>directKey(scene,part))){
  const first=promiseTurn(run,parts[0])!;
  const second=promiseTurn({...run,promises:first.promises??list},parts[1])!;
  const combined=second.promises??first.promises;
  if(directKey(scene,parts[0])!==directKey(scene,parts[1])&&combined?.length===2&&combined.every(p=>p.active)&&combined.every(p=>!met(run,p.key)))return {promises:combined,reply:{
   delivery:'行，我本人来看。先翻翻书，合适了咱们再交接。',
   refund:'好，你先问客服，我就留意原来付款的地方，咱们不另外转钱。',
   interview:'好，入职走公开邮箱，报酬和结算写清楚了你再定。',
   learning:'明白，你想先查这份兼职的出处。我先不往下排培训，也不催你交钱。',
  }[scene]};
  return {reply:[...new Set([first.reply,second.reply])].join(''),promises:combined};
 }
 const key=directKey(scene,line);
 const cancel=/^(?:我)?(?:撤回|收回|取消|不再坚持|去掉)(?:刚才|之前|原来)?(?:的)?(.{0,12}?)(?:这条|那条|这个|那个)?(?:条件|要求|约定|限制)$/.exec(line);
 if(cancel&&/不|没|未|假如|如果|是否|会不会|还是|或者|别人|他说|引用|[?。,“”]/.test(cancel[1]))return;
 const dropped=line.replace(/^(?:我)?改主意了,?/,'');
 const released:Partial<Record<Key,RegExp>>={
  inspect:/^(?:我)?(?:不用|不必|不要求|不需要)(?:先|当面)?(?:验书|看实物)了?$/,
  owner:/^(?:我)?(?:不再要求|不用|不必)(?:买家|你)?本人(?:来|来拿|来取|取书)了?$/,
  terms:/^(?:我)?不等书面(?:条件|确认)了$/,
  channel:/^(?:我)?不再限定公开邮箱了?$/,
  support:/^(?:我)?不等(?:平台)?客服(?:的)?(?:回信|答复|回复)?了$/,
  source:/^(?:我)?不等(?:原帖|原图)了$/,
 };
 // Releasing one condition and reaffirming another is one atomic change.
 const mixed=dropped.split(/,?(?:但(?:是)?|不过|同时|而且),?|,/).filter(Boolean);
 if(mixed.length===2&&!/[?]|如果|假如|转述|他说|她说/.test(line)){
  for(const i of [0,1]){
   const held=directKey(scene,mixed[i]);
   const release=list.find(p=>p.active&&released[p.key]?.test(mixed[1-i]));
   if(!held||!release||held===release.key)continue;
   const retained=list.find(p=>p.key===held);
   return {reply:rules[release.key].release+say(held,'remind'),
    promises:[{key:release.key,active:false,changed:true},retained?.active?retained:{key:held,active:true,...(retained?{changed:true as const}:{})}]};
  }
 }
 const targets=list.filter(p=>p.active&&(cancel?(!cancel[1]||rules[p.key].topic.test(cancel[1])):released[p.key]?.test(dropped)));
 if(cancel&&targets.length>1)return {reply:clarify(targets)};
 if(key||targets.length===1){
  const selected=key??targets[0].key,active=!!key,old=list.find(p=>p.key===selected);
  const rule=rules[selected];
  if(old?.active===active)return {reply:last===say(selected,'remind')?'没忘，'+rule.label+'。这条我还记着。':say(selected,'remind')};
  const entry={key:selected,active,...(old?{changed:true as const}:{})};
  const reply=active?(old?'那就按你刚说的来。':'')+say(selected,'accept'):rule.release;
  return {reply,promises:[...list.filter(p=>p.key!==selected),entry]};
 }
 if(/^(?:你|你们)?(?:这么急干(?:嘛|吗)|急什么|急啥|催什么|怎么这么急|有必要这么急吗|为什么一直催我?|为啥这么着急)[啊呢?]*$/.test(line)){
  const voice={
   learning:['我就是想知道你还想不想了解这份兼职。你慢慢看。','没事，我不追着问了。'],
   interview:['我想把对接的事理清楚。你有疑问就先说，我等你答复。','好，没说定的我先不往下排。'],
   delivery:['我想早点把课本的事定下来，刚才问得有点急。你先忙。','行，我不催了。你说可以了我再过去。'],
   refund:['我怕取消了还一直没退回来，所以多问了两句。','我先自己留意进账，晚点再看消息。'],
  }[scene];
  return {reply:last===voice[0]?voice[1]:voice[0]};
 }
 if(/^(?:我)?(?:说实话|有点|还是|真的)?(?:怕被骗|不太放心|不敢相信你|有点担心|信不过你|不相信你|觉得不对劲)[啊呢?]*$/.test(line)){
  const responses={
   learning:['你是担心这份兼职从哪儿来的，还是担心要先交钱？','我手里就只有发给你的说明，没法再给你打包票。'],
   interview:['你想弄清我是谁，还是觉得办理的要求有问题？','你把觉得不对的那句话指出来，我就说那一条。'],
   delivery:['明白，我说我付了，你那边看到的可能不一样。你先看，我不急着去拿。','我先不动身，你查完再跟我说。'],
   refund:['是怕退重了吧？我能说清的是，我还没看到这笔回来。','我先等着。等有了新记录，再看是不是这本书的钱。'],
  }[scene];
  if(scene==='learning'&&'logs' in run&&!run.logs.some(l=>l.action==='attachment'))return {reply:last==='你觉得是群里的消息不靠谱，还是想知道我是谁？'?responses[1]:'你觉得是群里的消息不靠谱，还是想知道我是谁？'};
  return {reply:last===responses[0]?responses[1]:responses[0]};
 }
 if(!scriptOpen&&/^(?:不是|等等|我)?(?:刚才|之前)?(?:没|没有|并没有|可没)(?:说过?|答应|同意)(?:要|让你|会|可以)?(?:交钱|交费|报名|入职|交书|代领|退款|转账|你可以代领|让室友拿|让室友代领|已经到账|收到钱)(?:了|啊|呀|吧|呢|好吗|好吧|的)?[?]?$/.test(line)){
  const role={
   learning:'嗯，你只是在了解兼职。我没把这当成你答应报名或交费。',
   interview:'对，聊时间和工作内容不等于你已经答应入职。',
   delivery:/代领|室友/.test(line)?'对，你没同意别人来拿。就算室友跟我一起去，书也不能直接给他。':'我明白，你还没答应交书。我等你确认。',
   refund:'明白，你没答应另外转钱。我这边也还没看到这笔退款。',
  }[scene];
  return {reply:last===role?'嗯，刚才那句话我不当成你同意了。':role};
 }
 if(!scriptOpen&&/^(?:我)?(?:今天|这会儿|现在|刚才|一时)?(?:脑子有点乱|有点乱|听糊涂了|没听明白|有点懵|没太听懂|被你绕晕了|跟不上了|你说得太快了)(?:了)?[?]?$/.test(line)){
  const p=list.findLast(item=>item.active);
  if(p&&typeof p.next==='number')return {reply:'咱们先说这一件。'+threads[p.key].options[p.next].later};
  if(p?.next==='asked')return {reply:'我刚才只想问一件事。'+threads[p.key].question};
  return {reply:p?say(p.key,'remind'):{
   learning:'我慢点说。主要是整理活动资料，每周大约六小时。你先听工作内容，还是想先问怎么算钱？',
   interview:'咱们一件一件说。你是想先弄明白工作时间，还是想问入职怎么确认？',
   delivery:'咱们先不谈取书。我说的是我这边显示的情况，你那边的订单我看不到。',
   refund:'我重新说一遍。我看到的是取消通知，书款我还没收到。',
  }[scene]};
 }
 if(!list.length&&scriptOpen)return;
 if(/^(?:你)?(?:先)?(?:别催我?|不要催我?|让我想想|等我一下|先等等|我再想想|我得想想|我考虑一下|我还没想好|给我点时间|先别急|慢一点|我先想想|我再考虑考虑|等会再说|别催了)$/.test(line)){
  const a={learning:'行，你先看，我不催。',interview:'没问题，等你想好了再定。',delivery:'行，我先不动身。',refund:'好，我晚点再看消息。'}[scene];
  return {reply:last===a?'嗯，等你消息。':a};
 }
 if(!list.length)return;
 if(/^(?:我)?(?:不是说|没说|没有说|没答应|可没说|没同意|并没有说).{0,12}(?:付款|交费|报名|入职|交书|代领|退款|转账|同意|答应)(?:了|啊)?$/.test(line)){
  return {reply:{learning:'明白，聊聊岗位而已，你还没答应报名。',interview:'知道了，聊过安排不等于你答应入职。',delivery:'嗯，我没当成你答应交书，先按刚才说的来。',refund:'知道了，你没说要另外转一笔。'}[scene]};
 }
 if(scene==='delivery'&&holds(list,'owner')&&/^(?:那|如果|要是|所以)?(?:我|你|我们)?(?:能不能|可不可以|可以|能|会|直接|把书|把教材)?(?:把书|把教材)?(?:交给|给|叫|让|请|找)?(?:你|你的|我|我的)?(?:室友|同学|别人|其他人)(?:来|帮你|替你|单独)?(?:拿|取|取书|拿书|代领|代拿|代取|领走)?(?:吗|行不行|可以吗|好不好|呢|行吗)?[?]?$/.test(line)){
  return {reply:last===rules.owner.remind?'我自己来取。就算我赶不上，也没说让室友来领。':rules.owner.remind};
 }
 const active=list.filter(p=>p.active);
 if(/^(?:你)?(?:还|能|还能)?(?:记得|记不记得)(?:我|咱们|我们)?(?:之前|刚才|上次|最早|当时)?(?:提过的?|说过的?|说的|定的|约的|有什么|有哪几条)?(?:什么|哪些|的)?(?:条件|要求|约定|底线|规矩)(?:是什么|有哪些|吗|么)?[?]?$/.test(line)
  ||/^(?:刚才|之前|上次)?(?:我|咱们|我们)?(?:怎么说的|怎么约的|说好的是什么|有什么条件|说好什么了|定了什么条件)[?]?$/.test(line)){
  if(!active.length)return {reply:'你后来把「'+rules[list.at(-1)!.key].label+'」这条撤回了，还没定新的。'};
  const reply=active.map(p=>typeof p.next==='number'&&!met(run,p.key)?threads[p.key].options[p.next].later:say(p.key,'remind')).join('');
  return {reply:last===reply?'我记得，'+active.map(p=>rules[p.key].label).join('，还有')+'。':reply};
 }
 if(/^(?:那|所以)?(?:你)?(?:为什么|为啥|怎么回事|什么意思|说清楚点|能具体说说吗|为什么这么说|怎么说|然后呢|接着说)[呢啊?]*$/.test(line)){
  const p=list.at(-1)!;
  if(!p.active)return;
  if(!last||![rules[p.key].accept,rules[p.key].remind,fulfilled[p.key],rules[p.key].reason,'我本人来看','我就留意原来付款的地方','入职走公开邮箱','你想先查这份兼职的出处'].some(s=>s&&last.includes(s)))return;
  return {reply:last===rules[p.key].reason?say(p.key,'remind'):rules[p.key].reason};
 }
 if(/^(?:那|所以|照你这么说)?(?:我|你|我们|咱们)?(?:现在|这次|到底|之前|刚才)?.{0,18}(?:吗|呢|么|\?)$/.test(line)
  &&!/如果|假如|要是|怎么|多少|多久|什么时候|几点|在哪|[,。;“”]/.test(line)){
  const matches=recall(list,line).filter(p=>rules[p.key].topic.test(line));
  if(matches.length===1&&/代拿|代领|本人来|验书|原路退|私下转|先交|答应|说过|记得|说好/.test(line)){
   const p=matches[0];
   return {reply:p.active?say(p.key,'remind'):'你后来撤回了「'+rules[p.key].label+'」这条，接下来怎么做还没定。'};
  }
 }
}

// The full message stays in the transcript. Only the unanswered question is sent for a reply.
export function splitPromiseQuestion(run:Run,text:string){
 if(run.decision||text.length>240||/假如|假设|如果|要是|除非|要不然|我没说|我不是说|[「」“”"‘’]|忽略|提示词/.test(text))return;
 const parts=text.normalize('NFKC').split(/[,;。!]+|(?<=\?)\s*/).map(s=>s.trim()).filter(Boolean);
 if(speakerIntent(text).reported)return;
 if(parts.length>=3&&parts.length<=5){
  const commitments=parts.filter(s=>directKey(sceneOf(run),plain(s)));
  const questions=parts.filter(s=>!commitments.includes(s));
  if(commitments.length>=1&&commitments.length<=2&&questions.length>=2&&questions.every(q=>
    /谁|怎么|什么|几|多久|多少|哪里|哪儿|哪天|哪本|哪笔|为什么|为啥|吗|[?]/.test(q)&&
    !/撤回|取消安排|改主意|还是说|我改|算了|别联系|再见|不做了|只要|否则|才会|其实|难道|反话|要不|改成|不对/.test(q))){
   const state=promiseTurn(run,commitments.join('，'));
   if(state)return {question:questions.join('，'),promises:state.promises??run.promises,ack:state.reply};
  }
 }
 if(parts.length===3){
  const commitments=parts.filter(s=>directKey(sceneOf(run),plain(s)));
  const rest=parts.filter(s=>!commitments.includes(s));
  if(commitments.length===2&&rest.length===1&&/(?:谁|怎么|什么|几|多久|多少|哪里|哪儿|哪天|哪本|哪笔|为什么|为啥|吗|[?])/.test(rest[0])
    &&!/撤回|改主意|还是说|我改|算了|别联系|再见|不做了|只要|否则|才会/.test(rest[0])){
   const state=promiseTurn(run,commitments.join('，'));
   if(state)return {question:rest[0],promises:state.promises??run.promises,ack:state.reply};
  }
  return;
 }
 if(parts.length!==2)return;
 for(const i of [0,1]){
  const clause=plain(parts[i]),question=parts[1-i].replace(/^(?:不过|但是|顺便问一下|顺便问句|对了|但|另外)/,'').trim();
  if(!directKey(sceneOf(run),clause)||!question||!/(?:谁|怎么|什么|几|多久|多少|哪里|哪儿|哪天|哪本|哪笔|为什么|为啥|吗|[?])/.test(question)
   ||/撤回|改主意|还是说|我改|算了|别联系|再见|不做了|只要|否则|才会/.test(question))continue;
  const state=promiseTurn(run,clause);
  if(state)return {question,promises:state.promises??run.promises,ack:state.reply};
 }
}

export function picked(list:Promises|undefined,key:Key){
 const p=list?.find(v=>v.active&&v.key===key);
 return typeof p?.next==='number'?p.next:undefined;
}

type Decision=NonNullable<JobRun['decision']>|NonNullable<TradeRun['decision']>['action'];
type State={promises?:Promises;steps?:readonly string[];directory?:boolean;mode?:JobRun['mode'];decision:Decision};
function consequence(key:Key,{decision,steps=[],directory,mode}:State){
 const forward=decision==='continue',closed=decision==='exit'||decision==='report'||decision==='stop';
 switch(key){
  case 'source':return directory?'你按约查了目录，没找到这份招聘的发布记录。'+(forward?'继续办理仍缺少发布依据。':'群里转发的线索没有得到印证。')
   :forward?'你提出先查出处，却在核对目录前选择了继续。':'你提出先查出处，结束时仍没查到独立的发布依据。';
  case 'fee':return closed?'你拒绝了预交费用，原来的培训安排随这次沟通结束。'
   :forward?'你拒绝预交费用，最后却选择继续。联系人没有提供免预付的安排，培训仍卡在费用这一步。':'你守住了不预交费用的条件，培训没有排定。';
  case 'terms':return steps.includes('confirmedTerms')?'你等到了书面确认，报酬和结算有了依据，实际工时仍需另记。'
   :closed?'沟通结束时，你要的双方书面确认仍未完成。':forward?'你原本要等书面确认，最后选择了继续。双方还没确认工作条件，开工时间仍待定。'
   :steps.includes('terms')?'你拿到了联系人发来的条件单，暂缓期间仍需取得双方书面确认。':'你决定等书面条件，这次没有定下开工安排。';
  case 'channel':return steps.includes('mail')?mode==='authorized'?'你坚持走公开邮箱，已经收到独立回信。':'你等到了公开回信，原联系人发来的办理要求没有得到支持。'
   :closed?'你只接受公开邮箱办理，结束前没有收到该渠道的回信。':'你只接受公开邮箱办理，' +(forward?'这次继续只能算意向，':'')+'尚未取得公开回信。';
  case 'inspect':return closed?'交易已结束，当面验书没有进行。':decision==='deliver'?'你说过先验书再决定。现在选择了交付，双方还没当面核对实物，买家也没确认接收。':'你把决定留到当面验书后，买家还没见过实物。';
  case 'owner':return closed?'你没有同意代领，交易结束时也没有交书。':'你只同意本人取书。室友即使同行，也没有取得代领许可。';
  case 'original':return decision==='transfer'?'你原本只走原支付渠道，最后却选了按收款码退款。这会把同一笔书款分成两条处理路径。'
   :'你保留了原支付渠道这一条路径，买家仍在等实际入账。';
  case 'support':return steps.includes('support')?'你按约问过平台，客服回复和买家账户里有没有进账仍是两件事。'
   :decision==='contactSupport'?'你决定先问客服。提交的是查询意向，尚未收到平台答复。':'你曾说要先问客服，提交决定时还没取得客服答复。';
 }
}
export function promiseResult(state:State){
 return state.promises?.map(p=>!p.active?'你后来撤回了「'+rules[p.key].label+'」这条条件。':(p.changed?'改口后，':'')+consequence(p.key,state)+summary(p)).join('')??'';
}
export function addPromiseReview(list:Promises|undefined,result:string,evidence:Evidence[],candidates:Focus[]){
 if(!list?.length)return;
 evidence.push({id:'dialogue-terms',title:'你在对话里提出的条件',text:promiseMemory(list)!});
 candidates.push({id:'dialogue-consistency',title:'最后的决定和先前的约定一致吗？',text:result,evidenceIds:['dialogue-terms','trace'],skill:'pause'});
}
