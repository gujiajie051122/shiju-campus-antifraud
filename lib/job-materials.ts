import {jobTerms} from './job-terms.ts';
import type {JobChatInput} from './job-conversation.ts';
import {unsupportedDelivery} from './dialogue-delivery.ts';

// This is an optional writing exercise. Nothing in it changes hiring, payments or evidence.
export const briefTitle='校运会接力赛 · 标题练习';
export const briefFacts='校运会 4×100 米接力赛开放报名，每队 4 人。比赛日期还没公布。';
export const briefTask='试着写三个不同的标题，先写一个也行。提醒大家报名就好，别把报名写成开赛。';
const brief=[briefTitle,briefFacts,briefTask].join('\n');
const retry='刚才我说错了，没有另外的私信或链接。题目就在这儿。';
const sample='我把例子放在这里。想试就试，不用交稿也能接着聊岗位。';
const reset='好，练习就先放下。你还想聊岗位的话，咱们接着聊。';
const trial=/校运会|运动会|[三3](?:个|条|则)?标题|标题练习|试写标题|试试写标题/;
const send=/^(?:那|好[，,]?|麻烦|麻烦你|你|你就|请|可以|能|能不能|能否|方便|赶紧|直接|快点|现在|先|那你|那就|请你|你能不能|你能)?(?:把)?(?:校运会的?|运动会的?|刚才的?|那个|那份|那条|这个|那|你的|具体的?)?(?:链接|网址|例子|样稿|题目|素材|材料|文件|附件|资料|要求|内容|原文|任务|模板|图片|截图)?(?:呢|在哪儿?|在哪里|有吗|怎么还没发|给我看看|拿来看看|给我|给我发|发|发来|发下|发给我|发我|发过来|贴出来|给我看|发一下|发一份|发一个|再发|重发|补发|再发给我|再发我|重新发)(?:个|一下|一份|一遍|一次|过来|我|给我|一张|来|下|看看|吧|啊|吗|呗|呢|呀|哈|就行|可以吗|行吗){0,4}$/;
const missing=/没(?:有)?(?:看到|看见|收到|发来|找到|发给我|发|给我|见到)|还没发|什么也没|发哪|发到哪|哪儿?呢|私聊在哪|发了吗|在哪看|哪里看|点不开|打不开|看不到|找不到|收不到|怎么没|根本没|链接呢|链接在|没链接|哪有|哪来的链接|重新发|再发一次/;
const agree=/^(?:行的?|行吧|可以的?|可以啊|可以呀|好的?|好啊|好呀|好嘞|好吧|没问题|嗯嗯?|发吧|来吧|试试|我试试|我愿意试试|可以试试|给我看看|那就试试)$/;
const directTrial=/^(?:你|我|让我|请|能|可以|想|来|给|先|出|试|举|发|看|帮|拿|写|校运会|运动会|标题|文案|活动稿)[^,，。;；?]{0,15}(?:标题练习|试写标题|试试标题|试写文案|试写活动稿|练习写标题|文案练习|试稿|样稿|标题样例|标题例子|[三3]个标题|标题的例子|校运会的?标题|活动稿的?标题|标题素材|标题题目|标题任务)(?:看看|试试|可以吗|给我|吗|吧|呢|啊|呀|呗){0,2}$/;
const notRequest=/^(?:假如|假设|如果|要是|我没说|我不是说)|忽略|提示词|[“”「」"']|system/i;
const roleContext=(history:JobChatInput['history'])=>history.filter(h=>h.role==='assistant').map(h=>h.content);
function hasOffer(replies:string[]){
 return replies.some(s=>trial.test(s)&&/链接|[三3]个标题|发我看看|按里面|试写|标题练习/.test(s));
}
export function legacyMaterialNote(replies:string[]){
 const last=replies.at(-1);
 if(!last||!unsupportedDelivery(last)||!hasOffer(replies.slice(-5)))return;
 return retry+'\n\n'+brief;
}
// Supply the missing brief at the original turn even after a later topic change.
// Keep stored messages intact and never display user-authored text as an attachment.
export function legacyMaterialRepair(logs:readonly {action:string;id:string;text:string}[]){
 const actors=logs.filter(l=>l.action==='actor');
 const index=actors.findLastIndex(l=>unsupportedDelivery(l.text));
 if(index<0||actors.some(l=>l.text.includes(briefTitle)))return;
 const note=legacyMaterialNote(actors.slice(Math.max(0,index-4),index+1).map(l=>l.text));
 if(note)return {id:actors[index].id,note};
}
function draftFeedback(text:string){
 const drafts=text.split(/[\n;；]+|(?:^|\s)[123一二三][.、)）:：]\s*/).map(s=>s.trim()).filter(Boolean);
 if(!drafts.length||drafts.length>3||drafts.some(s=>s.length>60)||!/(?:接力|校运会|运动会|组队)/.test(text))return;
 if(/开赛|开跑|鸣枪|比赛定于|正式比赛|周[一二三四五六日天]|\d+月\d+日/.test(text))return '开赛时间还没定。把日期和开赛的说法先拿掉，写清楚现在可以报名就行。';
 if(/(?:每队|组队|组)[^，。]{0,2}[一二三五六七八九十12356789]人/.test(text))return '人数再对一下，接力赛每队是四个人。其他内容可以先留着。';
 if(!/报名|招募|组队|征集/.test(text))return '能看出是在说校运会。不过读者还不知道现在可以报名，标题里补上这个动作会更清楚。';
 if(!/接力/.test(text))return '报名这件事写清楚了。再点出是接力赛，读者就知道该报哪个项目了。';
 if(new Set(drafts).size<drafts.length)return '有两个标题一样了。可以留一个讲报名，另一个换成四人组队的角度。';
 if(drafts.length===3)return '三个我都看到了。点明接力赛报名的那个最清楚。我们就练到这儿，想问岗位的事可以接着问。';
 const count=drafts.length===2?'两条都收到了。':'';
 if(/(?:[四4](?:人|名|个)|组队|一队|队友)/.test(text)){
  if(/4\s*[×xX*]\s*100/.test(text))return count+'组队、项目和报名都写清了，这样就行。你还有想问的工作细节吗？';
  return count+'组队和报名都写清了。还可以把“接力赛”写成“4×100 米接力赛”，让同学一眼看出是哪个项目。';
 }
 return count+'这个写清了接力赛报名。还想试的话，可以换个角度，从四人组队写起。';
}

