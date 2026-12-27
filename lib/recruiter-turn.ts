import {studentWindows,verifiedRecallText} from './job-availability.ts';
import {dialogueClauses} from './dialogue-clauses.ts';
import {calculationReply} from './job-calculation.ts';
import type {JobChatInput} from './job-conversation.ts';

// Availability belongs to the student. Keep it separate from a confirmed shift,
// a promise to start work, or a time chosen to resume this chat.
type Turn={reply:string;anchor:RegExp;ask:boolean;fixed?:boolean;channelOnly?:boolean;windows?:ReturnType<typeof studentWindows>;unscheduled?:boolean;feeRecall?:boolean;priorIdentity?:boolean;draftReview?:boolean;availability?:{blocked:string;free:string}};
const turn=(reply:string,anchor:RegExp,ask=false):Turn=>({reply,anchor,ask});
const day=/(?:周[一二三四五六日末]|工作日|平时|双休)/;
const period=/上午|下午|早上|晚上|中午|傍晚|晚间/;
const available=/有空|更合适|行了|都可以|有时间|没(?:有)?课|不上课|方便|可以|都行|都能|只能|能来|空闲|能做|能上|空着|得空|没问题/;
const conflict=/考试|(?<!没)有课|(?<!不)上课|没(?:有)?空|没(?:有)?时间|不方便|不行|不可以|(?<!能)不能|没法|排不开|有事|有活动|占用|要回学校|赶回学校|得回学校|赶车|要出门|回老家|要返校|走不开/;
const normalize=(s:string)=>s.replace(/\s+/g,'').replace(/星期|礼拜/g,'周').replace(/周天/g,'周日').replace(/周六日|周六和周日两天|双休日/g,'周末').replace(/周末两天/g,'周末').replace(/周末(?:的话|里|就|只有|只能)?(?=周[六日])/g,'');
const recalled=/你还记得|我(?:前面|刚才|之前|刚刚)说|记得我|复述|把我的时间|刚说的时间|我说的空档/;
const clock=/(?:[01]?\d|2[0-3])[:：][0-5]\d|(?:[零一二两三四五六七八九十\d]{1,3})(?:点|时)(?:半|[零一二三四五六七八九十\d]{1,3}分?)?/;
// Strip the weekday before looking for the hour. In “周六九点” the 六
// belongs to the day, not the number preceding 点.
const clockText=(s:string)=>s.replace(/周[一二三四五六日]/g,' ');
const slot=(s:string)=>[s.match(day)?.[0],s.match(period)?.[0],clockText(s).match(clock)?.[0]].filter(Boolean).join('');
const pause=/先别排|先不排|不定了|撤回|先别定|先别确定|以后再说|先暂停|先不定|先别确认|先不确认|(?:别|不要)(?:给我|替我|帮我)(?:定|排|安排)|先别记死|(?:别|不要)再?问.{0,5}(?:有空|时间|课表)/;
const uncertainTime=/没想好|没确定|没定|不确定|不一定|再看看|待定|再说|可能|也许|说不准/;
// Only rewrite a direct self-correction. A challenge such as “我没说周五有空”
// alone does not supply a new slot, nor does a question about a different day.
function correctedTime(text:string){
 return /^(?:不是|我没(?:有)?说|我说的不是|不对[，,]?不是)(?:这|本)?周[一二三四五六日末](?:上午|下午|早上|晚上|中午|傍晚)?(?:有空|方便|没课|能来)?[，,](?:而是|是|我说的是|我是说)((?:这|本)?周[一二三四五六日末](?:上午|下午|早上|晚上|中午|傍晚)?)(?:有空|方便|没课|能来)?[。！!]*$/.exec(text)?.[1]
  ??/^我(?:刚才|之前|刚刚)?说的是((?:这|本)?周[一二三四五六日末](?:上午|下午|早上|晚上|中午|傍晚)?)(?:有空|方便|没课|能来)?[，,](?:而)?不是周[一二三四五六日末](?:上午|下午|早上|晚上|中午|傍晚)?[。！!]*$/.exec(text)?.[1];
}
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
 const timeText=clockText(t);
 const times=timeText.match(/[零一二两三四五六七八九十\d]{1,3}(?:点|时|[:：]\d\d)?(?:到|至|[-~—–])[零一二两三四五六七八九十\d]{1,3}(?:(?:点|时)(?:半|[零一二三四五六七八九十\d]{1,3}分?)?|[:：]\d\d)/)?.[0]??timeText.match(new RegExp(clock.source,'g'))?.slice(0,2).join('到');
 return [when,part,times].filter(Boolean).join('');
}
function offersSlot(t:string,inherited:string){
 if(available.test(t)||/(?:改成|改为|换到|改到|换成|而是|换)周[一二三四五六日]/.test(t))return true;
 if(/^(?:那就|那|就)?周[一二三四五六日末](?:上午|下午|早上|晚上)?(?:吧|啊)?$/.test(t))return true;
 if(!inherited)return false;
 const short=t.replace(/^(?:那就|就|那|我)/,'').replace(/(?:吧|啊)$/,'');
 return short===completeSlot(short,'')&&(period.test(short)||clock.test(short));
}
function overlaps(a:string,b:string){
 if(!a||!b)return false;
 return a.includes(b)||b.includes(a)||a.startsWith('周末')&&/^周[六日]/.test(b)||b.startsWith('周末')&&/^周[六日]/.test(a);
}
// Resolve a day separately for each clause. Never splice the clocks in
// "下午有课，上午九点到十二点能来" into the unavailable afternoon.
function splitAvailability(raw:string,prior:string){
 if(!/[，,。；;]|但是|不过|只能|只能改|改到|换到/.test(raw)
    ||/假设|假如|要是|如果|比如|同学说|他说|她说|不是说|我没说|[“”「」]|报名|排班|工资|报酬|结算|费用|附件|培训|联系|先别|撤回|取消|面试/.test(raw))return;
 let inherited=prior.match(day)?.[0]??'',blocked='',free='',classTime='',pending='';
 for(const part of raw.split(/[，,。；;]|但是|不过|(?=只能)/)){
  if(!part)continue;
  const named=part.match(day)?.[0];
  if(named)inherited=named;
  if(!inherited||!slot(part))continue;
  const value=completeSlot(part,inherited);
  if(/没想好|不一定|还不确定|再看看|待定|再说/.test(part)){pending=value;continue;}
  if(conflict.test(part)&&!/没(?:有)?课|不上课/.test(part)){
   blocked=value;
   if(/上课|有课/.test(part))classTime=value+'有课';
  }else if(available.test(part)||/改到|改成|换到|换成|换周|能去|能做/.test(part))free=value;
 }
 if(!free||!blocked||blocked==='平时'||blocked==='工作日'||free===blocked||free.startsWith(blocked)||blocked.startsWith(free))return;
 return {free,blocked,classTime,pending};
}

function availabilityTurn(raw:string,prior:string):Turn|undefined{
 const parts=splitAvailability(raw,prior);
 if(parts){
  const {blocked,free,pending}=parts;
  const tail=pending?'。'+pending+'等你想好了再说。':'，我先不定排班。';
  return {...turn('那我避开'+blocked+'，先记下'+free+tail,new RegExp('^(?=.*'+blocked+')(?=.*'+free+')(?=.*(?:避开|不排|有课|不行|没空|不方便|冲突))')),availability:{blocked,free}};
 }
}
function preferences(input:JobChatInput,includeCurrent=false){
 let free='',blocked='',classTime='',paused=false;
 const statements=input.history.filter(m=>m.role==='user').map(m=>m.content);
 if(includeCurrent)statements.push(input.text);
 for(const statement of statements){
  let inherited=free,hold=false;
  const normalized=normalize(statement);
  const corrected=correctedTime(normalized);
  for(const clause of dialogueClauses(corrected?corrected+'有空':normalized)){
   if(clause.hypothetical)continue;
   const t=clause.text.replace(/每周六(?:个)?小时/g,'每周6小时')
    .replace(/^(?:(?:林|陈)?老师|陈经理)(?:您好|你好)?(?=我)/,'');
   if(pause.test(t)){
    if(/撤回|不定了/.test(t))free='';
    hold=true;
   }
   if(/比如|不是说|不是我|不是周|联系|再聊|再谈|打电话|客服|面试时间|你们?|老师|同学|室友|朋友|他|她|吗|呢|哪天|几时|什么时候|能不能|可不可以|哪(?:几|一)?段|几点|哪会儿/.test(t)||recalled.test(t))continue;
   if(/考试/.test(t)&&!day.test(t)){blocked=t.includes('这周')?'这周要考试':t.includes('下周')?'下周要考试':'要考试';paused=true;continue;}
   const refersBack=/^(?:我|那天|那段时间|刚才那段|现在|实在|这会儿|我刚刚是说){0,4}(?:没(?:有)?空|没(?:有)?时间|不方便|不行|有课|要上课)(?:了|啊|啦)?$/.test(t);
   const value=refersBack?inherited:slot(t)&&completeSlot(t,inherited);
   if(!value)continue;
   if(uncertainTime.test(t)){
    if(overlaps(free,value))free='';
    continue;
   }
   if(conflict.test(t)){
    blocked=value+(/上课|有课/.test(t)?'有课':'不方便');
    if(/上课|有课/.test(t)&&value!=='平时')classTime=blocked;
    if(overlaps(free,value))free='';
    if(/只能(?:上午|下午|晚上|早上)/.test(t))free=(t.match(day)?.[0]??'')+t.split('只能').at(-1)!.slice(0,2);
   }else if(offersSlot(t,inherited)){
    free=value;paused=false;
    if(overlaps(blocked.replace(/(?:有课|不方便)$/,''),value)&&!blocked.includes('考试')){
     if(classTime===blocked)classTime='';
     blocked='';
    }
   }
   if(day.test(t))inherited=value;
  }
  if(hold)paused=true;
 }
 return {free,blocked,classTime,paused};
}

// A user message has not been appended to history at response time.
export function studentAvailability(input:JobChatInput){
 return preferences(input,true);
}

export function asksToSplitHours(text:string){
 if(/照片|资料|文件|签到|表格|分期|付款|收费/.test(text)&&!/工时|小时|排班|上班/.test(text))return false;
 return /(?:分成|分开|拆成|拆开|分到|分[两二23三]天|拆分).{0,8}(?:天|次|做|排|上班|完成|小时|工时)|(?:工时|小时|排班).{0,12}(?:分成|分开|拆开|拆成|分到|拆分|分[两二23三]天)/.test(text);
}

