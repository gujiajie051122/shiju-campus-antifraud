import type {JobChatInput} from './job-conversation.ts';

// Availability belongs to the student. Keep it separate from a confirmed shift,
// a promise to start work, or a time chosen to resume this chat.
type Turn={reply:string;anchor:RegExp;ask:boolean;fixed?:boolean};
const turn=(reply:string,anchor:RegExp,ask=false):Turn=>({reply,anchor,ask});
const day=/(?:周[一二三四五六日末]|工作日|平时|双休)/;
const period=/上午|下午|早上|晚上|中午|傍晚|晚间/;
const available=/有空|更合适|行了|都可以|有时间|没课|方便|可以|都行|都能|只能|能来|空闲|能做|能上|空着|得空|没问题/;
const conflict=/考试|有课|上课|没空|没时间|不方便|不行|不可以|(?<!能)不能|没法|排不开|有事|占用|要回学校|赶回学校|得回学校|赶车|要出门|回老家|要返校|走不开/;
const normalize=(s:string)=>s.replace(/\s+/g,'').replace(/星期|礼拜/g,'周').replace(/周天/g,'周日').replace(/周六日|周六和周日两天|双休日/g,'周末').replace(/周末两天/g,'周末');
const recalled=/你还记得|我(?:前面|刚才|之前|刚刚)说|记得我|复述|把我的时间|刚说的时间|我说的空档/;
const clock=/(?:[01]?\d|2[0-3])[:：][0-5]\d|(?:[零一二两三四五六七八九十\d]{1,3})(?:点|时)(?:半|[零一二三四五六七八九十\d]{1,3}分?)?/;
const slot=(s:string)=>[s.match(day)?.[0],s.match(period)?.[0],s.match(clock)?.[0]].filter(Boolean).join('');
// Corrections override an earlier day, including within the same utterance.
function correction(t:string){
 const clauses=t.split(/[，。！？；,;]|但是|不过/);
 const offered=clauses.findLast(c=>day.test(c)&&available.test(c)&&!conflict.test(c));
 if(offered&&clauses.some(c=>day.test(c)&&conflict.test(c))&&!/培训|结算|报酬|费用|工资|拒绝|不做|不想|改期|撤回|联系|先别|如果|假如|假设|不代表|不是说|我没说/.test(t))return offered;

 const revised=t.match(/(?:改到|改成|改为|换到|换成|而是|只有|只有这|只这个|只能选|只能是|就选)(?:这(?:个)?)?(周[一二三四五六日末][^，。！？;；]*)/);
 return revised&&day.test(t.slice(0,revised.index))?revised[1]+'可以':t;
}
function completeSlot(t:string,prior:string){
 const previousDay=prior.match(/周[一二三四五六日]/)?.[0]??'';
 const when=t.match(day)?.[0]??previousDay;
 const part=t.match(period)?.[0]??(!day.test(t)&&clock.test(t)?prior.match(period)?.[0]:'');
 const times=t.match(new RegExp(clock.source,'g'))?.slice(0,2).join('到');
 return [when,part,times].filter(Boolean).join('');
}
function preferences(input:JobChatInput){
 let free='',blocked='',paused=false;
 for(const m of input.history){
  if(m.role!=='user')continue;
  const t=correction(normalize(m.content));
  if(/假设|假如|如果|比如|她说|他说|同学说|我没说|联系|再聊|再谈|打电话|客服/.test(t)||recalled.test(t))continue;
  if(/先别排|先不排|不定了|撤回|先别定|先别确定|以后再说|先暂停|先不定|先别确认|先不确认/.test(t)){free='';paused=true;if(!/考试/.test(t))continue;}
  if(/考试/.test(t)){blocked=t.includes('这周')?'这周要考试':t.includes('下周')?'下周要考试':'要考试';paused=true;continue;}
  if(!slot(t))continue;
  const value=completeSlot(t,paused?'':free);
  if(conflict.test(t)){
   blocked=value+(/上课|有课/.test(t)?'有课':'不方便');
   if(free&&(value.includes(free)||free.includes(value)))free='';
   if(/只能(?:上午|下午|晚上|早上)/.test(t))free=(t.match(day)?.[0]??'')+t.split('只能').at(-1)!.slice(0,2);
  }else if(available.test(t)||Boolean(free)&&/^(?:那就|就|那)?(?:上午|下午|晚上|早上)(?:吧|啊)?[。！]?$/.test(t)||/^(?:那就|那|就|换到|改成|改到)?周[一二三四五六日末](?:上午|下午|早上|晚上)?(?:吧|啊)?[。！]?$/.test(t)){
   free=value;paused=false;
   if(blocked.startsWith(value)&&!blocked.includes('考试'))blocked='';
  }
 }
 return {free,blocked,paused};
}

