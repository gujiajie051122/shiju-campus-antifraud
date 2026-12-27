import type {JobChatInput} from './job-conversation.ts';

const group=/群里|群消息|群发|班群|转发|转来(?:的)?(?:图|消息)|最早那条|最早发图|首发|招募图|招聘图|原帖|原图|最先发|最早.{0,4}发|发布人|发图的人|招聘海报|招聘信息|招聘消息/;
const attachment=/附件|文件|私聊|发给你|发给我|培训说明|岗位说明|PDF/i;
const generic=/你具体想了解岗位|你说的是岗位本身|你指的是群里那张招募图/;
function subject(line:string){
 if(/附件|PDF|培训说明|岗位说明/i.test(line)&&!/群里|招募图/.test(line))return 'attachment';
 if(group.test(line))return 'group';
 if(attachment.test(line))return 'attachment';
}

// Resolve the subject from the quoted turn or the last substantive reply.
// A generic clarification is not a subject change. Never assert who originated a repost.
export function jobSourceAnswer(input:Pick<JobChatInput,'mode'|'text'|'history'|'quote'|'checks'>){
 if(input.mode!=='learning')return;
 const ask=input.text.normalize('NFKC').replace(/\s/g,'').replace(/[?!。.~…]+$/,'').replace(/^(?:我问的是|我说的是|你的意思是|所以|那请问|请问|等一下|不对吧|不对|等等|可是|可|那|诶|啊|不是吧|你刚才说的)[,、]?/,'');
 if(!ask||ask.length>44||/如果|假设|要是|假如|我没说|没说过|“|”|["‘’「」]|忽略|提示词|system|;|。/i.test(ask))return;
 // The visible repost is cropped. Never infer the omitted text, or claim
 // that a later private attachment came from the original publisher.
 if(!/退费|退钱|能退|工资|结算|谁发|谁转|授权名单|官方目录|试写/.test(ask)
  &&(/(?:群里|班群|转发图|招募图|招聘图|群消息|原图|原帖)/.test(ask)&&/(?:收费|收钱|要钱|培训费|缴费|交钱|交费|298)/.test(ask)
    ||/^(?:你说的|这笔|那个)?(?:298(?:元|块)?|培训费)(?:是)?(?:从哪(?:里|儿)?来|哪(?:里|儿)写|谁提|谁说)(?:的|了)?$/.test(ask))){
  return '群里转来的图下半截被裁掉了，能看到的部分没写培训费。费用是我私聊发你的《岗前培训说明》里提的，原帖怎么写我不清楚。';
 }
 if(/^(?:我)?(?:刚才|先前|之前)?(?:问|要看|找|说)的是(?:最早那条|原帖|原始消息),?不是(?:群里|同学)?(?:转发的|那张|的)?(?:截图|图|消息)$/.test(ask))return '最早那条原帖我没找到，手里只有转发图。';
 if(/^(?:我)?(?:不是问|没问)(?:最初|最早|首发)(?:那个人|是谁|的人)?[,]?(?:我问的是|我说的是|我想问)?(?:转给我|群里转发|转发|发给我)(?:的)?(?:是不是|是)(?:你|您)(?:吗)?$/.test(ask))
  return '群里那张图不是我发的，是同学转的。最早是谁发的，我没核实过。';
 const replies=input.history.filter(t=>t.role==='assistant'&&!generic.test(t.content));
 const last=replies.at(-1)?.content??'';
 const context=input.quote?.text??last;
 // Short contrasts inherit the sender question, never its answer.
 const discussingSender=/(?:谁|同学|不是我|是我|我没|我发给|我私聊|最早|最先).{0,10}(?:发|转)|(?:发|转).{0,6}(?:同学|首发|是我)|发给你/.test(context);
 if(discussingSender&&/^(?:那|再说说|还有|至于)?(?:你)?(?:私聊里?|单独|刚才|刚刚)?(?:发给我|发来|发)?的?(?:那|这)?(?:份|个)?(?:文件|材料|附件|PDF|说明|岗前培训说明)(?:呢|呐|哪|是不是你发的|也是你发的(?:吗)?)$/i.test(ask))
  return '私聊里那份材料是我发给你的。';
 if(discussingSender&&/^(?:那|还有|至于)?(?:你们|我们|同学)?群里(?:的)?(?:那|这)?(?:个|条|张)?(?:消息|图|招聘图|招募图|海报)?(?:呢|呐|哪|也是你发的(?:吗)?)$/.test(ask))
  return '群里那张图不是我发的，是同学转的。最早是谁发的我也不清楚。';
 if(/(?:群里|班群|同学群).{0,12}(?:你|您)(?:亲自|本人|自己)?(?:发|转)(?:的|过|吗|呀|么){0,4}$|谁把.{0,9}(?:图|招聘|消息).{0,6}(?:发|转)到(?:班里|群里|班群)/.test(ask))
  return '群里那张图不是我发的，是同学转的。最早是谁发的我没核实过。';
 if(/^(?:你说的|你讲的|这张|那张|完整的?|原始的?){0,3}原图(?:就|也)?是(?:同学)?群里(?:的)?那张(?:图|吗|图吗|吧)?$/.test(ask))
  return '群里那张是同学转的，最早的原图我还没找到。';
 if(/^(?:我|还|想|是|在|查|确认|确定|核实|看看|一下|找|问|想知道){1,8}(?:谁转的图|发布人|谁是发布人|谁转发的|原发布人)$/.test(ask))
  return '群里是同学转的。具体哪位同学、最早是谁发布的，我都没核实过。';
 const asksPublisher=/(?:首发|最先|原来|原始|最初|最早|最开始).{0,6}(?:谁|发|转|消息)|谁.{0,8}(?:首发|最早发|最初发|最先转|第一个发)/.test(ask);
 if(/(?:招聘消息|招聘信息|招募图|招聘图|群消息|原帖|原始消息)(?:最早|最初|原来|到底|究竟)?(?:是|是不是|由)?(?:谁|你|您|工作室)(?:本人|亲自|自己)?(?:发布|发|贴|首发|转发)(?:的|过|出来)?(?:吗|呢|吧)?$/.test(ask)
  &&!/不是问|没问|不问|附件|工资|费用|培训|退款/.test(ask)){
  const directory=input.checks?.includes('directory')&&/目录|编号|发布记录/.test(ask);
  return '群里那张图不是我发的，是同学转的。最早是谁发布的，我没核实过。'+(directory?'你查的目录里没有这个编号，我也拿不出发布记录。':'');
 }
 if(asksPublisher&&!/不是问|没问|不问|不是说|培训费|报酬|工资|工时|课表|邮箱/.test(ask)&&
    /(?:群里|班群|同学群|原始消息|首发|招募图|招聘图)/.test(ask)&&/谁|找得到|你发|你转/.test(ask))
  return '群里那张图不是我发的，是同学转的。最早是谁发的我没核实过，原帖也没找到。';
 const current=subject(ask);
 const topic=current??subject(context);
 // Remove only known referents, leaving the actual predicate for a full match.
 const core=ask.replace(/[,?!]?(?:那|可)?(?:你怎么(?:会|可能)?不知道|你为什么不知道|(?:到底)?是?谁(?:最先|最早)?发的|(?:怎么|为什么|为啥)(?:(?:同学|班级)?群里)?(?:都|还)?(?:说|写|显示)?(?:是)?(?:别人|同学|其他人|人家)(?:转|转发|转来)(?:的)?)(?:呢|啊|吗)?$/,suffix=>/你.{0,5}发/.test(ask)&&suffix!==ask?'':suffix);
 const referent=core.replace(/(?:私聊|单独|刚才|之前)?(?:发给我|发我|给我发|发来|发过来)的(?=(?:这|那|一)?(?:份|个)?(?:文件|材料|附件|PDF|说明|岗前培训说明))/gi,'');
 const predicate=referent.replace(/(?:你们|我们|同学|班级)?群里(?:的)?|(?:这|那)?(?:一)?(?:个|条|份|张)?(?:兼职信息|招聘信息|招聘消息|群消息|招聘海报|招募图|招聘图|招聘|招募|原图|原帖|图|消息|附件|文件|岗位说明|培训说明|PDF)|(?:最早|最初|最先|刚才|之前|一开始|到底|究竟|难道|明明|亲自|本人|自己|私聊|,)/gi,'');
 const asksYou=/^(?:这|那|这个|那个|这条|那条|这张|那张)?(?:就|不就|还|也|不)?(?:是|是不是)?(?:你们?|您|老师)(?:不|又|才|就|也)?(?:是|是不是|不是|有没有)?(?:在)?(?:发(?:布)?|转发?|首发|贴)(?:过|出来|出去|来|给我|到|的|了){0,3}(?:吗|嘛|么|吧|呀|啊|呢)?$/.test(predicate);
 const asksWho=/^(?:这|那|这条|那条)?(?:是)?(?:谁|哪个人|哪个同学)(?:在)?(?:发(?:布)?|转发?|提供)(?:过|出来|出去|来|给你|给我|到|的|了){0,3}(?:呀|啊|呢)?$/.test(predicate);
 if(asksYou||asksWho){
  if(topic==='attachment')return '私聊里那份岗前培训说明是我发给你的。';
  if(topic!=='group')return '你指的是群里那张招募图，还是我私聊发给你的附件？';
  if(asksWho){
   if(/隔壁班群|没跟发布人聊过/.test(context))return '转发的同学说他也是从隔壁班群看到的。他没联系过原发布人，我也没找到首发那条。';
   return '群里是同学转的。至于最早发图的人，我没找到。';
  }
  if(/不是我.{0,8}(?:发|转)|我没往.{0,6}发/.test(last))return '我发给你的是私聊里的材料。你们群里那条消息是同学转的，我没在那个群里发过。';
  return '群里那张图不是我发的，是同学转的。'+(/没留意/.test(context)?'最早是谁发的，我没留意。':'最早是谁发的，我也没查到。');
 }
 if(generic.test(input.history.at(-1)?.content??'')&&/^(?:我说的是)?(?:群里那张|群里的|招募图|群里那张图|附件|私聊的|你发的附件)$/.test(ask)){
  return attachment.test(ask)?'私聊里那份材料是我发给你的。':'群里那张图不是我发的，是同学转的。最早是谁发的我不清楚。';
 }
 if(topic!=='group')return;
 if(/^(?:我|你|可以|能|可不可以|能不能|想|先|看|看看|看下|给我){0,8}(?:没(?:有)?裁(?:过|掉)?的|被裁掉的|裁掉的|完整的|原本的)(?:部分|那一截|那部分|图|原图|招募图)(?:吗|呢|么|吗啊)?$/.test(ask))
  return '我手里只有那张裁过的转发图，没找到最早的原图。裁掉的部分我也没看到。';
 if(/^(?:怎么|你怎么|你为什么|为什么你|为啥你|你为啥)(?:会|能|还|连这都|可能|也)?(?:不知道|没留意|不清楚|不记得|没注意)(?:是谁发的|谁发的|呢|啊|的)?$/.test(ask))
  return '我看到的也是别人转来的图，没看到最早那条消息。';
 if(/^(?:你|你们|您)(?:又|到底|究竟)?是(?:谁|干嘛的|做什么的|什么人|什么身份|负责什么的|什么角色)(?:呢|啊)?$/.test(ask))
  return input.checks?.includes('contact')?'我姓林，跟你聊这份兼职的是我。你查的名单里没有我，我也拿不出别的授权证明。':'我姓林，负责跟你聊这份兼职。群里转图的是你们同学。';
 if(/^(?:这张图|那张图|消息|你|你又|你是|你这张图|这张图你|你这图|你这消息|你那张图)(?:最早|最初|一开始|当初)?(?:是)?从哪(?:儿|里)?(?:来|看到|拿到|找来|得来|知道|收到|转来)(?:的|到的)?$/.test(ask))
  return '我也是看了别人转发的招募图，没看到原帖。';
 if(/^(?:有|能|可以|有没有|能不能)(?:把|给我|给我看|看看|发我|发一下|看到)?(?:最早那条消息|原帖|原始消息|首发记录)(?:发给我|给我看看|吗|么|呢)?$/.test(ask))
  return '我手里只有转发的那份，没找到最早的消息，暂时给不了你原帖。';
}

// Preserve the difference between a repost, the unknown original, and a private file.
export function validSourceReply(text:string,input:JobChatInput){
 const fact=jobSourceAnswer(input);
 if(!fact||generic.test(text)||/draft|fact|reply|question|薪资|工资|收款|缴费|岗位职责|报名|二维码|已确认|保证/i.test(text))return false;
 if(fact.startsWith('我手里只有那张裁过的'))return /裁|原图|完整的图/.test(text)&&/没|找不到|看不到|只有/.test(text)&&!/附件|培训|费用|298/.test(text);
 if(fact.startsWith('群里转来的图下半截'))return text===fact;
 if(fact.startsWith('你指的是'))return /群里/.test(text)&&/附件|私聊/.test(text)&&/[?？]/.test(text);
 if(fact.startsWith('私聊'))return /培训说明|附件|材料|文件/.test(text)&&/我.{0,6}发/.test(text)&&!/不是|没.{0,5}发|未.{0,4}发|群里|同学转|不清楚|不确定|不知道/.test(text);
 if(fact.startsWith('我姓林'))return /姓林|林老师/.test(text)&&(input.checks?.includes('contact')?/名单.{0,6}没有我|我不在.{0,10}名单/.test(text):/同学|兼职|群里/.test(text));
 if(/(?:工作室|公司|学校|官方|老师|负责人)(?:自己|亲自|直接|最早|最初|统一|正式|在群里|公开){0,3}(?:发布|发的|首发|发出|发了)|(?:首发|原始发布|最早发|最先发).{0,9}(?:工作室|公司|学校|官方)/.test(text))return false;
 if(fact.includes('你查的目录')&&!/(?:目录|编号|发布记录).{0,12}(?:没有|没查到|未查到|没找到|查不到|不在|找不到|没见|拿不出)|(?:没有|没查到|未查到|没找到|查不到|不在|拿不出).{0,10}(?:目录|编号|发布记录)/.test(text))return false;
 if(/(?:是我.{0,4}(?:发|转)|我(?:就是|本人|在群里|最早|最初|第一个|当时|亲自|自己|负责){1,4}(?:发|转)|我(?:发|转)(?:在群里|给同学|了|过))/.test(text.replace(/不是我|我没(?:有)?(?:在群里)?(?:发|转)/g,''))&&!fact.includes('私聊'))return false;
 if(/(?:最早|最先|首发).{0,8}是(?:我|他|她|同学|老师)|[张李王刘陈赵]同学|授权|编造|证明/.test(text))return false;
 if(/同学/.test(fact)&&!(/同学/.test(text)&&/转/.test(text)))return false;
 if(/不是我发的|没在那个群里发过/.test(fact)&&!/(?:不是我|我没|我不是|并非我|没在.{0,5}群里发)/.test(text))return false;
 // A question specifically excluding the initial author needs only the
 // forwarder. Never accept a guess about the original publisher.
 if(/(?:不是问|没问)(?:最初|最早|首发)/.test(input.text)&&/同学/.test(fact)
  &&/^(?:转给你的不是我[，,。]?(?:(?:群里)?那张图|群里)?是同学转的(?:[，,。]?(?:群里那张图也?)?不是我发的)?|群里那张图不是我发的[，,。]?是同学转的|群里那张图是同学转的[，,。]?不是我发的)[。.!！]?$/.test(text))return true;
 if(fact.includes('隔壁班群'))return /隔壁班/.test(text)&&/没|不/.test(text);
 return /没|不清楚|不知道|说不准|不确定|不太清楚|不了解|不记得|不晓得|不明白/.test(text)&&/首发|最早|最先|原帖|原始|谁先|一开始|群里发过/.test(text);
}