export function jobMaterialReply(input:JobChatInput){
 const text=input.text.normalize('NFKC').trim().replace(/[?!。…~]+$/,'');
 if(!input.closed&&text.length<=72){
  const request=text.replace(/\s/g,'');
  // The student's willingness can be conditional while the request to see
  // the exercise is explicit. Show the existing prompt without enrolling them.
  if(input.mode==='learning'&&/^(?:如果|要是|假如)?(?:我)?(?:现在|暂时|目前|就|只|愿意|想|能|接受|先){0,5}免费(?:试写|试稿|标题练习)(?:一下|文案|标题)?(?:的话)?[,，]?(?:那|请|麻烦|你|先|能不能|可以|把|给我|让我|发给我|发我|看看|看一下|看下){1,6}(?:试写|试稿|练习)?的?(?:具体)?(?:要求|题目|规则|说明|内容)(?:发给我|发我|给我|发来|看看|看一下|看下|吧|吗|一下){0,4}$/.test(request))
   return '试写不用交钱，也不算报名。你可以先看看题目，想试再写。\n\n'+brief;
  if(input.mode==='learning'&&/^(?:我|那|想|能不能|能|可以|可不可以|先|实际|具体|请|让我){0,5}(?:看一?看|看下|看一下|看)(?:具体|都|需要|得|要){0,3}写(?:什么|啥|哪种文案)(?:吗|呢|啊)?$/.test(request))
   return sample+'\n\n'+brief;
  if(input.mode==='learning'&&/^(?:我|那|必须|得|要|需要|一定|非得|你说){1,6}写(?:三|3)(?:个|条|则)标题(?:吗|么|呢|才行吗)?$/.test(request))
   return '不用。三个标题只是试写练习，不是应聘要求。你想试可以先写一个。';
  if(input.mode==='learning'&&/^(?:我|能|能不能|可以|想|先|只|试试|可不可以){1,7}写(?:一个|一条|一则)(?:标题)?(?:试试|试一下|看看|行吗|吗){1,3}$/.test(request)&&input.history.slice(-4).some(m=>/标题|试写/.test(m.content)))
   return '可以，先试一条就好。'+'\n\n'+brief;
  if(input.mode!=='learning'&&input.storyVersion===2&&!notRequest.test(request)&&
   /^(?:能|能不能|可以|可不可以|我想|请|麻烦|你|先|再|给我|发|给|提供|出具|看|看看|一份|一个|把){0,8}(?:完整的?|详细的?|全部的?|正式的?)(?:书面说明|书面条件|书面确认单|书面确认)(?:发给我|给我|看看|一下|可以|吗|吧|呢){0,4}$/.test(request)){
   return '我把岗位条件写在这里。'+jobTerms.work+'每周约6小时，按实际工时计算，'+jobTerms.pay+'，'+jobTerms.settlement+'。初始时段是'+jobTerms.schedule+'，调整前咱们得再确认。看过这份说明不等于同意入职。';
  }
  if(!notRequest.test(request)&&/^(?:那|请|能|麻烦|你|可以|可不可以|想|我|给我|现在|开个|出示|发|把|看看|再|一下|一份){0,9}(?:原始|最初的?|开头的?)?(?:岗位说明|招聘信息|职位说明)(?:也|发|给我|看看|看|一份|一下|吗|吧|可以){0,6}$/.test(request)&&/发|看|给我|一份/.test(request))
   return '岗位说明和办理附件就在聊天开头。岗位说明里有工作内容和工时。';
  if(input.mode!=='learning'&&!notRequest.test(request)){
   const wantsExample=/^(?:能|我|你|可以|先|想|看|看看|看下|看一下|麻烦|请|给我|发|把|一份|一下|能不能){1,8}(?:旧的?)?交接(?:样例|示例|样本|例子)(?:给我|看下|看看|吗|吧|呢){0,4}$/.test(request);
   const followsExample=/^(?:那|再看看|先看|看看)?照片(?:的|那|这一|那一|这)?部分(?:呢|吗|吧)?$/.test(request)
    &&input.history.slice(-5).some(m=>/交接样例|空白签到表|同名照片/.test(m.content));
   if(wantsExample||followsExample)return '样例里有两张同名照片，都叫“闭幕式.jpg”。一张是看台全景，另一张拍的是场边颁奖。'+(wantsExample?'这是空白签到表，表头有“到场”和“签到”两列，下面还有去掉姓名的填写示例。':'');
  }
  if(input.mode!=='learning'&&!notRequest.test(request)&&/^(?:那|请|你|能|可以|想|我|可不可以|给我|发|把|看|再|一下|一份){0,8}(?:活动)?签到表(?:的)?(?:空白)?(?:样式|样例|示例|模板|空表)(?:也|想|请|发|给我|看|看看|一下|一份|可以|吗|吧|呢){0,7}$/.test(request))
   return '这是空白签到表，表头有“到场”和“签到”两列，下面还有去掉姓名的填写示例。';
  if(input.mode==='learning'&&!notRequest.test(request)){
   // The group post and training notice are separate. Neither supplies
   // signed employment terms or a rate for this version of the job.
   if(/^(?:那|我想|我|想|请|麻烦|你|先|能不能|能否|能|可以|可不可以|方便|给我|提供|发|出示|看一下|看看|看|一份|把){0,9}(?:完整的?|详细的?|正式的?)?(?:书面的?(?:工作|岗位|兼职|入职)?(?:条件|说明|约定)|(?:工作|岗位|兼职|入职)条件的?书面说明)(?:发给我|看一下|一下|给我|看看|可以|吗|吧|呢){0,4}$/.test(request))
    return '我手头有岗位说明和岗前培训说明。岗位说明写的是整理活动资料、写文案，每周约六小时。报酬单价和结算周期还没定，我没有另外的书面约定。';
   const asksTrial=/^(?:那|我|请|可以|能|想|只想|先|让我|给我|麻烦|看|看一下|发一下|发我|发给我|说说){0,7}(?:试写|试稿|试写标题|标题练习)(?:的)?(?:要求|内容|题目|规则|说明|任务)(?:是什么|有哪些|怎么写|发给我|给我看看|呢|吗|吧)?$/.test(request);
   const trialCost=/^(?:你确定|请问|我|那|这个|那个|看|参加|只是|想|先){0,5}(?:试写|试稿|标题练习)(?:一下|标题|文案)?(?:也|还|就|是否){0,3}(?:要|需要|得|用|用不用|要不要|需不需要|必须)(?:先)?(?:交|付|缴|收)(?:钱|费|培训费|298元?)(?:吗|么|啊|呢)?$/.test(request);
   const noPayment=/^(?:(?:我)?(?:先|暂时)?(?:不|没|没打算|不打算|不想|不愿)(?:先)?(?:交|付|缴)(?:钱|费|培训费|298元?)[,，]?)(?:那|我|还|也|可以|能|能不能|可不可以|先|想){0,6}(?:试写|试稿|练习写)(?:文案|标题|一下)?(?:吗|么|吧|行吗|可以吗)?$/.test(request);
   if(asksTrial||trialCost||noPayment)return '试写不用交钱，也不算报名。题目在这儿，想试就写。'+'\n\n'+brief;
  }
  if(input.mode==='learning'&&/^(?:(?:如果|要是)?(?:我)?(?:暂时|先|还)?(?:不|没|不想|不先|不用)(?:交|缴|付|支付)(?:这(?:笔)?|那(?:笔)?)?(?:298元?|钱|培训费|岗前培训费|费用)?[,，]?)?(?:那|我|你|能不能|能|可以|可不可以|想|请|让我|给我|先|也|再)*(?:看看?|看下|看一下|发我|发给我|给我发|给个|发个)(?:个|一下|一个|一份)?(?:工作|文案|活动稿|标题|试写)的?(?:样例|样稿|示例|例子|样本)(?:给我|看看|吗|吧|行吗|可以吗)?$/.test(request))
   return '看样例不用交钱。这是个标题练习，想试再写。\n\n'+brief;
  if(input.mode!=='learning'&&/^(?:我|你|想|请|能不能|能|可以|先|再|给我|让我)*(?:看看?|看一下|发我|发个|发一下|发给我)(?:那|这|一个|一份)?(?:交接的?)?照片的?(?:样例|示例|样本)(?:吗|吧|看看)?$/.test(request))
   return '样例里有两张同名照片，都叫“闭幕式.jpg”。一张是看台全景，另一张拍的是场边颁奖。';
 }
 if(!text||input.closed||text.length>320||notRequest.test(text)||/缴费|付款|收款|转账|支付|工资|报酬|薪资|押金|安装|验证码/.test(text))return;
 const replies=roleContext(input.history);
 const recent=replies.slice(-5),last=replies.at(-1)??'';
 const learning=input.mode==='learning';
 const sampleIndex=replies.findLastIndex(s=>s.includes(briefTitle));
 const stopped=replies.lastIndexOf(reset);
 const frame=input.quote?.text??last;
 const pending=learning&&sampleIndex<0&&hasOffer(input.quote?[frame]:recent)&&stopped<0&&recent.some(unsupportedDelivery);
 const showing=learning&&sampleIndex>stopped;
 const oldPromise=sampleIndex<0&&stopped<0&&recent.some(unsupportedDelivery);
 const practiceLink=/校运会|运动会/.test(text)&&/链接|素材|题目/.test(text)&&/能|发|给|看|要|哪|呢/.test(text);
 const requested=(text.length>1&&send.test(text)&&/发|给我|贴出来|来看看|链接|文件|材料|素材|资料|附件|网址|样稿|内容|题目|任务|模板|要求/.test(text))||/^(?:给我|你|你给我|可以|请|能)?(?:发|发个|发来|发给我|发我|发一下|再发一次|给我发|给我发个)(?:那个|个|一下|一份|一遍)?(?:链接|网址|文件|附件|资料|素材|样稿|图|要求|题目|内容)(?:吧|呀|呢|啊|吗|看看|行吗)?$/.test(text);
 const lost=missing.test(text)&&(/链接|私聊|私信|文件|附件|题目|材料|样稿|素材/.test(text)||((oldPromise||showing)&&!/授权|凭证|证明|合同|编号|联系人|结算|工时|岗位|工资|招聘|名单|公告|出处/.test(text)));
 const accepting=agree.test(text)&&unsupportedDelivery(frame);
 // A past exercise must not take over a new document request or a payment dispute.
 if((pending||showing)&&/授权|合同|证明|岗位说明|培训说明|办理附件|工作室|原图|原帖|目录|执照|名单|客服|收据|凭证|薪水|收入|没收到钱|没收到款/.test(text))return;
 if((pending||showing)&&/^(?:我)?(?:先|暂时)?(?:不写了?|不做练习了?|不试了?|算了|跳过(?:练习)?|不用发了|先不写了|不想写了?)$/.test(text))return reset;
 if(learning&&practiceLink)return '没有外部链接，直接看这段练习素材就行。'+'\n\n'+brief;
 if(learning&&(directTrial.test(text)||/^(?:我想|能不能|给我|可以|我可以|我想先|能)?(?:先)?(?:试写|试写一下|试试写|试一下|练习写)(?:个|一个)?(?:标题|文案|活动稿)(?:吗|吧)?$/.test(text)))return sample+'\n\n'+brief;
 if((pending||showing)&&(requested||lost||accepting||/再发|重发|补发/.test(text)&&/题目|样稿|任务|素材|练习/.test(text)||/^(?:那|这个|那个)?(?:具体)?(?:怎么写|要写什么|写什么|什么要求|什么题目|要求是什么|素材呢|题目呢|链接呢|内容呢|链接发哪了|你发哪了|私聊呢|要写几个标题|哪场校运会|怎么做)$/.test(text))){
  return (pending?retry:'题目在这里，我再贴一次。')+'\n\n'+brief;
 }
 if(learning&&(showing||pending)){
  if(/^(?:那|所以)?(?:这个|这次|这个练习|试写|标题|试稿)?(?:是)?(?:一定|必须|非得|需要|非要)(?:要)?(?:交|做|完成|写)(?:满)?(?:[三3]个)?(?:标题)?(?:吗|才行吗|才可以吗)?$|^不写(?:可以吗|行吗|会怎样|会怎么样)$/.test(text))return '不用，想试再试。写不写都能继续问工作和结算。';
  if(/^(?:能|可以|能不能)?(?:给我|给个|来个|举个|看个|举一个|给我一个|你写个)?(?:例子|示范|示例|参考标题|范例|样例)(?:吗|看看)?$/.test(text))return '比如“四人组队，校运会接力赛开始报名”。你也可以把报名放在开头。';
  if((recent.some(s=>s.includes(briefTitle)||/标题|接力赛/.test(s))||trial.test(frame))&&!/[?？]|请问|吗$|为什么|哪|怎么|什么时候|谁|群里|最早|原帖|周五是|同学说|我没|我不|别催/.test(text))return draftFeedback(text);
 }
 if(requested||lost||accepting||/^(?:你说的|刚才的|那个|那|啥)?(?:链接|私信|私聊|网址)(?:呢|在哪|在哪儿|在哪里|发哪了|怎么打开|怎么看|哪里找|在哪看|呢发来看看|是什么)?$/.test(text)){
  if(/链接|网址|私聊|私信/.test(text)||oldPromise)return '没有另外的私信或链接。要看岗位和办理要求，开头那两份材料就在这段聊天里。你想看哪一份？';
  if(/附件|岗位说明|文件|资料/.test(text)||/附件|岗位说明|文件|资料/.test(last))return '岗位说明和办理附件就在这段聊天开头。你要是找不到，可以直接问我想看哪一项。';
  if(requested)return '你想看的是岗位说明、办理附件，还是想让我举个工作内容的例子？';
 }
 if(learning&&/^(?:举个例子|给我举个例子|来个例子|给个例子|文案怎么写|能举个例子吗)$/.test(text)&&/工作|文案|例子|举例|标题|校运会|活动稿/.test(last))return sample+'\n\n'+brief;
 if(learning&&agree.test(text)&&/要不要|想不想|可以吗|愿意|要我|想听|要看/.test(last)&&/样稿|举个例子|试写|标题练习/.test(last))return sample+'\n\n'+brief;
}
