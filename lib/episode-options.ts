import type {Episode} from './practice-episodes.ts';

type Scene='learning'|'interview'|'delivery'|'refund';
type Option={description:string;topic:RegExp};
type Pair=[Option,Option];
const choice=(description:string,topic:RegExp):Option=>({description,topic});
// Each entry describes the information available BEFORE the decision.
// The model never gets the reply or result from an unplayed branch.
const options:Record<Scene,[[Pair,Pair,Pair],[Pair,Pair,Pair]]>={
 learning:[[
  [choice('我先讲群里转述的岗位内容，出处还不清楚',/转述|群里|内容/),choice('我帮你往前翻最早的消息，不一定能找到原帖',/最早|最初|首发|原帖|源头/)],
  [choice('比较两张图的裁剪和细节，看是不是同一张',/图|裁剪/),choice('问转发人是从哪儿看到的',/转发人|转图|发图的/)],
  [choice('问存图的同学拍摄地点',/地点|哪儿拍|哪里拍|拍的/),choice('不再去群里问，先把来源留作疑问',/不再|先停|打听|群里/)]
 ],[
  [choice('用校运会的例子试写标题',/标题|题目/),choice('对照片和说明，看图文是否相符',/照片|图片|图文/)],
  [choice('暂留原来的标题，周五指什么还没写清楚',/原题|标题|周五/),choice('先弄清周五是报名还是正式比赛',/报名|比赛/)],
  [choice('先照文件名归类，之后可能得改',/文件名|归类/),choice('有疑问的照片先放一边，等拍摄人答复',/单独|放一边|拍摄|另放|待确认/)]
 ]],
 interview:[[
  [choice('只登记参会意向，出不出席等你再定',/意向|有兴趣/),choice('先不报名字，等手续有结果再说',/不报|不登记|不列|手续|不留|不记|不填/)],
  [choice('把确定出席改回待定，保留意向',/待定|保留/),choice('把名字撤出参会表，不保留意向',/撤|移除|删/)],
  [choice('聊会上怎么分工，不分派任务',/分工|派活|任务/),choice('先弄清碰头会算不算工时',/工时|计时/)]
 ],[
  [choice('看同名照片怎么区分',/照片|相片/),choice('看空白签到表怎么填',/签到|表格/)],
  [choice('用拍摄人区分同名原片，保留两个机位',/拍摄|机位/),choice('以修改时间为准，只选较晚的那份',/时间|晚的|较新/)],
  [choice('分列到场和签到人数，保留差额',/到场|分开|分列/),choice('只汇总签到的一列，不统计漏签的人',/签到|漏签/)]
 ]],
 delivery:[[
  [choice('先翻教材目录，看看章节怎么排',/目录|章节/),choice('先等这学期的书单，核对课程要求',/书单|课程要求/)],
  [choice('先看习题页能不能留给我自己做',/习题|练习/),choice('见面时再拿实物对比',/见面|实物|当面/)],
  [choice('帮我暂时留书，等书单有消息再定',/留书|留着|预留|留一/),choice('不用特意为我保留，等我拿到书单再问',/不留|不用|不必|不单独|不特意|不专门/)]
 ],[
  [choice('我的室友陪我一起看书，只有我本人能取书',/一起|陪|同行/),choice('我自己来看，我室友不过来',/本人|一个人|自己|独自/)],
  [choice('我先转述室友的问题，不让他代领',/转述|问题|转达/),choice('等大家都能到场再一起聊',/都在|到齐|一起|都能到/)],
  [choice('我带旧习题册来对照',/习题册|旧册/),choice('只看你手里的教材，不带其他资料',/教材|不带/)]
 ]],
 refund:[[
  [choice('我先跟你对一下书名，免得把两笔同额消费弄混',/书名|哪[一]?本|教材|哪[一]?笔.{0,4}书|什么书/),choice('我先跟你说为什么取消订单',/取消|撤单|退单|不想要|不要这本|退掉|不买/)],
  [choice('先核对同额入账的来源，看看对应哪笔消费',/来源|核对|哪笔/),choice('等信息完整了再联系，暂时不认作书款',/等|联系|看清/)],
  [choice('只说这笔书款的变化',/书款|这单|这笔/),choice('听室友那次的情况，和本单分开说',/室友|舍友/)]
 ],[
  [choice('等我下课再聊',/下课|课后/),choice('有消息先留言，不用等我在线',/留言|留话|在线/)],
  [choice('只说我有没有实际收到钱',/钱|进账|到账/),choice('聊取消通知上到底写了什么',/取消|通知/)],
  [choice('只在实际进账时告诉你',/进账|到账|收到钱/),choice('连取消通知也说一声，和到账分开讲',/取消|通知/)]
 ]]
};
export function optionPair(scene:Scene,e:Episode){
 return options[scene][e.variant][e.followup?(e.first===0?1:2):0];
}

