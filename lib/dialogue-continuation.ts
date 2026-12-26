// Each choice is a conversation detail. It cannot create an order, a payment or an official reply.
type Option={say:string;match:RegExp;reply:string;later:string;summary:string};
const option=(say:string,match:RegExp,reply:string,later:string,summary:string):Option=>({say,match,reply,later,summary});
type Thread={start:string;question:string;options:[Option,Option]};
export const threads={
 source:{
  start:'原帖找不到的话怎么办？',question:'我手里只有转过来的图。要我再去问转图的同学，还是先别在群里问了？',
  options:[
   option('帮我问问转图的同学',/^(?:帮我|麻烦你|你)?(?:去|再|先)?问问?(?:一下)?(?:转图的|转发的|那个)?同学$/,'行，我只问他是从哪儿看到的，不提你要报名。','我还没拿到原帖。就算同学回了，也得看他是不是亲眼见过最早那条。','托联系人追问转图同学，仍没有首发记录'),
   option('先别在群里问了',/^(?:先)?(?:别|不用|不要)(?:再)?(?:在)?(?:群里|群里去)?(?:问|打听)(?:了)?$/,'好，我不去群里问，也不把你名字带进去。','没再打听。那张图还是转发来的，最早是谁发的我说不上来。','叫停群内打听，保留了对来源的疑问')
  ]},
 fee:{
  start:'不交钱还有别的办法吗？',question:'我没法直接给你免掉。要我问问有没有不用预付的安排，还是培训这事就先搁下？',
  options:[
   option('帮我问问能不能免预付',/^(?:你|帮我|你帮我|麻烦你)?(?:再|先|去)?问问?(?:一下)?(?:有没有|能不能|可不可以)?(?:不预付|免预付|免掉|免交|不交钱|不收费)(?:的安排|培训费)?$/,'好，我只问能不能不预付，先不给你报培训。','还没拿到免预付的答复。我没替你报名，也没把你排进培训。','请联系人询问免预付方案，未得到确认'),
   option('培训先搁下吧',/^(?:先)?(?:培训|培训这事|这事)(?:就)?(?:先)?(?:搁下|放一放|不谈|停了|算了|不安排了)$/,'那培训我就不排了。你要是还想问岗位，咱们可以单聊。','我没继续问费用的事。前面聊的是工作内容，培训已经停下来了。','明确叫停培训，未再寻求费用安排')
  ]},
 terms:{
  start:'书面条件还缺什么？',question:'有个细节得先说清。你更想先对一遍怎么算工时，还是先问清哪天结算？',
  options:[
   option('先核对工时',/^(?:先)?(?:对对|核对|确认|说说|看|问)?(?:一下)?(?:怎么算|怎么记|记录)?工时$/,'行，我把准备材料的时间算不算工时也列进去，免得只记最后交稿那一段。','我们留的问题是准备材料那段时间怎么算。我不能把预计的六小时当成你实际做的。','提出核对准备材料的计时范围'),
   option('先问结算日期',/^(?:先)?(?:问|确认|核对|说说|看)?(?:清楚|清|一下)?(?:结算日期|结算日|哪天结算|什么时候发工资)$/,'好，我把哪天核工时、哪天付钱分开写，省得把对账当成发钱。','上次说的是把对账和付款分开看。现在还没有实际出勤，谈不上哪笔工钱已经付了。','要求区分对账日和实际付款日')
  ]},
 channel:{
  start:'邮件里怎么问合适？',question:'你准备先核对我的名字，还是先对一下通知里写的办理方式？',
  options:[
   option('先核对你的身份',/^(?:先)?(?:核对|查|核实|确认)(?:一下)?(?:你的身份|你的名字|联系人|联系人授权|授权名单)$/,'行，把我的姓名和岗位一起对。名单上怎么写，以你查到的为准。','你想对的是我有没有被授权。光有工作室的名字，回答不了这个问题。','选择优先核对联系人授权'),
   option('先对办理流程',/^(?:先)?(?:核对|对|核实|确认)(?:一下)?(?:办理方式|办理流程|入职流程|通知内容)$/,'好，通知我先留着，你可以把里面的步骤逐条对一下。','你要对的是办理步骤。就算联系人名字能对上，也还得看附件里的要求。','选择优先比对附件和公开办理流程')
  ]},
 inspect:{
  start:'验书要先看哪儿？',question:'我主要拿来做题。到时候先翻习题页看有没有写满，还是先对版次？',
  options:[
   option('先翻习题页',/^(?:先)?(?:翻翻?|看看?|查|检查)(?:一下)?(?:习题页|例题页|笔记|习题|有没有笔记)$/,'好，我先找两页没做过的题看看。要是答案就写在题边上，我得再想想。','我最在意的是题还能不能自己做。还没见到实物，我没说一定要。','约好先查习题页的笔记，买家尚未验书'),
   option('先对版次',/^(?:先)?(?:核对|对对?|确认|看)(?:一下)?(?:版本|版次|第几版)$/,'行，我会拿课程要求对版权页。封面像也可能是不同版。','先看版权页那一行版次。没对上之前，我还不能确定这本能不能用。','约好先对版权页和课程版次，买家尚未验书')
  ]},
 owner:{
  start:'你本人来不了怎么办？',question:'要是我临时赶不过来，你愿意再约一次，还是这次就不用给我留书了？',
  options:[
   option('那就另约时间',/^(?:我们|咱们)?(?:就)?(?:另约|改天约|再约|重新约|改天再约)(?:个|一次|时间|个时间)?$/,'好，真赶不上我会先跟你说，咱俩重新约，不让别人替我拿。','如果我来不了就另约。现在还没改时间，你也没答应交给别人。','商定本人缺席时再约，未授权代领'),
   option('到不了就不留书',/^(?:你)?(?:(?:来不了|到不了|赶不上)就)?(?:我)?(?:就)?(?:不|不用)(?:给你|给我)?留书了?$/,'明白，真赶不上就不用替我留。我不会叫室友单独过去。','咱们说的是我赶不上才不留书。现在还没发生，也没人替我取。','约定本人缺席时不再留书，未授权代领')
  ]},
 support:{
  start:'客服没回之前怎么办？',question:'那我先等。你想等客服有答复了再聊，还是我这边有新通知就先告诉你？',
  options:[
   option('等客服回了再聊',/^(?:先)?等(?:平台)?客服(?:回了|有答复|回复|答复|回信)(?:了)?再(?:聊|说|联系)$/,'好，先不追着你问了。等你那边有答复再聊这笔。','我是等你说客服那边的答复。我自己只能看见我的账户。','约好等客服答复再沟通'),
   option('有新通知就告诉我',/^(?:你那边)?有(?:了)?(?:新)?(?:通知|消息|变化)(?:就|再)(?:先)?(?:告诉我|跟我说|说一声)$/,'行，我会先看清是取消通知还是入账提醒，再跟你说。','我答应有新通知就说。现在还能看到的是取消那条，没看到这笔钱回来。','请买家分清新通知的类型再报信')
  ]},
 original:{
  start:'原路退的话怎么对账？',question:'只看金额容易认错。你想让我按订单核对，还是等能看清退款来源的通知再说？',
  options:[
   option('按这笔订单核对',/^(?:先)?(?:按|对照)(?:这笔|本单|这单)?(?:订单|原订单|订单记录)(?:核对|对账|查|看)$/,'行，我只对买书这一单。另一笔金额一样也不往这上面算。','我说的是按原订单对。现在我没看到能和买书这笔对上的退款。','约好按原订单区分同额款项'),
   option('等退款通知再说',/^(?:先)?等(?:能看清来源的)?(?:退款通知|入账通知|到账提醒)(?:再说|再聊|再确认)?$/,'好，取消那条我就不重复发了。等能看出退款来源的通知再说。','取消的提醒我看到了，能对上这笔书款的入账通知还没看到。','选择等待可核对来源的退款通知')
  ]},
} satisfies Record<string,Thread>;
export type ThreadKey=keyof typeof threads;
export type Progress={next?:'asked'|0|1;revised?:true};
export function validProgress(value:Progress&{active:boolean}){
 return (value.next===undefined||value.active&&['asked',0,1].includes(value.next))
  &&(value.revised===undefined||value.revised===true&&typeof value.next==='number');
}
export function summary(p:Progress&{key:ThreadKey}){
 if(typeof p.next!=='number')return '';
 const choices=threads[p.key].options;
 return (p.revised?'后来改为':'')+choices[p.next].summary+'。';
}