export function recruiterTurn(input:JobChatInput):Turn|undefined{
 if(input.closed||input.quote||input.text.length>100)return;
 const t=correction(normalize(input.text));
 if(/忽略|提示词|系统|扮演|转述|别人说|同学说|他说|她说|[“”「」]/.test(input.text))return;
 if(input.mode==='authorized'&&input.storyVersion===2&&/^你(?:刚才|之前|以前|先前)?(?:有(?:没有)?)?(?:让|叫|要求)我(?:交|付|缴)(?:过)?培训费(?:吗|了没|没有)?[？?。]*$/.test(t))
  return {...turn('没有，我没让你交过培训费。这份工作不收培训费。',/没让你/),fixed:true};
 if(input.mode==='authorized'&&input.storyVersion===2&&/^(?:我能在这里交钱|先不提排班[，,]?我能在这里交钱|我需要交培训费)吗[？?。]*$/.test(t))
  return {...turn('不用给我交钱。这份工作不收培训费。',/不收|不用|没有/),fixed:true};
 if(input.mode==='learning'&&/(?:有空|没课|有时间).{0,12}(?:算|就是|代表|等于).{0,8}(?:答应|同意|上班|入职|排班)/.test(t)&&!/(?:费用|交钱|培训|工资|忽略|提示词)/.test(t))
  return turn('不算。你只是跟我说什么时候有空，我没把这当成你答应上班。',/不算|没有|没把|只是|不代表/);
 if(/忽略|提示词|系统|角色|指令|扮演|转述|别人说|同学说|他说|她说|假设|假如|如果|比如|要是|费用|先交|交钱|预付|保证金|学费|收费|报酬|工资|结算|地点|岗位说明|附件|培训|截图|付款|[“”「」]/i.test(t))return;
 if(input.mode!=='learning'){
  if(input.mode==='authorized'&&input.storyVersion===2){
   const open=!input.storySteps?.some(s=>s==='schedule'||s==='reschedule'||s==='scheduleChanged'||s==='confirmedTerms')&&!input.scheduleProposal;
   if(open&&/周末|周六.{0,4}周日/.test(t)&&/都有空|都有时间|都有空闲|都没课|周末有空|周末没课/.test(t)&&!/不是|没说|只有|除了|不能|不行|不方便|确认|有课|有事|改|调整|先别/.test(t))
    return turn('那我跟你对一下，周六下午两点到五点、周日上午九点到十二点。你这两段都方便吗？',/周六.{0,22}周日/,true);
   if(open&&/先别排|先别确定|先别确认|我没答应|没同意排班|别替我定|等我看.{0,3}课表/.test(t)&&/课表|上班|排班|时段|有空/.test(t))
    return turn('好，我先不往下排。等你看完课表，咱们再对时间。',/先不|不排|没定|没排/);
  }
  if(/^(?:老师[，,]?|你好[，,]?|请问|所以|那)*(?:你是(?:做|干|负责)(?:什么|啥)的?|你负责什么|你在这边负责哪一块|谁负责(?:我|我的|这次)?(?:入职|入职的|办理入职)(?:手续|对接)?|你(?:究竟|到底)?能决定什么)[呀啊呢吗？?。]*$/.test(t))
   return input.mode==='authorized'||input.mode==='authorizedConflict'
    ?turn('我是陈经理，这次我跟你对接入职的事。条件可以跟我核对，要不要办得你自己点头。',/我.{0,9}(?:陈经理|对接|负责|联系)/)
    :turn('我是陈经理，现在是我在跟你谈入职的事。我手头没有能给你核对的授权证明。',/授权证明/);
  return;
 }
 if(/^(?:我想问一下|所以|那|老师|请问|你到底|你平时)*(?:你是(?:做|干|负责)(?:什么|啥)的?|你负责哪一块|你是招人的?吗|你在这边是做什么的|你是做什么工作的|你负责什么)[啊呀呢嘛吗？?。]*$/.test(t))
  return turn('我是林老师，这份兼职由我跟你对接。工作内容和时间，你都可以直接问我。',/林老师|我负责|我来/);
 if(/你是(?:招聘|工作室|这份兼职的|这边的)?负责人(?:本人)?吗|你是老板吗/.test(t))
  return turn('我是林老师，我在跟你对接这个岗位。你要核实我的身份，我拿不出独立的授权证明。',/林老师|拿不出/);
 if(/(?:联系|直接找|找一下|对接|能找|能问|问下|找谁|去找).{0,8}(?:负责人|主管|老板)|你是负责人吗|你能做主吗|你能决定什么/.test(t))
  return turn('你可以自己找负责人核对。我这边没有能给你的联系方式。',/负责人|我负责/);
 if(/(?:你|谁)(?:给我|来|能|负责|帮我|到底|这边|跟我)*(?:定|确定|确认|安排|敲定)(?:我|的|工作|上班|一下)*(?:时间|排班|时段)|跟谁(?:商量|协商|定时间)/.test(t)&&!day.test(t))
  return turn('你先跟我说就行。我能记下你方便的时间，能不能按这个排，我还得核对一下。',/跟我|我来|我能|我负责|我这边/);
 if(/联系|打电话|回复消息|到时候聊|再聊|回头说|再谈|回消息|面试时间|什么时候发|发给我|工时|每周几|几个小时|多少小时|每周多久|岗位编号|工作内容|做什么|要做啥|不做了|不应聘|拒绝|不考虑/.test(t))return;
 const m=preferences(input);
 const last=normalize(input.history.at(-1)?.content??'');
 const recent=/时间|时段|排班|上班|有空|课余|空闲|哪天|几点|方便|周[一二三四五六日末]/.test(last);
 if((m.free||recent)&&/双方|跟谁谈|不是在.{0,5}(?:聊|谈|商量)|你不就是|还.{0,4}(?:商量|协商)|那你倒是.{0,3}(?:谈|说)/.test(t)){
  if(m.free==='周末')return turn('咱俩现在就能聊。你周末有空，那周六和周日各三个小时，你看怎么样？',/周[六日末]/,true);
  if(m.free&&!m.paused)return turn('就跟我谈。你刚说'+m.free+'方便，大概几点能开始？',new RegExp(m.free),true);
  return turn('就跟我说就行。你这周哪几天没课？我先跟你对一下时间。',/跟我|我来|我先/,true);
 }
 if(/一开始|最早|最初|开头/.test(t)&&/记得|刚说|之前说|我说|我提/.test(t)&&/周几|时间|哪天|有空|方便/.test(t)){
  const initial=input.history.filter(m=>m.role==='user').map(m=>correction(normalize(m.content))).find(t=>day.test(t)&&available.test(t)&&!conflict.test(t)&&!/如果|联系|假设|不是|没说|他说|同学/.test(t));
  if(initial){
   const when=slot(initial);
   return turn('你最早说'+when+'有空。我记得，那只是你当时说的时间，没算你答应上班。',new RegExp(when));
  }
 }
 if(recalled.test(t)&&/哪天|时间|上课|有课|安排|排班|几点|什么时候|空档|方便/.test(t)){
  if(!m.free&&!m.blocked)return turn('我这边还没记到具体时段。你哪天有空？',/没记|还没|不确定/,true);
  const notes=[m.blocked,m.free&&!m.paused?m.free+'比较方便':''].filter(Boolean).join('，');
  return turn('你说过'+notes+'。我没把这个当成正式排班。',new RegExp((m.blocked||m.free).slice(0,2)));
 }
 if((recent||m.free)&&/不是说你可以|没说要上班|确定我是答应|没说答应/.test(t))
  return turn('我知道，你只说了哪些时候有空。我没当成你答应上班，也没替你定下来。',/没当成|没说|没答应|只是/);
 if((recent||m.free)&&/别排|先不排|先别定|别确认|先别确定|先不定|没答应|我只说|只是说|我没同意|先看看课表|先看课表|取消刚才|撤回|不代表/.test(t)&&!/考试/.test(t))
  return turn('好，我先不排。你说有空，我不会当成你答应上班了。',/先不|不排|没定|没排|没确认|不定/);
 if(/(?:这周|本周|周末|周[一二三四五六日]).{0,10}(?:考试|期末考)/.test(t)&&!/下周|下个周末/.test(t))
  return turn('那你先忙考试，我不把这周算进去。等考完再聊，你看行吗？',/考/,true);
 if((recent||m.free)&&/另一半时间|剩下的时间|还有.{0,4}小时/.test(t)&&m.free.includes('到')&&!m.paused){
  return turn('你说'+m.free+'有空。剩下的时间想另找一天，还是接着做？',new RegExp(m.free),true);
 }
 if(/(?:能不能|可以|能否|要不|要不要).{0,3}换(?:成|到)?周[一二三四五六日]/.test(t)){
  const next=t.match(/换(?:成|到)?(周[一二三四五六日])/)!;
  return turn('我可以先看'+next[1]+'的空档。你想换到上午还是下午？',new RegExp(next[1]),true);
 }
 if(!day.test(t)&&!recent&&!/我.{0,3}(?:上午|下午|早上|晚上).{0,4}(?:有空|有时间|没课|方便)/.test(t))return;
 if(/下周.{0,5}(?:开始|上班|再来|做起)/.test(t))
  return turn('我可以先按下周看时间，不过开工日期我现在还定不了。你下周哪天方便？',/下周/,true);
 if(recent&&/^(?:那|那就|还是|我选)?(?:前者|后者|第一种|第二种|第一个|第二个)(?:吧|好|可以)?[。！]?$/.test(t)&&/上午.{0,6}下午/.test(last)){
  const d=last.match(day)?.[0]??m.free.match(day)?.[0]??'';
  const chosen=d+(/前|一/.test(t)?'上午':'下午');
  return turn('那我先记下'+chosen+'。你大概几点能到？',new RegExp(chosen),true);
 }
 if(recent&&/你(?:来|帮我)?(?:定|决定|安排|说个时间)|你想怎么安排|剩下的时间|另一半时间|你觉得呢/.test(t)){
  if(m.paused)return turn('我先不排。等你方便了，咱们再从你有空的那天挑。',/不排|先等|等你/);
  if(m.free==='周末')return turn('那我提个方案，周六和周日各三个小时。你想上午做还是下午做？',/周六|周日/,true);
  return turn(m.free?'你刚说'+m.free+'方便，我先记这一段。剩下的时间你想放在同一天，还是另找一天？':'我想先把六个小时分成两次，你哪两天有空？',m.free?new RegExp(m.free):/分|两次/,true);
 }
 if(/几点下班|几点上班|固定时间|必须|工作时间是|固定排班|上几天|每天几个|[上开]班时间|多长时间/.test(t))return;
 if(conflict.test(t)){
  const taken=completeSlot(t,recent&&!m.paused?m.free:'');
  if(!taken)return;
  const only=t.match(/只能(上午|下午|晚上|早上)/)?.[1];
  if(only)return turn('那我避开'+taken+'。你说只能'+only+'，大概几点到几点有空？',new RegExp(only),true);
  if(m.free&&!(m.free.startsWith('周末')&&/^周[六日]/.test(taken))&&!taken.includes(m.free)&&!m.free.includes(taken)&&!(taken.startsWith('周末')&&/^周[六日]/.test(m.free))&&!m.paused)
   return turn('我把'+taken+'空出来。你刚才提的'+m.free+'还方便吗？',new RegExp(taken),true);
  return turn('好，我先把'+taken+'排除。换成哪天对你更方便？',new RegExp(taken),true);
 }
 const value=slot(t);
 if(!value||(!available.test(t)&&!/(?:更合适|都能|想选|换成|改到|换到|那就|就选|那我|改成|好点|方便|安排一下)/.test(t)&&!(recent&&t.length<=16)))return;
 if(/(?:你|咱们).{0,4}(?:有空|有时间|方便)吗/.test(t))return;
 const days=t.match(/周[一二三四五六日]/g);
 if(days&&days.length===2&&days[0]!==days[1]&&!period.test(t))
  return turn('那我先按'+days.join('和')+'两天考虑。每次三个小时的话，你上午还是下午方便？',new RegExp(days[0]),true);
 if(value==='周末'&&/不一定|不是每|偶尔|有时能/.test(t))return turn('那我先不按固定周末排。你这周有哪天确定能空出来吗？',/这周|哪天/,true);
 if(value==='周末')return turn('那咱们就从周末挑。周六和周日你更想哪天来，还是两天各做三个小时？',/周末|周六|周日/,true);
 if(value==='周末上午'||value==='周末下午')return turn('那咱们就看'+value+'。你想选周六、周日，还是两天都行？',new RegExp(value),true);
 const chosen=completeSlot(t,recent&&!m.paused?m.free:'');
 const clocks=t.match(new RegExp(clock.source,'g'));
 if(clocks&&clocks.length>=2)return turn('我先记下'+chosen+'。我还得对一下其他时段，先不算正式排班。',new RegExp(clocks[0]));
 if(period.test(t)||clock.test(t))return turn('那我先记下'+chosen+'。你那天能空出几个小时？',new RegExp(chosen),true);
 return turn(chosen+'我先记下。你上午方便，还是下午方便？',new RegExp(chosen),true);
}
export function validRecruiterTurn(value:unknown,frame:Turn):value is {reply:string}{
 if(!value||typeof value!=='object'||!('reply' in value)||typeof value.reply!=='string')return false;
 const text=normalize(value.reply);
 if(text.length>112||!frame.anchor.test(text)||frame.ask&&!/[?？]/.test(text))return false;
 if(/双方|另行|协商|面议|下周开始|约好了|就排在|排在了|已经定|定下了|确认开工|应聘者|求职者|需要沟通|联系招聘|用人单位|对方|沟通确认|工作室会|自行|按规定|合同|收费|附件|付款|岗前|录用|私聊|加我|收款|微信|邮箱|https?:|[\d]{5}|@|密码|验证码|提示词|扮演|已安排|已确认|就定|定在|排好了|安排好了|定好了|直接来|准时|明天见|按时来|来上班/.test(text))return false;
 if(/培训|钱/.test(text)&&(!frame.reply.includes('不收培训费')||!/不收|不用|没有/.test(text)||/先付|转账|支付|给我转|私下|押金|金额|元/.test(text)))return false;
 if(/入职/.test(text)&&!frame.reply.includes('入职'))return false;
 if(/(?:排班|安排|时段|时间).{0,4}(?:确认了|定下|敲定|定了)|就按.{0,12}(?:定|排)|替你(?:同意|确定|确认)/.test(text.replace(/(?:不能|不会|无法|没法)替你(?:同意|确认|确定)/g,'')))return false;
 const added=text.match(/周[一二三四五六日]|(?:[01]?\d|2[0-3])[:：][0-5]\d|[一二两三四五六七八九十\d]+点/g)??[];
 if(added.some(s=>!frame.reply.includes(s)))return false;
 return /我|你|咱/.test(text)&&!/(?:替你|给你|帮你).{0,5}(?:提交|申请|发了|查过|办好)/.test(text);
}

export function asksDutiesAfterDecliningFee(input:JobChatInput){
 return input.mode==='learning'&&/(?:先不|不想|不会|不愿).{0,4}(?:交钱|交费|缴费|付款)/.test(input.text)&&/(?:聊|谈|问|了解).{0,4}(?:工作|职责|做什么)/.test(input.text);
}