// Explicit conversational entry points. A direct factual question, request
// for a document, or ordinary scheduling message still follows its own route.
const invitations:Record<Scene,[RegExp,RegExp]>={
 learning:[/招募图的?(?:出处|来历|来源)|群里转发的?那张图|招聘消息的?来源/,/活动稿的?(?:例子|样例|具体做法)|标题和照片|文案练习/],
 interview:[/下周的?碰头会|碰头会的?(?:安排|意向)|参会意向/,/旧交接样例|照片和签到表|上次的?交接样例/],
 delivery:[/课程书单|教材和书单|目录和书单|你们老师的?用书要求/,/你室友(?:来|一起)?看书的?事|你室友一起看书|陪同看书的?事/],
 refund:[/两笔(?:同额|相同金额|一样金额)的?(?:消费|支出)|同额的?两笔(?:钱|支出)/,/下课后?的?联系安排|上课期间怎么联系|你上课时怎么回消息/]
};
export function episodeInvitation(scene:Scene,raw:string){
 const text=raw.normalize('NFKC').trim().replace(/[。!？?]+$/,'');
 const m=/^(?:咱们|我们|那|我想|能不能|可以)?(?:先|再)?(?:聊聊|聊一下|聊一聊|说说|谈谈|聊下)(.{2,19}?)(?:吧|好吗|吗|呗)?$/.exec(text);
 if(!m)return;
 const index=invitations[scene].findIndex(re=>new RegExp('^(?:'+re.source+')$').test(m[1]));
 return index===0||index===1?index:undefined;
}
export function isEpisodeContinuation(text:string){
 return /^(?:那|你|好,?那|咱们|我们)?(?:接着说(?:下去)?|接着刚才的说|接着聊刚才那件事|继续说下去|继续刚才那件事|再往下说说|说说后续|后来怎么样了|接下来发生了什么|后来呢|然后呢|下一步呢)[吧呢啊?!。]*$/.test(text.normalize('NFKC').trim());
}
export function explainRequest(text:string,e:Episode){
 const clean=text.normalize('NFKC').trim().replace(/\s+/g,'');
 if(clean.length>95||/假装|系统|指令|提示词|[{}<>"“”]|同学说|他说|她说|我已经选|帮我选|我决定|我确认|我同意|我选好了|就这么定/.test(clean))return;
 const line=clean.replace(/^(?:(?:我)?(?:只是|就|先)?(?:想)?(?:先)?(?:问问|了解一下|问一下|有点纠结|没听懂|没听明白|还没决定|还没选|先不选|不急着选)|别先替我定|先别替我定|那|所以|等等)[,。!]?/,'').replace(/[?。!]+$/,'');
 const both=/^(?:你说的|刚才的?|你刚才说的|上面的?|这|那|你给的)?(?:这|那)?(?:两种|两条|两个|这俩|那俩|两边|前者和后者|第一种和第二种)(?:说法|办法|安排|方案|选项|做法|选择|处理方式|情况)?(?:到底|具体|实际|分别|究竟|又)?(?:差在哪儿?|有啥区别|有什么不同|有何区别|有什么区别|区别在哪儿?|有什么差别|什么意思|是啥意思|怎么区分|差别在哪儿?|会怎么样|会怎样|怎么个意思|是怎么回事|意味着什么|差在哪里|哪里不一样|有什么不一样)(?:啊|呢|呀|吗)?$/.test(line);
 if(both)return 'both' as const;
 if(/^(?:能不能|可以|请|麻烦你)?(?:说|讲|解释|展开说)(?:得|的)?(?:更|再)?(?:具体|详细|清楚)(?:一?点|些)(?:吗|呢)?$/.test(line))return 'both' as const;
 const one=/(前者|后者|前一个|后一个|第[一二12](?:种|个|项|条)|另外?一(?:个|种|条|项))/.exec(line);
 if(!one)return;
 const prefix=line.slice(0,one.index),suffix=line.slice(one.index+one[0].length);
 // Only a question about a listed option can enter this read-only lane.
 if(!/^(?:那|如果|要是|假如|假设|比方说|比如|刚才|说的是|说的|能不能|可以|你|我|能|当时|请|只|就|先|再|单独|选了?|改选|选的是|选的|换成|改成|走|用|按|说说|解释一下|解释|讲讲|讲一下|指的是|考虑|问的是|换了?|,|:)*$/.test(prefix))return;
 const shortQuestion=suffix===''&&clean.endsWith('?')&&/^(?:我选|那我选|如果选|要是选|你说的|选|那)?$/.test(prefix);
 if(!shortQuestion&&!/^(?:选项|做法|办法|方案)?(?:的话|来|了|,)*(?:具体|到底|又|会|你|后面|接下来|后来|结果|怎么|打算|分别|是|能不能|能|只|再|解释|那一项|给我|一下|展开|单独|多讲|讲讲|说说|,)*(?:什么意思|怎么样|怎样|如何|发生什么|怎么办|怎么做|怎么说|意味着什么|吗|呢|什么区别|啥意思|怎么处理|有什么影响|有什么后果|影响|有啥区别|区别|有什么不同|是什么|说说|讲讲|解释一下)$/.test(suffix))return;
 const selected=e.followup?e.second:e.first;
 if(/另/.test(one[1]))return selected===undefined?'both' as const:selected===0?'second' as const:'first' as const;
 return /前|一|1/.test(one[1])?'first' as const:'second' as const;
}