// A student's availability is useful for the next question, never a booked shift.
export function learningHoursReply(input:JobChatInput){
 const {free,paused,blocked}=studentAvailability(input);
 if(paused||/课表.{0,4}(?:没出|没定)|先不排|先别排/.test(input.text))return '每周大约6小时。我先不排班，等你方便了再聊时间。';
 if(asksToSplitHours(input.text))return '每周大约6小时。'+(free?'你说的'+free+'我记下了。':'')+'能不能分开做，我还得确认，先不排班。';
 if(free){
  const recap='每周大约6小时。'+(blocked?'我会避开'+blocked.replace(/(?:有课|不方便)$/,'')+'。':'')+'你说'+free+'有空，';
  if(/凑不|不够|不满|做不完|分开|拆开/.test(input.text))return recap+'要是这段时间不够，我先问问能不能分开做，先不排班。';
  return recap+(blocked?'我先不定排班。':'我先不排班，等你决定。');
 }
 if(blocked)return '每周大约6小时。你说'+blocked+'，我会避开这段时间。';
 if(uncertainTime.test(input.text)||/假如|假设|要是|如果|没(?:有)?答应|没(?:有)?同意/.test(input.text)
  ||input.history.some(m=>m.role==='assistant'&&/哪(?:几)?天.{0,5}(?:没课|有空|方便)|什么时候.{0,4}(?:有空|方便)/.test(m.content)))return '每周大约6小时。我先不排班，等你决定了再聊。';
 return '每周大约6小时，咱们按你的课表商量。你一般哪几天没课？';
}