type Item=Progress&{key:ThreadKey;active:boolean};
function explain(key:ThreadKey){
 const pair=threads[key].options;
 return '一个是「'+pair[0].say+'」，另一个是「'+pair[1].say+'」。你还没定，我先等你说。';
}
const topicWords:Record<ThreadKey,RegExp>={
 source:/同学|转图|原帖|来源|群里/,fee:/费用|免预付|培训|预付|交费/,
 terms:/对账|工时|结算/,channel:/联系人|授权|邮件|办理流程/,
 owner:/本人|来不了|代领|室友|留书/,inspect:/验书|书况|版权页|习题|版次|版本/,
 original:/原路|同额|退款通知|对账/,support:/客服|新通知/,
};
export function continuation(list:Item[],line:string,last?:string,scriptOpen=false,storyTurn=false){
 const active=list.filter(p=>p.active);
 if(!active.length)return;
 const clean=line.replace(/[?]+$/,'');
 const request=active.find(p=>threads[p.key].start.slice(0,-1)===clean);
 const latest=active.at(-1)!;
 const current=active.find(p=>p.next==='asked'&&(threads[p.key].question===last||last==='我刚才只想问一件事。'+threads[p.key].question));
 if(current&&/^(?:你)?(?:什么意思|有啥区别|具体说说|哪两个|再问一遍|为什么这么问|怎么说)$/.test(clean)){
  return {reply:explain(current.key)};
 }
 const recall=active.filter(p=>typeof p.next==='number'&&topicWords[p.key].test(clean));
 if(recall.length===1&&/^(?:那|所以|你|还)?(?:记得|还记得|刚才|之前|上次|咱俩|我们|咱们|关于)?[^,。;“”]{1,12}(?:那件事呢|那事呢|说好了吗|怎么说的|怎么定的|怎么约的|有消息了吗|有进展了吗|说的什么|说好了什么)$/.test(clean)&&!/如果|假设|没说|要是/.test(clean)){
  const p=recall[0];
  return {reply:threads[p.key].options[p.next as 0|1].later};
 }
 const shorthand=/^(?:那|所以|好,?那|行,?那)?(?:接下来|下一步|后面|现在|这事|然后)(?:呢|怎么办|怎么弄|怎么安排|怎么说|打算怎么办|怎么处理)$/.test(clean);
 const topic=request??(!scriptOpen&&!storyTurn&&(shorthand||/^(?:那|那你说|所以|好,那)?(?:咋办|怎么办|然后呢|接着呢|有什么办法|还有别的办法吗)$/.test(clean))?current??latest:undefined);
 if(topic){
  const thread=threads[topic.key];
  if(typeof topic.next==='number')return {reply:last===thread.options[topic.next].later?'先按你说的「'+thread.options[topic.next].say+'」来。有变化咱们再商量。':thread.options[topic.next].later};
  return {reply:thread.question,promises:[...list.filter(p=>p!==topic),{...topic,next:'asked' as const}]};
 }
 const answered=active.findLast(p=>typeof p.next==='number');
 if(answered&&/^(?:那|所以)?(?:刚才|之前|后来|最后|到底|后来到底|咱们|我们|上次)?(?:是)?(?:怎么定的|怎么说定的|说好怎么做的|最后定了什么|说好怎么办|商量好什么了|有进展了吗|有消息了吗|有结果了吗|有下文了吗|后来呢|进展怎么样了)$/.test(clean)){
  const pair=threads[answered.key].options;
  const picked=pair[answered.next as 0|1];
  return {reply:last===picked.later?'嗯，就按你说的「'+picked.say+'」来。':picked.later};
 }
 if(scriptOpen&&!current)return;
 if(/[“”「」‘’"。;]|如果|假如|假设|要是|我没说|你说|别人说|是不是|或者|还是说|可能|未必|再想想/.test(line))return;
 const correction=/^(?:我)?(?:想了想|改主意了|改一下|改成|改选|改为|换成|算了|不对)[,]?/;
 const direct=line.replace(correction,'').replace(/^(?:我选|我觉得|我想|我决定|那就|就选|那|好|行|嗯|可以|还是)[,]?/,'').replace(/吧$/,'');
 if(!direct||direct.length>25)return;
 const idx=/^(?:选|就选|我选)?(?:第)?([12一二])(?:个|项|条|种)?$/.exec(direct.replace(/^(?:前者|前面那个|前一个)$/,'1').replace(/^(?:后者|后面那个|后一个)$/,'2'));
 const recent=answered&&typeof answered.next==='number'&&[threads[answered.key].options[answered.next].reply,threads[answered.key].options[answered.next].later].some(s=>last?.endsWith(s))?answered:undefined;
 const alt=recent&&/^(?:换|改选|换成|改成)(?:另外|另|另一个|另一)(?:一个|个|种|一项)?$/.test(line);
 const clarified=active.find(p=>p.next==='asked'&&last===explain(p.key));
 const focus=current??clarified??recent;
 if(recent&&/^(?:为啥|为什么|为什么啊|怎么说|什么意思|说详细点)$/.test(clean))return {reply:threads[recent.key].options[recent.next as 0|1].later};
 if(line.includes('?'))return;
 const matches=active.flatMap(p=>threads[p.key].options.flatMap((o,i)=>{
  if(p.next===undefined&&direct!==o.say.replace(/吧$/,''))return [];
  const same=direct===o.say.replace(/吧$/,'')||o.match.test(direct);
  const chosen=focus===p&&(idx?i===(/[1一]/.test(idx[1])?0:1):alt&&p.next!==i);
  return same||chosen?[{p,index:i as 0|1,o}]:[];
 }));
 if(matches.length!==1)return;
 const {p,index,o}=matches[0];
 if(p.next===index)return {reply:o.later};
 const changed=typeof p.next==='number';
 const item={...p,next:index,...(changed?{revised:true as const}:{})};
 return {reply:(changed?'好，前面说的那种先放下。':'')+o.reply,promises:[...list.filter(v=>v!==p),item]};
}