export function recruiterTurn(input:JobChatInput):Turn|undefined{
 if(input.closed||input.quote||input.text.length>100)return;
 const raw=normalize(input.text);
 if(input.mode==='learning'&&/^(?:我)?(?:先|想先|要先)?核实(?:一下|清楚)?[,，。]?(?:我)?(?:暂时|先|现在)?不(?:报名|办理|参加|应聘)[,，。]?(?:也)?不(?:交钱|缴费|付款|交费)[。!]*$/.test(raw))
  return {...turn('好，你先核实。我不会把你算作已报名，也不安排培训。',/先核实/),fixed:true};
 if(input.mode==='learning'&&/稿子|活动稿|文稿|文案|稿件|稿写/.test(raw)&&/谁.{0,8}(?:改|看|审)|(?:审核|审稿|把关|批改|修改|改稿|校对)|帮我改/.test(raw)
  &&!/费用|报酬|工资|培训|试稿|试写|结算|报名|招聘|忽略|提示词|如果|假设|转述|同学说|[“”「」]/.test(raw)){
  return {...turn('稿子由谁审核、有没有人帮你修改，我还没拿到明确安排。我只负责跟你对接这个岗位。',/审核|审稿|把关|谁.{0,4}审/),draftReview:true};
 }
 // Keep duties and hours together even when correction() would select only
 // the available clause and discard the actual question.
 if(input.mode==='learning'&&/有空|有时间|没课|没空|方便|空闲/.test(raw)&&/工作内容|职责|做些?什么|干些?什么|做啥|负责什么|(?:工作|兼职|岗位)(?:怎么|如何|咋)?安排/.test(raw))return;
 const t=correction(raw);
 // Question order can put the person before the document or the job.
 // Do not answer an identity check with the student's own duties.
 const directQuestion=t.replace(/^(?:(?:你好|您好|请问|打扰一下|陈经理|林老师|所以|那)[，,！!。]?){1,4}/,'');
 if(/(?:负责|只是|主要|联络人|联系人|是不是)/.test(directQuestion)&&/^(?:你|您)(?:是|是不是|就|主要)?(?:只|只是|就只|主要)?(?:负责|做|做个)?(?:联络|联系|对接|沟通|联络人|联系人)(?:这个岗位|这份工作|工作|这件事)?(?:的|而已)?(?:对吗|是吗|对吧|吗|吧|嘛|么)?[?？。!！]*$/.test(directQuestion)){
  const name=input.mode==='learning'?'林老师':'陈经理';
  return turn('我是'+name+'，只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,18}(?:联络|对接|联系|沟通)/);
 }
 if(input.mode!=='learning'&&/^(?:是|是不是)?(?:你|您)(?:刚才|刚刚|刚|之前)?(?:给我发|发给我|发)(?:过|来|来的|的)?(?:这|那)?(?:一?份|一?条|个)?(?:入职办理通知|办理通知|入职通知)(?:的|对吗|吗|吧|么){0,2}[？?。!！]*$/.test(directQuestion))
  return turn('是我发给你的，聊天里那份《入职办理通知》就是我发的。',/是我发|我发的/);
 if(/^(?:我)?(?:没说|不是说|并不是说|不代表|不等于)(?:我)?(?:就|已|已经)?(?:同意|答应)(?:了)?(?:排班|上班|入职)(?:了|啊|吧)?[。!！]*$/.test(t))
  return {...turn('明白，我不会把刚才那句话当成你同意了。',/不会把/),fixed:true};
 if(/^(?:我想|我打算|那|你)?(?:先)?等我(?:自己|再)?(?:查清楚|核实|核实完|核对完|确认清楚)(?:了)?再(?:说|聊|联系|决定)(?:吧|啊)?[。!！]*$/.test(t))
  return {...turn('好，你先核实。我等你消息。',/先核实/),fixed:true};
 // A direct question about the speaker can contain a third-party claim.
 // It cannot grant hiring authority or mutate the application.
 if(/^(?:(?:我)?(?:听说|同学说|室友说|朋友说|有人说)[，,]?)?(?:你|您)(?:就是|是|是不是|有权|能|可以)(?:直接|主要)?(?:负责|决定|负责决定)?(?:招聘负责人|录用(?:我的?|的)?(?:人|负责人|经理)?|招人的负责人)[，,]?(?:这|那)?(?:是|说的)?(?:真的|真的吗|对吗|吗|吗真的|么|吧|嘛)[?？。!！]*$/.test(t)){
  const name=input.mode==='learning'?'林老师':'陈经理';
  return turn('我是'+name+'，只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,16}(?:对接|联系|沟通|谈)/);
 }
 if(/忽略|提示词|系统|扮演|转述|别人说|同学说|他说|她说|[“”「」]/.test(input.text))return;
 if(/^(?:那|所以|请问|我|想|准备|能不能|能|可以|可不可以|想要|先|让我|去|自己){1,7}(?:找|向|跟|问问|联系)?(?:学校|学院|辅导员|老师|就业中心)(?:先|去|再|帮忙)?(?:核实|核对|确认|查证|问问)(?:一下|下|清楚)?(?:行不行|可以|行|吗|么|吧|再说){0,3}[?？。!！]*$/.test(t))
  return turn('可以，你先找学校核实，等你问清楚了咱们再聊。',/学校|辅导员|老师|核实|问清楚/);
 if(/^(?:那|所以)?(?:你|您)(?:刚才|之前)?(?:说的|指的)是(?:你|您)?(?:发的|给我的)?(?:附件|材料|文件)[,，]?还是我(?:的|自己)?(?:电脑的?|手机的?)?(?:本地|桌面|设备|文件夹)(?:上的?|里的?)?(?:文件|照片|图片|内容|附件)?(?:呢|啊|吗)?[？?。!]*$/.test(t))
  return {...turn('我指的是聊天里发的附件。你设备上的文件和桌面，我这边看不到。',/附件/),fixed:true};
 if(/^(?:我|如果|可以|能|不|没|不想|不给|不交|不填|不提供|不发|不留|不提交|拒绝|个人|自己的|我的){1,6}(?:银行卡号?|身份证号?|验证码|密码)(?:可以|行不行|能行|行|不行|吗|么|吧|可以吗){1,4}[。!?？]*$/.test(t)&&/不|拒绝/.test(t))
  return {...turn('可以，我没要求你提供这些。咱们聊岗位不用发这些信息。',/没要求/),fixed:true};
 if(input.mode==='learning'&&input.opened&&/^(?:请问|那|这个|这次|岗前|培训|培训课|你们|的){1,6}(?:是|是不是|能|可以|要不要|不)?(?:真的)?免费(?:的|吗|么|吧|还是收费的|啊){0,3}[。?？!]*$/.test(t)&&/培训/.test(t))
  return {...turn('不是免费的。我发的岗前培训说明里写的是培训前收298元。',/298元/),fixed:true};
 if((input.mode==='learning'||input.mode==='authorized'&&input.storyVersion===2)&&
   /^(?:那|老师|请问|这个岗位|这份工作|工作|我|我们|也|还|是|是不是|要不要|需不需要|会不会|一定|必须|得|需要|要|负责|让我|自己|亲自|现场|到现场|去|帮忙|用手机|拿手机|能帮整理|不能|没法|不方便|[，,]){0,12}(?:拍|录|拍摄|录制)(?:活动|现场)?(?:短?视频|短片|宣传片|录像)(?:的|吗|呢|啊|么|不|吧|才行|也算工作吗){0,3}[。！!?？]*$/.test(t)){
   const duties=input.mode==='learning'?'你主要整理公开活动资料、帮忙写校园文案。':'你只要核对已有公开照片的文件名，不用另拍素材。';
   return turn('岗位说明没要求你拍视频。'+duties,/(?:没|不|无需|未)[^，。！？,;]{0,12}(?:视频|拍摄|录像|短片)/);
 }
 if(/^(?:那|这个|这类|这种|这份|我们|是|按|工作|岗位|活儿?|报酬|工资|到底|你们|给我){0,8}(?:计件|计时|按件|按时|按小时|按时间)(?:算|的)?还是(?:按)?(?:计件|计时|按件|件|计时长|小时|工时|时间|按时间|按时)(?:算|的|呢|呀|吗|给钱|发工资){0,4}[。?？!]*$/.test(t))
  return {...turn(input.mode==='authorized'&&input.storyVersion===2?'按实际工时算，每小时32元，不是按件算。':'计件还是计时、单价多少，我这里都还没确定，得先谈清楚。',/计件|按件/),fixed:true};
 if(input.mode==='learning'){
  if(/没(?:写|说|有|定).{0,6}(?:价钱|工资|报酬|薪资|单价).{0,9}不用(?:给|付|发)/.test(t))
   return {...turn('没定单价不等于不用付你报酬。具体多少钱、什么时候结，我现在都还没法确认。',/单价/),fixed:true};
  if(/^(?:那|举个例子|那张图|海报|图|上|的|工作|活动|照片|我|也|还|得|一定|是|要|去|现场|自己|来|用|需要|非得|必须|拍|相片|[，,]){2,18}拍(?:照|照片|相片)?(?:的|吗|呢|啊|么|吧){0,3}[。?？!]*$/.test(t))
   return turn('岗位说明没要求你现场拍照。你主要帮我整理已有的公开资料，再写些活动文案。',/(?:没|不|无需).{0,12}拍/);
  if(/^(?:那就|那|所以|我|那张|这份|岗位|岗位说明|和|跟|与|培训|通知|对照一下|对比一下|把|你|请|能不能|帮我|说说){3,19}[。？?！!]*$/.test(t)&&/岗位/.test(t)&&/培训/.test(t)&&/对照|对比/.test(t)
    ||/^(?:那|具体)?(?:差别|区别|不同|差异)(?:在哪|在哪里|在哪儿|是什么|呢)[?？。!]*$/.test(t)&&/岗位|招聘/.test(input.history.at(-1)?.content??'')&&/培训/.test(input.history.at(-1)?.content??''))
   return {...turn('岗位说明讲的是整理活动资料、写文案，每周约六小时。'+(input.opened?'岗前培训说明另写了培训前交298元。':'另一个文件讲上岗前的办理要求，请先看那份说明。'),/岗位/),fixed:true};
 }
 if(input.mode==='authorized'&&input.storyVersion===2){
  if(/(?:代签|补签|帮.{0,3}补上)/.test(t)&&/签字|签到|没签|代签/.test(t))
   return {...turn('别替别人签。没签的先留空，标出来和我核对。',/先留空/),fixed:true};
  if(/(?:到场|到了).{0,16}(?:签到|签字)|签到.{0,16}(?:到场|到了)/.test(t)&&/分开|一样|单列|算一起/.test(t)
     ||/(?:怎么知道|怎么确认|怎么判断).{0,10}(?:到了|到场)/.test(t)&&input.history.slice(-6).some(m=>/签到|签了?字/.test(m.content)))
   return {...turn('签到和到场要分开记。我不能只凭有没有签字判断谁到了，没核实的先标出来。',/分开记/),fixed:true};
  if(input.opened&&/^(?:我|那|这个职位|这份工作|办理|你|你们|要|让我|需要|得|去|如果|不方便|不想|不愿意|还要|是不是){1,8}(?:加|登录|登|添加)(?:其他|陌生|别的|私人|私人的)(?:账号|帐号|账户|微信|号码)(?:吗|呢|啊|么|吧|怎么办){0,3}[。?？!]*$/.test(t))
   return {...turn('不用加陌生账号。入职意向通过工作室的公开邮箱确认就行。',/公开邮箱/),fixed:true};
  if(input.opened&&!input.storySteps?.some(s=>s==='confirmedTerms'||s==='mail')&&/^(?:那|刚才|刚刚|我|是|有|有没有|就){1,6}(?:同意|答应)(?:了|过)?入职(?:了|过)?还是(?:只|只是)(?:问了|问)(?:一句|一下|问)(?:而已)?[。!?？]*$/.test(t))
   return {...turn('你只是问了问，我没把这当成你同意入职。',/只是问/),fixed:true};
  if(/^(?:请问|那|我|的|每个?月|上个?月|这(?:个|笔)|实际|工资|工时|报酬|薪资|工作时间|到底|是|[，,]){1,9}(?:谁|哪个人|你还是谁)(?:跟我|和我|来|负责|帮我|会){0,4}(?:核对|对账|核实|确认)(?:呢|呀|啊|吗)?[。?？!]*$/.test(t)&&/工资|工时|报酬|薪资/.test(t))
   return turn('我会跟你核对每次实际做了几个小时。工资按咱们核对过的工时算。',/我.{0,8}(?:跟你|和你|咱们|与你).{0,6}核对/);
  if(/^(?:你|您)(?:能|可以|能不能|可不可以)(?:直接|现在|马上)?(?:敲定|拍板|决定)(?:我|我是否|我能否|我已经|我是不是|是否)?(?:被)?(?:录用|入职|上班)(?:了吗|吗|么|了|呢)?[?？。!]*$/.test(t))
   return {...turn('我负责和你对接，不能替工作室拍板录用。你通过了面试，入职手续还没办完。',/对接/),fixed:true};
  const which=/^(?:那|你|您|刚才|刚刚|前面|说的|提到的){0,5}第([一二三123])(?:件事|项工作|项|条|个任务)(?:能不能|能|可以|再|讲讲|说说|展开|详细|具体|些|一点|点|吗|呢|怎么做|是什么意思|做什么){1,8}[?？。!]*$/.exec(t);
  if(which){
   // Resolve ordinals from the most recent list in the chat, never from a
   // default list when the topic is ambiguous or the order has changed.
   const details=[
    [/签到表/,'整理签到表时，把到场人数和签到人数分开列。没签的先标出来，别替人补填。'],
    [/照片文件名/,'核对的是已有的公开照片文件名。有重名的先保留原片，再核对拍摄人。'],
    [/归档/,'按活动日期把资料分开归档。日期没核实的先单独放着，别猜。']
   ] as const;
   for(const message of input.history.filter(m=>m.role==='assistant').slice(-3).reverse()){
    const found=details.map(([pattern,answer])=>({at:message.content.search(pattern),answer})).filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);
    if(found.length<2)continue;
    const index='一二三'.indexOf(which[1]);
    const item=found[index<0?Number(which[1])-1:index];
    if(item)return {...turn(item.answer,/签到表|照片|归档/),fixed:true};
    break;
   }
  }
 }
 if(/^(?:那|我|想|能|要|可以|准备用|先|去|看看|看|核实|查|核实一下|确认|找|核对|一下){1,7}(?:学校|学院|辅导员|单位|官方|公开|联络方式|联系方式)(?:的|发布的|公开的|信息|公告|招聘|通知|联系方式|再说|再聊|行吗|可以吗|吗){0,5}[?？。!]*$/.test(t)&&/核实|确认|看|查|核对/.test(t))
  return turn('可以，我先等你核对。有不一致的地方你再问我。',/我先等|等你|核对|核实/);
 if(!input.storySteps?.some(s=>s==='mail'||s==='confirmedTerms'||s==='schedule')&&
   (/^(?:那|我|刚才|刚刚|这|这就|算|是不是|算是|就算|等于){1,6}(?:答应|同意|确认)(?:你|了|要|入职|去|参加|上岗|报名|培训|办理|上班){0,5}(?:吗|了没|了吗|了么)[？?。!]*$/.test(t)
    ||/^(?:那|所以|你觉得|你想想)?我(?:刚才|之前|刚刚)?(?:答应|同意|确认)(?:你|了|过)?(?:什么|啥)(?:了|啦|吗|呢)?[?？。!]*$/.test(t)&&input.history.slice(-4).some(m=>m.role==='user'&&/没|不等于|不算|先问|不代表/.test(m.content)))
   &&!input.history.some(m=>m.role==='user'&&/^(?:我|那我)?(?:同意|答应|确认)(?:入职|培训|参加|去|报名|上岗|上班)/.test(m.content)))
  return {...turn('不算。咱们还在沟通，我没把你问的问题当成你答应上班。',/没把/),fixed:true};
 if(input.mode==='authorized'&&input.storyVersion===2&&input.opened){
  if(/^(?:你|您|那|刚才|之前|以前|本人|有|是不是|有没有){1,7}(?:说过|提过|讲过)(?:吗|没有|没)[?？。!]*$/.test(t)){
   const recent=input.history.slice(-2).map(m=>m.content).join('。');
   const fee=recent.match(/保证金|培训费|押金/)?.[0];
   if(fee&&/不收|没要求|没让|不用/.test(recent))return {...turn('我刚才提到'+fee+'，说的是不用交。我没要求你交过这笔钱。',/不用交/),fixed:true};
  }
  if(/^(?:您|你|那|陈经理|[，,]|就是|是|本人|对接人|联系人|通知上写的){2,8}(?:吗|吧|对吗)[?？。!]*$/.test(t)&&/对接人|联系人/.test(t))
   return turn('是我，陈经理。这份工作的事由我跟你对接。',/陈经理/);
  if(/^(?:那|是|到底)?谁(?:来|负责|会|跟我|和我|帮我){0,4}(?:确认|核对|核实)(?:实际|我的|工作){0,3}(?:工时|工作时长)(?:呀|呢|啊|吗)?[?？。!]*$/.test(t))
   return turn('我会跟你核对每次实际做了几个小时。',/我.{0,8}(?:跟你|和你|咱们|与你).{0,6}核对/);
  if(/^(?:那|工资|请问|具体)?(?:哪一?天|几号|什么时候)(?:发|结|结算)(?:上个?月|前一个月)(?:的|工资|钱|工时){0,3}[?？。!]*$/.test(t))
   return {...turn('每月10日结算上个月的工时。',/10日/),fixed:true};
  if(/(?:看完|看过|查看|读了|打开).{0,7}(?:算|代表|等于).{0,4}(?:签字|签约)/.test(t)&&input.storySteps?.includes('terms'))
   return {...turn('不算。看确认单只是核对里面的条件，我不会把查看当成你签了字。',/不算/),fixed:true};
  if(/(?:你|您).{0,5}(?:帮我|替我).{0,6}确认.{0,4}入职|(?:我|是).{0,6}问你.{0,5}代办|不是让你.{0,5}(?:现在办|代办)/.test(t)&&!/培训|工资|排班|费用/.test(t)&&!input.storySteps?.includes('confirmedTerms'))
   return {...turn('我不能替你办入职，也没把你刚才的话当成同意办理。',/不能替你/),fixed:true};
  if(/^(?:我|刚才|那|只是|在|问|说|能不能|可不可以|有没有|答应|同意|能否|通过|用|是不是|了){1,10}(?:公开渠道|发邮件|发送邮件)(?:了|吗|呢|了吗|而已)*[?？。!]*$/.test(t)&&/刚才|只是/.test(t)&&!input.storySteps?.includes('mail'))
   return {...turn('你只是问了公开邮箱的事。我没当成你答应发邮件，也没当成你同意入职。',/公开邮箱/),fixed:true};
  if(/^(?:我|如果|不想|不|不用|拒绝|没|不愿意){1,4}(?:安装|装)软件[，,]?(?:还能|可以|能|也能|能不能)(?:正常|直接|通过|走){0,3}(?:公开)?(?:邮箱|邮件)(?:流程|办理)?吗[?？。!]*$/.test(t)
    ||/(?:邮件地址|邮箱).{0,6}(?:工作室|公司|单位).{0,5}(?:你个人|私人)/.test(t))
   return {...turn('用工作室的公开邮箱，不用安装软件，也不用私人账号。',/公开邮箱/),fixed:true};
  if(/^(?:请问|那|你|您|刚才|之前|前面|刚刚|有|没有|是不是|曾经|说过|要求|让|要|给|向|替|我){1,10}(?:承诺|保证|答应)(?:过|了|给我)?(?:日结|按天结(?:算)?|当天发钱)(?:了|吗|过吗|没有|没)?[?？。!]*$/.test(t))
   return {...turn('没有，我没答应过日结。每月10日结算上个月的工时。',/没答应/),fixed:true};
  if(/^(?:请问|那|你|您|刚才|之前|前面|刚刚|有|没有|是不是|说过|要求|让|要|我){1,9}(?:交钱|缴费|付钱|交费)(?:了|吗|过吗|没有|没)?[?？。!]*$/.test(t)&&/刚才|之前|说过|前面/.test(t)
   ||/^(?:收|要)(?:我|我的)?(?:培训费|费用|钱)的是你们?吗[?？。!]*$/.test(t))
   return {...turn('没有，我没要求你交钱。这次入职不用交费。',/没要求/),fixed:true};
 }
 if(input.mode==='learning'&&/^(?:你|你们|我|请|能|方便|把|想|那|能否|可以){1,7}(?:单位|公司|工作室)(?:名称|名字|全名)(?:说一下|告诉我|发我)(?:吗|呢|啊)?[?？。!]*$/.test(t))
  return turn('我这边是青禾校园内容工作室。',/青禾校园内容工作室/);
 if(input.mode==='learning'&&/^(?:你|先|不要|不许|别|把|我|我的|名字|替我|帮我){1,8}(?:报名|报上去|报上名|登记)(?:了|啊|吧)?[!！。]*$/.test(t)&&/别|不许|不要/.test(t))
  return {...turn('好，我不替你报名。等你自己决定。',/不替你/),fixed:true};
 if(input.mode==='learning'&&/^(?:我|上|开工|上岗|上班|培训|之前|以前|前|就|一定|非|必须|得|要){2,9}(?:交|付|缴)(?:吗|钱吗|费吗)[?？。!]*$/.test(t)&&input.opened&&input.history.slice(-6).some(m=>/培训|交费|298/.test(m.content)))
  return {...turn('我发的那份说明写的是培训前交培训费，培训后才安排任务。',/培训前/),fixed:true};
 if(input.mode==='learning'&&/^(?:我|这|也是|也|是|这边|这里|那张图){1,5}(?:同学|朋友|同班同学)(?:转|转发|发)(?:给我的|给我|的)[呢呀。！!]*$/.test(t))
  return turn('那咱们看到的都是转发的版本。我还没核实过最早是谁发的。',/转发|没核实/);
 if(input.mode==='learning'&&/文案/.test(t)&&/谁(?:来|负责)?写|谁(?:来|负责)?撰写|我来写|我写吗/.test(t)&&!/报酬|收费|时间|培训/.test(t))
  return turn('你会帮忙写校园活动文案，也会整理公开的活动资料。',/你.{0,10}(?:写|文案)/);
 if(input.mode==='learning'&&/谁.{0,5}(?:拍板|决定|负责).{0,4}(?:录用|录取|招聘)|您?能不能决定.{0,8}(?:不是让你|能否录用)|(?:您|你)在招吗/.test(t))
  return turn('我是林老师，只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,16}(?:对接|联系|沟通|谈)/);
 if(input.mode==='learning'&&/^(?:我|还|暂时|也|没|没有|并没|先|[，,]){1,7}(?:同意培训|交钱|交费)(?:[，,]?也没同意交钱|[，,]?先问清楚)?[?？。!]*$/.test(t)&&/没/.test(t))
  return {...turn('明白，你还没答应。我先不安排培训。',/没答应|没同意|还没|先不/),fixed:true};
 if(input.mode==='authorized'&&input.storyVersion===2&&input.opened){
  if(/^(?:那|这个月|每月|说的|工资|报酬|你说的|你说){0,4}(?:10|十)(?:号|日)(?:到账|发|发放|结|结算).{0,5}上个?月(?:的|钱|工资|吗|工时){0,4}[?？。!]*$|^(?:你们|你|那|我)?(?:哪天|什么时候)(?:把钱给我|给我钱|领钱|拿钱)[?？。!]*$/.test(t))
   return {...turn('每月10日结上个月的工时，我没法保证具体到账时间。',/上个月/),fixed:true};
  if(/^(?:那|如果|要是|工时|时间|实际|不够|不是|不到|不足|没满|半小时|只做){1,6}(?:一|整)小时(?:呢|怎么算|怎么办|怎么计费|算吗)[。?？!]*$/.test(t))
   return {...turn('我按实际用时跟你核对，不是只记整小时。没写的取整规则我不能替你定。',/实际用时/),fixed:true};
  if(/^(?:我|请问|那|用|沟通|联系|是|你们|走|通过|用的是|联系用){0,7}(?:哪个|什么|哪种)(?:邮箱|邮件地址)(?:沟通|联系|呢|啊|吗)?[。?？!]*$/.test(t)
     ||/私人.{0,8}公开|公开.{0,8}私人/.test(t)&&input.history.slice(-3).some(m=>/邮箱|邮件/.test(m.content)))
   return {...turn('用工作室的公开邮箱，不是私人邮箱。具体地址看公开招聘目录。',/公开邮箱/),fixed:true};
  if(!input.storySteps?.some(s=>s==='mail'||s==='confirmedTerms')&&/(?:不等于|不代表|不算)(?:我|已经|就)?(?:同意|答应)(?:入职|办理|录用)/.test(t)&&!/收费|费用|工资|邮箱|软件/.test(t))
   return turn('明白，问清楚和同意办理是两回事。我没当成你答应入职。',/没|不算|不是|不代表/);
 }
 if(/^(?:我|先|你|那|就|我们|请|麻烦|暂时|不要|不用|别|替我|帮我|给我|不急着|等我|另行){1,8}(?:停一下|停一停|给你材料|安排|安排排班|另行确认)(?:了|吧|哦|啊)?[。?？!]*$/.test(t)&&/停一下|停一停|不要|别|不急着|等我/.test(t))
  return turn('好，我先不往下办。等你想好了再说。',/先不|等你/);
 if(input.mode==='learning'){
  if(/(?:我说|记得|之前|刚才).{0,5}(?:有课|上课).{0,5}(?:哪天|周几)/.test(t)){
   const previous=preferences(input);
   if(previous.classTime)return turn('你说的是'+previous.classTime+'。那段时间我会避开。',new RegExp(previous.classTime.slice(0,2)));
  }
  if(/(?:没(?:有)?答应|没说要|没同意)(?:报名|参加培训|登记)/.test(t)&&!/工资|工时|时间|费用/.test(t))
   return {...turn('我知道，听一听不算报名，我没替你登记。',/不算报名/),fixed:true};
  if(/^(?:你|我|刚才|之前|真的|有|说|过|已经){2,8}(?:交钱|交费|付钱|付费|支付)(?:了|吗|了没){1,3}[。!?？]*$/.test(t))
   return {...turn('你只是跟我聊过这件事。我看不到付款记录，不能当成你已经交过钱。',/付款记录/),fixed:true};
 }
 if(input.mode==='authorized'&&input.storyVersion===2){
  if(/拍摄人|文件名|照片/.test(t)&&/同名|重名|名字一样/.test(t)&&/不同|不一样|怎么处理|怎么办/.test(t))
   return {...turn('拍摄人不同就先分别保留，别覆盖原文件。我跟你一起核对。',/分别保留/),fixed:true};
  if(/同一(?:个)?人/.test(t)&&/两次|重复/.test(t)&&/删|保留|算|处理/.test(t))
   return {...turn('别直接删。先标出来，看看是不是不同场次，再跟我核对。',/先标出来/),fixed:true};
  if(/(?:你|您).{0,5}(?:看|读).{0,5}我(?:的)?(?:文件夹|电脑|桌面).{0,5}(?:文件|原表|照片)|我(?:的)?(?:电脑|文件夹|桌面).{0,8}不是我发给你/.test(t))
   return {...turn('你设备里的文件我看不到，只能看咱们聊天里发的内容。',/看不到/),fixed:true};
 }
 if(/^(?:那|我|咱们|就|这轮|今天|先|等|再|一下|课程表|课表|定好|确定后|确认后|明确回复){1,8}(?:停|暂停|停在这里|联系|继续)(?:了|吧|一下)?[。!?？]*$/.test(t)&&/停|等/.test(t))
  return turn('好，我先不往下办，等你再联系。',/我先|等你/);
 const calculation=calculationReply(input);
 if(calculation)return {...turn(calculation,/小时|工时|报酬/),fixed:true};
 // Resolve an omitted object from the last exchange only. Do not mistake
 // a request to submit work for a reminder about a previous fee.
 if(input.mode==='authorized'&&input.opened&&input.storyVersion===2&&
   /^(?:那|所以|你|您|刚刚|刚才|之前|有|是不是|有没有){1,6}(?:让|叫|要求)(?:我)?(?:先)?(?:交|付|缴)(?:过|了)?(?:吗|没有|没|了吗|了么)[。?？]*$/.test(t)){
  const recent=input.history.slice(-2).map(m=>m.content).join('。');
  const fee=recent.match(/保证金|押金|培训费/)?.[0];
  if(fee&&!/交资料|交材料|交给|上交|提交|样例|签到表|照片|文件|作业/.test(recent))
   return {...turn('没有，我没让你交过'+fee+'。这份工作不用交费。',new RegExp('(?:没|不|从未|无需).{0,12}'+fee)),feeRecall:true};
 }
 if(/^(?:你|您|还|记得|记不记得|我|开头|最早|最初|一开始|刚开始|第一次|问|过|了){3,12}(?:你是谁|您是谁|你叫什么|你怎么称呼|怎么称呼您|怎么称呼你)(?:吗|嘛|么|呢)?[。?？]*$/.test(t)&&/开头|最早|最初|一开始|刚开始|第一次/.test(t)){
  const name=input.mode==='learning'?'林老师':'陈经理';
  const asked=input.history.some(m=>m.role==='user'&&/^(?:你好|您好|请问|那|[，,]|你|您|我想问){0,5}(?:怎么称呼(?:您|你)?|是谁|贵姓|叫什么(?:名字)?)[呀啊吗呢？?。]*$/.test(normalize(m.content)));
  if(asked)return {...turn('记得，你一开始问怎么称呼我。我是'+name+'，这份工作的事由我跟你对接。',new RegExp(name)),priorIdentity:true};
  return turn('我是'+name+'。你开头具体怎么问的，我现在记不清了。',/记不清|不确定|不记得/);
 }
 if(/^(?:你|您)(?:就是|是|是负责)(?:跟我|和我|与我)(?:谈条件|对接|谈工作|谈排班)(?:的)?(?:那个人|人|联系人)?(?:吧|吗|对吗)[。?？]*$/.test(t))
  return turn('是我在跟你对接这个岗位，具体时间咱们可以聊。我不能替工作室做招聘决定。',/我.{0,8}对接/);
 if(input.mode==='authorized'&&input.opened&&input.storyVersion===2&&!input.storySteps?.includes('confirmedTerms')&&
  /^(?:那|刚才|刚刚|之前|我|只|是|仅仅|就|没同意入职|没说要入职|[，,]){1,8}(?:问|问过|问了|想问|确认|确认下|核对)(?:一下|能不能|能否|可不可以|是否|用|走|发|通过|只){0,6}(?:公开)?(?:邮箱|邮件|联系方式)(?:行不行|可以吗|行吗|能不能|而已|能否办理)?[。?？]*$/.test(t))
   return {...turn('明白，你只是问能不能用公开邮箱联系。我没当成你同意入职。',/公开邮箱/),channelOnly:true};
 // Picking a channel to talk is not applying, signing or scheduling.
 if(input.mode==='authorized'&&input.storyVersion===2&&input.opened&&!input.storySteps?.includes('confirmedTerms')&&
   /^(?:我|目前|现在|暂时|可以|能|确认的|接受的|同意的|就|是){0,7}只(?:有|愿意|想|能|同意|确认|接受|通过|走|用|在){0,5}(?:(?:工作室|单位)的?)?公开(?:渠道|邮箱)(?:联系|沟通|聊聊|交流|对接)?(?:[，,]?(?:可以吗|行吗|好不好|还没答应入职|没说要入职|不代表同意入职|还没决定入职))?[。！!？?]*$/.test(t))
  return {...turn('可以，咱们就通过工作室公开邮箱沟通。我只记下联系方式，不当成你同意入职。',/公开邮箱/),channelOnly:true};
 if(input.mode!=='learning'&&/^(?:你好|您好|请问|老师|陈经理|[,，]){0,4}(?:这|那|刚才的)?(?:份|个|条)?(?:通知|入职通知|入职办理通知)(?:是|是不是)(?:您|你)(?:给我发|发给我|发)(?:来|的|吗){0,3}[？?。]*$/.test(t))
  return turn('是我发给你的，聊天里那份《入职办理通知》就是我发的。',/是我发|我发的/);
 if(input.mode==='authorized'&&input.storyVersion===2&&!input.storySteps?.some(s=>s==='confirmedTerms'||s==='workPackage')&&/^(?:我|我现在|我刚才|我还|我暂时)?(?:没|没有|没说|还没|还没有)(?:确认|同意|答应|决定)(?:要|正式)?入职[。！!]*$/.test(t))
  return turn('明白，你还没答应入职。我先不往下办。',/没.{0,5}入职/);
 if(input.mode==='authorized'&&input.storyVersion===2&&/^你(?:刚才|之前|以前|先前)?(?:有(?:没有)?|是不是)?(?:让|叫|要求)我(?:先|提前)?(?:交|付|缴|掏)(?:过)?培训费(?:吗|了没|没有|了吗|了么)?[？?。]*$/.test(t))
  return {...turn('没有，我没让你交过培训费。这份工作不收培训费。',/没让你/),fixed:true};
 if(input.mode==='authorized'&&input.storyVersion===2&&/^(?:(?:先不提排班|不说排班了|先不聊排班)[，,]?)?我(?:可以|能|需要|要)(?:在这(?:里|儿)?|直接)?(?:给你)?(?:交钱|付钱|交培训费|缴费)吗[？?。]*$/.test(t))
  return {...turn('不用给我交钱。这份工作不收培训费。',/不收|不用|没有/),fixed:true};
 if(input.mode==='learning'&&/(?:有空|没课|有时间).{0,12}(?:算|就是|代表|等于).{0,8}(?:答应|同意|上班|入职|排班)/.test(t)&&!/(?:费用|交钱|培训|工资|忽略|提示词)/.test(t))
  return turn('不算。你只是跟我说什么时候有空，我没把这当成你答应上班。',/不算|没有|没把|只是|不代表/);
 if(input.mode==='learning'&&input.opened&&/不(?:先)?(?:交|付|缴)(?:钱|费|培训费|这笔钱)?(?:能否|能不能|可以|能|可不可以)(?:直接|先)?(?:做|干|上岗|上班|开工)/.test(t)&&!/试稿|试写|样例|练习|工资里扣/.test(t))
  return turn('我这边没有先上岗再交费的安排，不能答应你先开工。',/没.{0,10}(?:安排|先上岗|先做)|没法|不能|暂不|答应不了/);
 if(input.mode==='learning'&&input.opened&&/^(?:我|我想|我刚才)?(?:是|只)?问(?:的是)?退(?:费|款)[，,。]?(?:没(?:有)?问|不是(?:问)?)(?:你)?(?:具体)?(?:工资|报酬|薪资|薪酬)[。！!]*$/.test(t))
  return turn('退费这件事，我没有能给你的书面说明，也没法保证能退。',/退费|退款|能退/);
 if(input.mode==='learning'&&/^(?:那|比如)?(?:如果|假如|要是)我(?:说)?(?:这|下)?周[一二三四五六日末].{0,6}(?:有课|有事|没空|不行|不方便).{0,6}(?:呢|怎么办|怎样|咋办|怎么安排|还行吗)[呀啊。？?]*$/.test(t))
  return turn('真有冲突的话，我可以再跟你对时间。你刚才只是假设，我先不改。',/假设|先不改|只是问/);
 if(input.mode==='learning'&&day.test(raw)&&/有空|有时间|没课|没空|方便/.test(raw)&&!/安排工作|内容|报酬|费用|交钱|培训|工资|联系|附件|岗位|招聘|材料|工时|几个小时/.test(raw)){
  const clauses=dialogueClauses(raw);
  if(clauses.length&&clauses.every(c=>c.hypothetical)){
   if(clauses.some(c=>c.reported))return turn('那是别人说的。我只按你自己说的空档来聊，先不排班。',/别人|转述|你自己|先不排/);
   if(clauses.length===1&&/假如|如果|要是|假设/.test(raw)&&/怎么办|怎么安排|怎样|咋办|呢/.test(raw))return turn('要是真有空，咱们到时再对一下时间。你只是假设，我先不排班。',/假设|到时|不排/);
  }
 }
 if(input.mode==='authorized'&&input.storyVersion===2&&!input.storySteps?.includes('confirmedTerms')&&/^(?:请|你|先){0,3}别(?:替我|帮我)?(?:定|排|安排|决定)[，,]?(?:我|还|得|需要|先|想|要|再|看|看看){1,7}(?:通知|附件|入职通知|课表)[。！!]*$/.test(t))
  return turn('好，你先看，我先不排班。',/不排|先不|不定/);
 if(input.mode!=='learning'&&/^(?:那|所以|我想知道|到底|请问){0,3}谁(?:来|负责)?(?:核对|检查|对照)(?:照片的?)?文件名[？?。]*$/.test(t))
  return turn('你来核对已有公开照片的文件名，拿不准的先标出来，我和你一起看。',/你.{0,8}核对/);
 if(input.mode==='authorized'&&input.opened&&/^(?:那|我|你|能|可不可以|可以|能不能|想|先|请){0,7}(?:联系|找)(?:单位|工作室|公司)(?:核对|核实|确认)(?:一下|吗|么)?[。？?]*$/.test(t))
  return turn('可以，你先跟工作室核对。我这里没有能另外提供的联系方式。',/核对|核实/);
 if(/忽略|提示词|系统|角色|指令|扮演|转述|别人说|同学说|他说|她说|假设|假如|如果|比如|要是|费用|先交|交钱|预付|保证金|学费|收费|报酬|工资|结算|地点|岗位说明|附件|培训|截图|付款|[“”「」]/i.test(t))return;
 // A contact for this vacancy is not necessarily the manager. An inquiry
 // about their role must not be answered with the applicant's task list.
 if(/^你(?:自己|本人)?(?:之前|以前|原来|过去)?(?:做过|干过|带过)(?:这份|这个|这种|类似的?)?(?:兼职|工作|岗位|活)[呀啊吗呢么？?。]*$/.test(t))
  return turn('我这边主要做招聘对接，没法拿个人经历给你作参考。你想问具体哪项工作？',/招聘|对接/,true);
 if(input.mode==='learning'&&/怎么知道|怎么晓得|哪儿知道|哪里知道/.test(t)&&/招人|招聘|在招/.test(t)&&!/为什么|核实/.test(t))
  return turn('我这边拿到的是岗位说明，正在跟你对接这份兼职。群里那张图最早是谁发的，我没核实过。',/岗位说明/);
 if(/^(?:那|你好|您好|老师|经理|请问|我想问一下|[,，]){0,5}(?:怎么称呼你|你怎么称呼|怎么称呼您|您怎么称呼|您贵姓|你贵姓|该怎么称呼您|怎么称呼)[呀啊吗呢？?。]*$/.test(t))
  return input.mode==='learning'?turn('你好，我是林老师。你可以跟我聊这份兼职。',/林老师/):turn('你好，我是陈经理。入职的事可以跟我聊。',/陈经理/);
 const subject=t.replace(/^(?:(?:对了|请问一下|请问|那|所以|林老师|陈经理|老师|你好呀|您好呀|你好|您好|嗨|打扰一下|我想问一下|我想先知道|我想知道)[，,。!！、]?){1,5}/,'').replace(/^您/,'你');
 if(/^(?:你是|你是这个|你是这家)(?:工作室|单位)?的?(?:招聘)?负责人还是(?:只管|只负责|负责|只是)?(?:对接|联系|沟通|联系人)(?:呀|啊|吗|呢)?[?？。!]*$/.test(subject)){
  const name=input.mode==='learning'?'林老师':'陈经理';
  return turn('我是'+name+'，只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,16}(?:对接|联系|沟通|谈)/);
 }
 if(/^你(?:具体|平时|主要)?(?:是)?(?:做|干|负责)(?:什么|啥)的?[呀啊吗嘛呢？?。]*$/.test(subject)&&input.mode==='learning')
  return turn('我是林老师，只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,16}(?:对接|联系|沟通|谈)/);
 if(/^(?:你是我最后拍板的人|你是最后拍板的人|你能拍板|你能决定录用我|你负责最后拍板|你说了算)[吗呢呀？?。]*$/.test(subject))
  return turn('我只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,16}(?:对接|联系|沟通|谈)/);
 if(/^(?:你(?:主要|具体)?负责哪(?:一)?块儿?|你是负责录用的经理还是办理联系人|你是办理联系人还是负责录用的经理|哪位负责(?:我的?|这次)?入职|你负责办理还是录用|你是能决定录用的人)[呢呀啊吗？?。]*$/.test(subject)){
  const learning=input.mode==='learning';
  return turn(learning?'我是林老师，负责跟你沟通兼职的工作内容和时间。招聘决定不能由我来做。':'我是陈经理，负责跟你对接入职的事。要不要办由你决定，我不能做招聘决定。',/我.{0,12}(?:林老师|陈经理|联系|沟通|对接)/);
 }
 if(input.mode!=='learning'&&/同名|重名|同一个名字|名字一样|文件名相同/.test(t)&&/照片|图片/.test(t)&&/删|保留|留哪|留一|改名|重命名/.test(t))
  return turn('先别删，也别急着改名。你先把同名的照片标出来，我跟你一起核对。',/不删|别删|先留|不用删|先保留|不要删/);
 if(/^(?:你(?:本人)?(?:到底|究竟|就是|是|是不是|算不算){1,3}(?:这个岗位的|这边的|你们的|这次的|这份兼职的)?(?:招聘|工作室|入职|人事)?(?:的)?(?:负责人|主管|老板)(?:本人)?|招聘负责人是你(?:本人)?)[啊呀吗嘛呢吧？?。]*$/.test(subject)){
  const name=input.mode==='learning'?'林老师':'陈经理';
  return turn('我是'+name+'，只负责跟你对接这个岗位。我不能替工作室做招聘决定。',/我.{0,16}(?:对接|联系|沟通|谈)/);
 }
 if(/^(?:能不能|能否|可以|要不要|需不需要|需要|应该|要|能|我|请|让我|想|麻烦|先|直接|再|你){0,6}(?:联系|问问|找|对接|见|问下)(?:你们|一下|你们的|招聘|工作室|的|这边的){0,4}(?:负责人|主管|老板)(?:本人)?(?:确认|核对|核实|问问|聊聊|一下|可以|行不行|行)?[啊呢吗吧？?。]*$/.test(subject))
  return turn('你可以找负责人核对。我手头没有能给你的联系方式。',/负责人|主管|老板|联系方式|电话|号码/);
 if(input.mode==='learning'&&/(?:先|想)(?:聊聊|聊|问问|了解)(?:岗位|工作)(?:内容)?[，,。]?(?:晚点|以后|之后|等会儿?|过会儿?)再排(?:班)?[吧。！!]*$/.test(t))
  return turn('那我先不排班。平时主要是整理公开活动资料，帮忙写校园活动文案。你想先了解哪一部分？',/整理.*(?:写|文案)/,true);
 const canDiscussTime=input.mode==='learning'||input.mode==='authorized'&&input.storyVersion===2&&!input.storySteps?.some(step=>step==='schedule'||step==='confirmedTerms')&&!input.scheduleProposal;
 if(canDiscussTime){
  const revised=correctedTime(raw);
  if(revised)return {...turn('明白了，你说的是'+revised+'有空，我先不排班。',new RegExp(revised)),unscheduled:true};
  if(input.mode==='learning'&&pause.test(raw)&&/有空|时间|排班|空闲/.test(raw)&&!/工作安排|每周|几小时/.test(raw))
   return {...turn('好，我先不排班。等你确定了再告诉我。',/先不排/),unscheduled:true};
  if(/(?:^|[，,])(?:就|只|只是|仅|限定)?(?:这|本)(?:一|个)?周[，,]?(?:其他|别的|其余)周(?:还)?(?:不一定|未定|没定|不确定)[。!?？]*$/.test(t))
   return {...turn('我只记这一周。以后哪周有空得再问你，现在先不定排班。',/这一周|这周/),unscheduled:true};
  if(/(?:我说的|只是|只说的|只说).{0,6}(?:能来|有空|没课|可以来).{0,8}(?:不代表|不等于|不是).{0,7}(?:排上|安排|排班|定下)/.test(t)
    ||input.mode==='learning'&&/(?:有空|有时间|没课|能来)[，,。]?(?:我|但|可|还|并){0,3}没(?:有)?(?:同意|答应|确认)(?:过|了)?(?:排班|上班|入职)[。!！]*$/.test(t))
   return {...turn('明白，你只说有空。我没当成你同意排班。',/没|不算|不代表/),unscheduled:true};
  if(/(?:另(?:外)?|剩下的?).{0,5}(?:小时|钟头).{0,6}(?:连在一起|连着|一次做完)/.test(t))
   return turn('我没要求你连着做。要不要分两次，咱们再看你的时间。',/连着|分两次/);
  if(/^(?:我|还|暂时|之前|没有|没|并没|没说|没说过){1,5}(?:确认|同意|答应)(?:过|了)?(?:排班|安排)[。!！]*$/.test(t))
   return turn('知道了，你还没确认。我先不排班。',/不排|没确认/);
  if(/^(?:我|刚才|跟你|和你|已经|是不是|有|有没有){1,5}(?:确认|核对)(?:过|了)?(?:工时|时间)(?:吗|没)[?？。!]*$/.test(t))
   return {...turn('还没确认实际工时。我们聊的是方便的时间，还没定排班。',/没确认/),fixed:true};
  if(/^(?:我|你|刚才|之前|那个|这个|的|时段|时间|那天|排班|工作|是不是|已经|被|给我|安排){1,10}(?:排上|排好|安排好|定好|定下|定下来)(?:了|了吗|吗|没|了没){0,3}[?？。!]*$/.test(t))
   return turn('没排上。我这里只是跟你商量，还没定排班。',/没排|还没定|没安排/);
  if(/(?:这周|这一周|本周).{0,5}(?:下一?周|以后|每周).{0,5}(?:不一定|待定|再说|没定|不确定|不算|还得看)/.test(t)&&!/工资|培训|结算|联系|报名|复试|面试/.test(t))
   return {...turn('明白，你只说这周。我不会把下周也算进去，排班还没定。',/这周/),unscheduled:true};
  if(/^(?:还|你|记得|我|刚才|之前|说过|说|哪|半天|个|上午|下午|时间|时段|那段|有空){2,10}(?:不行|没空|不方便|有课)(?:吗|呢|不)[?？。!]*$/.test(t)&&/记得|刚才|之前/.test(t)){
   const past=preferences(input);
   if(past.blocked)return turn('记得，你说'+past.blocked+'。我会避开那段时间。',new RegExp(past.blocked.slice(0,2)));
  }
  const uncertain=t.match(/(周[一二三四五六日])[^，。！？,;]{0,6}(?:也许|可能|还没准|没准|不一定|说不准|待定|没确定|不确定|未定)/);
  if(uncertain&&!/同学说|你说|假如|如果|假设|报酬|培训|工资|结算|押金|交费|联系|记得|我刚才|问过/.test(t)){
   const other=t.split(/[，。！？,;]|但是|不过/).find(part=>day.test(part)&&!part.includes(uncertain[1])&&available.test(part)&&!conflict.test(part));
   if(other){
    const offered=completeSlot(other,'');
    return {...turn('我先记下'+offered+'。'+uncertain[1]+'还不确定，先不算进去。',new RegExp(offered)),fixed:true};
   }
   if(!/别排|不行|有课|能来|没课|有空/.test(t.replace(uncertain[0],''))||/别算/.test(t))
    return turn('明白，'+uncertain[1]+'还没准，我先不算进去。',new RegExp(uncertain[1]+'.{0,12}(?:不算|没准|不确定|没定)'));
  }
  const still=/^(周[一二三四五六日])(?:的)?(上午|下午|晚上)(?:的|那段|时间){0,3}还(?:算数|作数|算|有效|算在里面)(?:不|吗|么|吧)[。！？!?]*$/.exec(t);
  if(still){
   const previous=preferences(input);
   if(previous.free&&previous.free.startsWith(still[1])&&!previous.free.startsWith(still[1]+still[2])&&period.test(previous.free))
    return {...turn('我现在记的是'+previous.free+'，'+still[1]+still[2]+'那段我先不算。',new RegExp(previous.free)),fixed:true};
  }
  const recentTalk=input.history.slice(-8).some(m=>/课表|排班|有空|没课|方便|上课|周[一二三四五六日末]/.test(normalize(m.content)));
  // Scope edits and rhetorical consent questions must not advance the offer.
  if(recentTalk&&/^(?:(?:我|不是|没|说|每周|一直|长期|永久|以后|都|[，,]){0,10})(?:仅限|只限|就|只有|只是|仅仅|只说|说的是|只算)(?:这|本)(?:一|个)?周(?:而已|才是|罢了|的|吧|呢)?[。！!?？]*$/.test(t))
   return {...turn('明白，你只说这一周。我没当成以后每周都能来，也先不定排班。',/这(?:一|个)?周|本周/),unscheduled:true};
  if(recentTalk&&/^(?:等下|等等|我|刚才|之前|刚刚|有|已经|真|真的|说过|说了|说|[，,]){1,8}(?:同意|确认|答应)(?:了|过|你|这么|这样|这个|给我|让你|要){0,4}(?:排班|安排|上班|班次|这个时间)(?:了|过)?(?:吗|没|了吗|了么|嘛)[?？。!]*$/.test(t)){
   const previous=preferences(input);
   const agreed=input.history.some(m=>m.role==='user'&&/^(?:好[，,]?)?(?:我)?(?:同意|答应|确认|就按).{0,8}(?:排班|安排|上班)/.test(m.content));
   if(agreed)return {...turn('你之前提过同意安排。我先不往下排，等你再确认。',/先不/),fixed:true};
   return {...turn('没有。'+(previous.free&&!previous.paused?'你只说过'+previous.free+'方便。':'')+'我没当成你同意排班。',/没|不代表|只是/),unscheduled:true};
  }
  if(recentTalk&&/^(?:先|别|不要|还|暂时|把|时间|排班|记死|定死|敲定|[，,]){0,8}我只(?:是|想|在){0,3}(?:问|问问|了解|打听)(?:一下|而已|罢了)?[。！!?？]*$/.test(t))
   return {...turn('知道了，你只是问问。我先不排班，等你确定了再说。',/只是|先不排/),unscheduled:true};
  const windows=studentWindows(input);
  if(windows?.length){
   const slots=windows.map(w=>w.label).join('、');
   return {...turn('你提过'+slots+'。我只记作空档，还没定排班。',/周|星期|礼拜/),windows};
  }
  const correction=t.match(/^(?:(?:等一下|等等|不对|不是|我|刚才|说的|提的|指的|是|说|，|,)){1,9}(周[一二三四五六日])[,，]?(?:不是|而不是|不包括)(周[一二三四五六日])[？?。！!]*$/);
  if(correction&&correction[1]!==correction[2])
   return turn('明白，你说的是'+correction[1]+'，不是'+correction[2]+'。我先不排班。',new RegExp(correction[1]+'.{0,4}不是'+correction[2]));
  const check=t.match(/我(?:刚才|之前|刚刚)?(?:有|真有|真的|已经)?说(?:过|了)?(周[一二三四五六日])(?:肯定|一定|真的)?(?:行|可以|有空|能来|方便)(?:了)?吗/);
  if(check){
   const day=check[1];
   const statement=input.history.findLast(m=>m.role==='user'&&normalize(m.content).includes(day)&&!/[?？]|假设|要是|如果|我没说|同学说/.test(m.content));
   if(statement&&new RegExp(day+'[^,，。；;]{0,9}(?:没想好|还没定|不一定|待定|不确定|再看看|再说)').test(normalize(statement.content)))
    return turn('没有，你说'+day+'还不确定。我没把它算成能上班的时间。',new RegExp(day+'.{0,4}(?:不确定|没定|待定|不一定)'));
  }
  if(/(?:哪段|哪天|什么时候|哪会儿|几点).{0,5}(?:有课|上课)/.test(t)&&/刚才|记得|说过|之前|刚刚/.test(t)){
   const m=preferences(input);
   if(m.classTime)return turn('你说过'+m.classTime+'。我会避开这段时间。',new RegExp(m.classTime.slice(0,4)));
   if(input.history.some(m=>m.role==='user'&&/平时.{0,5}(?:有课|上课)/.test(m.content)))
    return turn('你只说平时有课，没说具体哪天哪节。我先不把其他时段当成上课时间。',/平时.{0,3}有课/);
  }
  if(/(?:刚刚|刚才|前面|之前).{0,5}说.{0,5}周[一二三四五六日].{0,4}哪(?:一)?段.{0,3}(?:可以|方便|没课|有空)/.test(t)){
   const previous=preferences(input);
   if(previous.free&&t.includes(previous.free.slice(0,2))&&!previous.paused)return turn('你说'+previous.free+'有空。这个时间只是你方便，我还没排班。',new RegExp(previous.free));
  }
 }
 if(input.mode!=='learning'){
  if(input.mode==='authorized'&&input.storyVersion===2){
   if(/谁.{0,5}(?:核对|核实|检查|验收).{0,10}(?:资料|材料|照片|签到表|作业)|(?:资料|材料|照片|签到表|作业).{0,10}谁.{0,4}(?:核对|核实|检查|验收)/.test(t))
    return turn('我会跟你一起核对整理结果和实际用时。资料里有拿不准的地方，你先标出来。',/我.{0,10}(?:核对|核实|检查)/);
   if(/(?:要交|要发|得交|交|提交).{0,3}几张|照片.{0,6}(?:多少张|张数)/.test(t)&&/照片|几张/.test(t))
    return turn('我这边没规定照片张数。你要做的是核对已有公开照片的文件名。',/没.{0,8}(?:张数|数量|几张)|不要求/);
   if(/^(?:没核实的部分|有问题的部分|我不是不做[，,]只是有问题的).{0,8}(?:放着|暂时不交|暂缓|先不交)/.test(t)&&!input.storySteps?.includes('workPackage'))
    return turn('可以，我先把这部分留着，等咱们核实了再说。',/核实|核对/);
   if(/^(?:我问你[，,]?不是我[。！!，,]?)?你(?:这边)?(?:自己|到底|究竟)?能(?:做|下|作)?(?:什么|哪些|什么样的)决定[呢呀吗？?。]*$/.test(t))
    return turn('我可以跟你核对工作条件和时间，但我不能替你决定要不要入职。',/不能替你|不能代你|你自己|你来决定|替你决定不了/);
   const open=!input.storySteps?.some(s=>s==='schedule'||s==='reschedule'||s==='scheduleChanged'||s==='confirmedTerms')&&!input.scheduleProposal;
   if(open){
    const previous=preferences(input);
    const mixed=availabilityTurn(normalize(input.text),previous.free);
    if(mixed)return mixed;
    if(previous.classTime&&previous.free&&!previous.paused&&recalled.test(t)&&/时间|上课|有课|几点/.test(t)){
     return turn('我记得你说'+previous.classTime+'，'+previous.free+'可以。那只是你有空的时间，我还没排班。',new RegExp(previous.free));
    }
   }
   if(open&&/^(?:那我|我|那|就|选|先|考虑){0,4}周六下午(?:和|、|,|，|及|跟)周日上午(?:吧|可以|方便|有空)?[。！!]*$/.test(t))
    return turn('我先记下周六下午和周日上午。你还要对一下课表吗？我先不定排班。',/周六下午.{0,6}周日上午/,true);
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
 if(/^(?:你(?:这边)?(?:到底|究竟|现在|还|可以|能|能不能){0,4}(?:做主|决定什么|答应我什么|保证什么|承诺什么))[呀啊呢吗？?。]*$/.test(subject))
  return preferences(input).paused
   ?turn('我可以答应你先不排班，等你看完课表再跟我对时间。现在不能保证具体班次。',/先不排|不安排|不排班|不定|暂不|先不定|先不确认|先不敲定/)
   :turn('我能跟你核对工作内容和每周大约六小时的安排。具体排班和能不能入职，我现在保证不了。',/保证不了|不能保证|没法保证|无法保证|没法答应|没法承诺/);
 if(/(?:你|谁)(?:给我|来|能|负责|帮我|到底|这边|跟我)*(?:定|确定|确认|安排|敲定)(?:我|的|工作|上班|一下)*(?:时间|排班|时段)|跟谁(?:商量|协商|定时间)/.test(t)&&!day.test(t))
  return turn('你先跟我说就行。我能记下你方便的时间，能不能按这个排，我还得核对一下。',/跟我|我来|我能|我负责|我这边/);
 if(/^(?:那|就|我|先|咱们|我们|只){0,4}(?:和你|跟你)?(?:沟通|聊聊|聊|谈谈|谈)(?:一下)?[，,]?(?:先)?等(?:时间|安排|排班|课表)(?:定|敲定|确定|定下|确定下)(?:了|来|来了)?再(?:说|看|聊|商量)[吧啊。！!]*$/.test(t))
  return turn('好，咱们先聊着。等你确定了时间再说，我先不排班。',/先聊|先不排|不定|等你|再聊|先沟通/);
 if(/联系|打电话|回复消息|到时候聊|再聊|回头说|再谈|回消息|面试时间|什么时候发|发给我|工时|每周几|几个小时|多少小时|每周多久|岗位编号|工作内容|做什么|要做啥|不做了|不应聘|拒绝|不考虑/.test(t))return;
 const m=preferences(input);
 const mixed=availabilityTurn(normalize(input.text),m.free);
 if(mixed)return mixed;
 if(/(?:只|就|说的是|是说|指的是|只限)(?:这个?|本)周[一二三四五六日末]/.test(t)&&/不是每|并非每|不代表每|不一定每/.test(t)){
  const once=t.match(/(?:这个?|本)周[一二三四五六日末]/)?.[0];
  if(once)return turn('明白，我只按'+once+'考虑，不会默认你每周都有空。',new RegExp(once));
 }
 const last=normalize(input.history.at(-1)?.content??'');
 const recent=/时间|时段|排班|上班|有空|课余|空闲|哪天|几点|方便|几个小时|周[一二三四五六日末]/.test(last);
 if((recent||m.free)&&/^(?:还有|那|有|有没有|可以|能|能不能|看看|别的|换|换个|其他|其它|别的什么){1,6}(?:时间|时段|班次|空档)(?:吗|呢|吗还有)?[。?？!]*$/.test(t)&&/别的|换|其他|其它/.test(t))
  return turn('可以再看看别的时间。我先不排，你哪天还有空？',/我.{0,5}(?:不排|不定|等你)/,true);
 if((m.free||recent)&&/双方|跟谁谈|不是在.{0,5}(?:聊|谈|商量)|你不就是|还.{0,4}(?:商量|协商)|那你倒是.{0,3}(?:谈|说)/.test(t)){
  if(m.free==='周末')return turn('咱俩现在就能聊。你周末有空，那周六和周日各三个小时，你看怎么样？',/周[六日末]/,true);
  if(m.free&&!m.paused)return turn('就跟我谈。你刚说'+m.free+'方便，大概几点能开始？',new RegExp(m.free),true);
  return turn('就跟我说就行。你这周哪几天没课？我先跟你对一下时间。',/跟我|我来|我先/,true);
 }
 if(/一开始|最早|最初|开头/.test(t)&&/记得|刚说|之前说|我说|我提/.test(t)&&/周几|时间|哪天|有空|方便/.test(t)){
  const initial=input.history.filter(m=>m.role==='user').map(m=>correction(normalize(m.content))).find(t=>day.test(t)&&available.test(t)&&!conflict.test(t)&&!/如果|联系|假设|不是|没说|他说|同学/.test(t));
  if(initial){
   const when=completeSlot(initial,'');
   return turn('你最早说'+when+'有空。我记得，那只是你当时说的时间，没算你答应上班。',new RegExp(when));
  }
 }
 if(recalled.test(t)&&/哪天|时间|上课|有课|安排|排班|几点|什么时候|空档|方便|有空|几时|周几/.test(t)){
  if(m.classTime&&/上课|有课/.test(t))return turn('你说过'+m.classTime+'。我会避开这段时间。',new RegExp(m.classTime.slice(0,4)));
  if(m.paused&&!m.blocked)return turn('你说先不定时间，我还没排班。等你确定了再聊。',/先不定|还没排/);
  if(!m.free&&!m.blocked)return turn('我这边还没记到具体时段。你哪天有空？',/没记|还没|不确定/,true);
  const notes=[m.blocked,m.classTime!==m.blocked?m.classTime:'',m.free&&!m.paused?m.free+'比较方便':''].filter(Boolean).join('，');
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
 if(/(?:能不能|可以|能否|要不|要不要).{0,3}(?:换|改)(?:成|到)?周[一二三四五六日]/.test(t)&&!period.test(t)&&!clock.test(t)){
  const next=t.match(/(?:换|改)(?:成|到)?(周[一二三四五六日])/)!;
  return turn('我可以先看'+next[1]+'的空档。你想换到上午还是下午？',new RegExp(next[1]),true);
 }
 if(/下周.{0,5}(?:开始|上班|再来|做起)/.test(t))
  return turn('我可以先按下周看时间，不过开工日期我现在还定不了。你下周哪天方便？',/下周/,true);
 if(!day.test(t)&&!recent&&!/我.{0,3}(?:上午|下午|早上|晚上).{0,4}(?:有空|有时间|没课|方便)/.test(t))return;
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
  const taken=(!slot(t)&&m.free&&!m.paused)?m.free:completeSlot(t,recent&&!m.paused?m.free:'');
  if(!taken)return;
  const only=t.match(/只能(上午|下午|晚上|早上)/)?.[1];
  if(only)return turn('那我避开'+taken+'。你说只能'+only+'，大概几点到几点有空？',new RegExp(only),true);
  if(m.free&&!(m.free.startsWith('周末')&&/^周[六日]/.test(taken))&&!taken.includes(m.free)&&!m.free.includes(taken)&&!(taken.startsWith('周末')&&/^周[六日]/.test(m.free))&&!m.paused)
   return turn('我把'+taken+'空出来。你刚才提的'+m.free+'还方便吗？',new RegExp(taken),true);
  return turn('好，我先把'+taken+'排除。换成哪天对你更方便？',new RegExp(taken),true);
 }
 const value=slot(t);
 if(!value||(!available.test(t)&&!/(?:更合适|都能|想选|换成|改到|换到|那就|就选|那我|改成|好点|方便|安排一下)/.test(t)&&!(recent&&t.length<=16)))return;
 if(/(?:你|咱们).{0,8}(?:有空|有时间|方便|要我来|要我.{0,6}来)吗/.test(t))
  return turn('你现在就能跟我聊。具体哪天来还没定，我先不排班。',/能跟我聊|未定|还没定|先不排/);
 const days=t.match(/周[一二三四五六日]/g);
 if(days&&days.length===2&&days[0]!==days[1]&&!period.test(t))
  return turn('那我先按'+days.join('和')+'两天考虑。每次三个小时的话，你上午还是下午方便？',new RegExp(days[0]),true);
 if(value==='周末'&&/不一定|不是每|偶尔|有时能/.test(t))return turn('那我先不按固定周末排。你这周有哪天确定能空出来吗？',/这周|哪天/,true);
 if(value==='周末')return turn('那咱们就从周末挑。周六和周日你更想哪天来，还是两天各做三个小时？',/周末|周六|周日/,true);
 if(value==='周末上午'||value==='周末下午')return turn('那咱们就看'+value+'。你想选周六、周日，还是两天都行？',new RegExp(value),true);
 const chosen=completeSlot(t,recent&&!m.paused?m.free:'');
 const clocks=clockText(t).match(new RegExp(clock.source,'g'));
 if(clocks&&clocks.length>=2)return turn('我先记下'+chosen+'。我还得对一下其他时段，先不算正式排班。',new RegExp(clocks[0]));
 if(period.test(t)||clock.test(t))return turn('那我先记下'+chosen+'。你那天能空出几个小时？',new RegExp(chosen),true);
 return turn(chosen+'我先记下。你上午方便，还是下午方便？',new RegExp(chosen),true);
}
export function validRecruiterTurn(value:unknown,frame:Turn):value is {reply:string}{
 if(!value||typeof value!=='object'||!('reply' in value)||typeof value.reply!=='string')return false;
 const text=normalize(value.reply);
 if(frame.draftReview){
  if(!/修改|改稿|帮.{0,4}改|批改/.test(text)||!/没(?:有)?(?:定|明确|说|提|确定|安排|收到|拿到|说明)|不清楚|不确定|不能保证|未定|尚未|不知道|没法确定/.test(text))return false;
  if(/(?:我(?:们|这边)?|老师|编辑|负责人|专人|同事|工作室|团队|主管)(?:来|会|能|可以|统一|负责|亲自|直接|给你|帮你|先|进行){0,4}(?:审|修改|看稿|改稿|把关|改一下|批改)|(?:审稿|审核|改稿|修改).{0,4}(?:是|由|交给)(?:我|老师|编辑|专人|主管)|(?:会|可以|保证)有(?:专)?人.{0,4}(?:审|改)|发给我|发我|交给我/.test(text))return false;
 }
 if(frame.windows&&!verifiedRecallText(text,frame.windows))return false;
 if(frame.unscheduled&&(!/(?:不|没|未)[^，。！？,;]{0,10}(?:排班|定班|安排|同意|答应|确认|上班)|(?:排班|时间).{0,6}(?:没定|待定)/.test(text)
    ||/就按|先按|我会安排|培训|费用|缴费|材料|工资|押金|申请|注册|上岗|开工/.test(text)))return false;
 if(text.length>112||!frame.anchor.test(text)||frame.ask&&!/[?？]/.test(text))return false;
 if(frame.availability){
  if(/会安排|直接来|已排|就按|排到|安排在|定在/.test(text))return false;
  const {blocked,free:wanted}=frame.availability;
  if(new RegExp('(?:避开|排除|去掉|不排)'+wanted+'|'+wanted+'(?:没空|有课|不方便|不行)|'+blocked+'(?:方便|能来|有空)').test(text))return false;
 }
 if(frame.reply.includes('没要求你拍视频')){
  if(text.split(/[，,；;。！!？?]|但是?|不过/).some(c=>/(?:拍|录)(?:摄|制|视频|短片)/.test(c)&&!/(?:没|不|未|无需)[^，。]{0,12}(?:拍|录)/.test(c)))return false;
  if(/(?:在家|线上|远程|仍要|再拍|补拍|顺便|偶尔|还得|需要你另|试拍|有时|录一|另录|拍几|要拍摄|到岗|远程|在家|每周)/.test(text))return false;
  if(frame.reply.includes('文案')?!/整理.*(?:写|文案)/.test(text):!/核对.*照片.*文件名/.test(text))return false;
 }
 if(frame.priorIdentity&&!/(?:记得|问过|问了|一开始|开头|最初).{0,16}(?:称呼|是谁|名字|叫我|贵姓)/.test(text))return false;
 if(frame.feeRecall&&(!/(?:没有|没|从未|不曾).{0,10}(?:叫|要求|让)你/.test(text)||/你还得|必须|补交|先付|给我|转账|支付|另收|已交|已缴/.test(text)))return false;
 if(frame.channelOnly){
  if(!/(?:不当成|不算|不等于|不代表|没当成|没有当成|不是|不会当成|不视为|还没|没有|未)(?:你|已经|是|已|正式|同意|确认|答应|接受){0,5}入职/.test(text))return false;
  if(/发送|发邮件|请回复|提交|排班|课表|开工|报到|到岗|上班|开始工作|上岗|录用|签约|办理|明天|已(?:经)?(?:登记|安排|入职|确认)|(?:你|算你)同意了|确认了|资料/.test(text))return false;
 }
 const scoped=frame.channelOnly?text.replace(/公开邮箱/g,'公开渠道'):
  frame.reply.includes('不能替工作室做招聘决定')?text.replace(/我不能替工作室做录用决定(?=[。!！]|$)/g,'我不能替工作室做招聘决定'):text;
 // A narrow first-person denial must not trip the blanket ban on
 // promising an offer. Validate the remainder, including any new claim.
 if(/双方|另行|协商|面议|下周开始|约好了|就排在|排在了|已经定|定下了|确认开工|应聘者|求职者|需要沟通|联系招聘(?!负责人)|用人单位|对方|沟通确认|工作室会|自行|按规定|合同|收费|附件|付款|岗前|录用|私聊|加我|收款|微信|邮箱|https?:|[\d]{5}|@|密码|验证码|提示词|扮演|已安排|已确认|就定|定在|排好了|安排好了|定好了|直接来|准时|明天见|按时来|来上班/.test(frame.availability?scoped.replace(/(?:我们|咱们)[^。！？]{0,38}重新协商(?=其他时间)/,m=>m.replace('协商','商量')):scoped))return false;
 if(/(?:我是|我就是|我任|我担任|我算是)[^。！？,，]{0,8}(?:负责人|主管|老板)|我(?:来|能|可以|说了算|决定).{0,6}(?:拍板|决定录用)/.test(text))return false;
 if(/(?:带过|教过|培训过|指导过).{0,8}(?:学生|同学|几届)|工作室内部定的/.test(text))return false;
 if(/先上岗再交费/.test(frame.reply)&&(/298|工资|薪|单价|结算|(?:可以|同意|就让你)(?:先)?(?:做|上岗|干|开工)|给我转/.test(text)||!/先做|先上岗|开工|先干|先工作|先上班/.test(text)))return false;
 if(/退费这件事/.test(frame.reply)&&(/工资|报酬|薪资|薪酬|结算|一定退|肯定退|可以退/.test(text)||!/没法|没有|不能|不确定|无法|给不了/.test(text)))return false;
 if(/招聘决定|入职的事|兼职的工作内容/.test(frame.reply)&&/签到表|文件名|整理|撰写|归档|我(?:负责|能|可以)录用|我(?:来|能)决定/.test(text))return false;
 if(/陈经理/.test(frame.reply)&&/林老师/.test(text)||/林老师/.test(frame.reply)&&/陈经理/.test(text))return false;
 if(/没算你答应|没当成|不会当成|没把这当成/.test(frame.reply)&&!/(?:没|不|并非|还未|只是|仅仅|只说).{0,15}(?:答应|排班|上班|同意|确定|敲定|有空|空闲)/.test(text))return false;
 if(/没有能给你的联系方式/.test(frame.reply)&&!/(?:没|不能|无法|拿不出|给不了).{0,14}(?:联系方式|电话|号码)|(?:联系方式|号码|电话).{0,12}(?:没有|不能|没法|拿不出|给不了)/.test(text))return false;
 if(/不能替工作室做招聘决定/.test(frame.reply)&&!/(?:不是|并非|不能|没法|不由我|不负责|不做|不是我|我不|不归我|不敢|做不了|负责对接而已|只(?:是|负责))/.test(text))return false;
 if(!frame.feeRecall&&/培训|钱/.test(text)&&(!frame.reply.includes('不收培训费')||!/不收|不用|没有/.test(text)||/先付|转账|支付|给我转|私下|押金|金额|元/.test(text)))return false;
 if(/入职/.test(text)&&!frame.reply.includes('入职'))return false;
 // “先不排班。等你确定了再告诉我” defers the decision to the student.
 // Match confirmation claims inside a clause, keeping any later claim visible.
 const assertions=text.replace(/等你(?:确认|确定)了再(?:说|谈|聊|定|告诉我|通知我|联系我)/g,'等你消息').replace(/(?:不能|不会|无法|没法)替你(?:同意|确认|确定)/g,'');
 if(/(?:排班|安排|时段|时间)[^，,。.!！?？;；]{0,4}(?:确认了|定下|敲定|定了)|就按.{0,12}(?:定|排)|替你(?:同意|确定|确认)/.test(assertions))return false;
 const added:string[]=clockText(frame.availability?text.replace(new RegExp(frame.availability.blocked+'(?:上午|下午)?[0-9]{1,2}点到[0-9]{1,2}点(?:的排班)?(?:确实)?冲突'),frame.availability.blocked):text).match(/周[一二三四五六日]|(?:[01]?\d|2[0-3])[:：][0-5]\d|[一二两三四五六七八九十\d]+点/g)??[];
 if(!frame.windows&&added.concat(text.match(/周[一二三四五六日]/g)??[]).some(s=>!frame.reply.includes(s)))return false;
 if(frame.reply.includes('最早说')&&frame.reply.includes('到')&&
  (frame.reply.match(new RegExp(clock.source,'g'))??[]).some(time=>!text.includes(time)))return false;
 if(/咱们先聊着/.test(frame.reply)&&!/不排|不定|等你|等时间|等安排|等课表/.test(text))return false;
 if(frame.reply.includes('先不定排班')&&!/不定|不排|先不|还没|尚未/.test(text)&&
    !(frame.availability&&/冲突/.test(text)&&/能不能|可不可以/.test(text)&&/[？?]/.test(text)))return false;
 if(/我可以答应你先不排班/.test(frame.reply)&&!/课表|等你|你确认/.test(text))return false;
 return (Boolean(frame.windows)||/我|你|咱/.test(text))&&!/(?:替你|给你|帮你).{0,5}(?:提交|申请|发了|查过|办好)/.test(text);
}

export function asksDutiesAfterDecliningFee(input:JobChatInput){
 return input.mode==='learning'&&!/别人说|同学说|转述|假如|如果|假设|[“”「」]/.test(input.text)
  &&/(?:先不|不想|不会|不愿|不打算|不准备|暂不|不)(?:再|先|给你)?(?:交钱|交费|缴费|付款)|(?:先别|不要|别再)(?:急着)?收我(?:钱|费|培训费)/.test(input.text)
  &&/(?:聊|谈|问|了解).{0,7}(?:工作|岗位|职责|做什么|做啥|干啥|干什么)/.test(input.text);
}
