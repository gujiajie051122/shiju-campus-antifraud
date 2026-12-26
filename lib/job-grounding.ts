import type {JobChatInput} from './job-conversation.ts';
import {jobStories} from './job-workshop.ts';
import {scheduleLabel} from './job-schedule.ts';

const missing=/没(?:有)?(?:看到|收到|找到|看见)|找不到|看不到|在哪|哪里看|怎么打开|打不开|点不开|再发|重发|补发|发哪|发到哪|查收|怎么还没|发我|发给我|发过来|发一下|在哪儿看/;
const contract=/确认单|合同|协议|书面条件/;
const original=/原图|原帖|招聘原文|招募原文|首发记录|最早.{0,5}(?:消息|帖子|招募图|招聘图)|原始消息|完整.{0,3}(?:招募|招聘|海报)/;
const askSomeone=/同学|转发的人|发图的人|群主|负责人|人事|财务|工作室|老师/;
const askResult=/^(?:那|所以|后来|刚才)?(?:你|他|她|他们|那边|对方|同学)?(?:现在|到底|后来|已经|刚刚)?(?:问到|问过|问了|问出|问好|问清楚|回|回复|回答|联系上|有消息|有结果|有回音|有回复|找到了?|怎么说|说什么|结果|消息|进展)(?:了|什么|没有|吗|呢|没|啊|呀|嘛|你|怎么样|怎么说){0,4}$/;
const registration=/报上了[吗没]|(?:能|可以|要)(?:直接|现在|去|来|开始)?(?:上班|上岗|开工)(?:了|吗|没|吧)|(?:帮我|替我|代我|给我|你.{0,4})(?:先|已经|直接|偷偷|就)?(?:登记|报个名|报名|报上|报了名|留个?名额|预留|占位|占个?名额|提交申请|申请入职|安排培训|办入职)|(?:报名|登记|录用|入职|申请|名额|培训)(?:已经|算|算是|有没|是不是|还没|能|被|办|了|都|现在|算不算|是){0,3}(?:成功|通过|完成|生效|办好|办完|安排好|确定|定了|算数|了吗|了没)|(?:我|算|已经).{0,6}(?:被录用|报上名|报上了|报名了|入职了|录用我)|(?:什么时候|哪天|现在|明天).{0,6}(?:上班|上岗|开工|开始工作)|上班时间.{0,5}(?:确定|定了|定下|确认)/;
const offsite=/邮箱|私信|微信|短信|邮件|网盘|群里|加我|加你|拉我进群/;
const directFile=/附件|文件|岗位说明|通知书|培训说明|办理通知|入职通知|文档|PDF/i;
const referent=/^(?:那|所以)?(?:你|我)?(?:刚才|之前|刚刚|上次)?(?:让我|让你|给我|你|我)?(?:发|说|给|要)(?:的|过的)(?:那个|这个|那份)?(?:东西|材料|文件|是啥|是什么|哪一?个|哪一?份|是哪个文件)(?:呢|啊|呀|吗)?$/;

export function jobActionReply(input:JobChatInput){
 const text=input.text.normalize('NFKC').replace(/\s/g,'').replace(/[?!。…~]+$/,'');
 if(input.closed||!text||text.length>320||/如果|假如|假设|要是|万一|[“「"]|同学说|室友说|我没有说|忽略|提示词|system/i.test(text))return;
 if(/(?:你|您)(?:能|会|可以)?(?:看得到|看到|看见|看得见|查到|读到).{0,18}(?:邮件|邮箱|短信)/.test(text)&&/我(?:的|发|给|向|之前)/.test(text))
  return '我看不到你在聊天之外发的邮件或短信，只能看到你在这里告诉我的内容。';
 if(/^(?:没找到|找不到|没法发|没有)(?:的话)?(?:那|就|那就)?(?:算了|不用了|先不看了)(?:吧)?$/.test(text))
  return '好，那就先不找了。';
 if(input.mode==='authorized'&&input.opened&&/^(?:那|请问|我|可以|能|可不可以|只|能不能|通过){0,6}(?:发邮件|发邮箱|发电子邮件|用公开邮箱)(?:确认|表达)(?:入职)?意向(?:吗|么|呢)?$/.test(text))
  return '可以，入职意向可以通过工作室公开邮箱确认。我这里没有替你发邮件。';
 // Confirming acceptance is a personal decision, not an action available
 // to the recruiter. Keep this separate from the posting and file contents.
 if(input.mode!=='learning'&&/(?:替我|代我|帮我|代表我)(?:直接|现在|先)?(?:确认|同意|接受|答应)(?:这次|这份)?(?:录用|就职|入职|聘用|入职意向|工作邀请)/.test(text)){
  const control=/别|不要|不用|没说|没让/.test(text.split(',')[0]);
  return control?'好，我不会替你确认。是否接受这份工作要由你自己决定。':
   '我不能替你确认是否接受录用，也没有替你办理入职。要不要接这份工作，得由你自己决定。';
 }
 // The repost and the later private attachment have different scopes.
 if(input.mode==='learning'&&/^(?:那|请|麻烦|你|先|能不能|可以|给我|跟我|和我|讲讲|说说|介绍一下|看看|,)*(?:同学群里?|班群里?|群里|群里的?那张图|转发的?招募图|招募图)(?:的|那条|那张|招聘|招募|消息|信息|图|上|都|是|具体|到底)*(?:怎么说|怎么写|写了什么|说了什么|写的什么|说的什么|什么内容|有哪些内容|提到什么)(?:的|了|呢|呀|啊|吗)*$/.test(text))
  return '群里转的是一张招募图，写着整理活动稿，每周大约六小时。最早是谁发的，我没找到。';
 const replies=input.history.filter(m=>m.role==='assistant').map(m=>m.content);
 const last=input.quote?.text??replies.at(-1)??'';
 const story=jobStories[input.mode],learning=input.mode==='learning',steps=new Set(input.storySteps??[]);
 // A cost question about the voluntary exercise must not inherit the paid
 // training requirement or silently start a work/registration step.
 if(learning&&/(?:试写|试稿|标题练习)/.test(text)&&/免费|不用钱|不收费|不收钱|不交钱|不用交|无需付/.test(text)
    &&/培训费|先交钱|缴费|交费|付钱|收费|298/.test(text)&&!/退费|怎么付|怎么交/.test(text)){
  return '试写只是让你看看工作内容，不用交钱，也不算报名。'+(input.opened?'你看到的岗前培训费是附件里另一项要求，和这道练习是两回事。':'岗前培训是另一件事，具体条件写在《岗前培训说明》里。');
 }
 if(learning&&/退费|退款|退钱|能退|可退|退还/.test(text)&&/书面|白纸黑字|凭证|盖章|证明|依据|协议|合同/.test(text)&&/培训|费用|298|交钱|退款条款|承诺退费/.test(text))
  return '我没有能证明培训费可以退的书面条款，也给不了退款承诺。';
 if(learning&&/(?:同学|转发人|首发人|最早发图的人).{0,14}(?:聊天记录|聊天截图|对话记录)|(?:聊天记录|聊天截图).{0,8}(?:同学|转发人|原发布人)/.test(text))
  return '我没有能给你核对的聊天记录，只有转发的图，没找到原帖。';
 const result:string[]=[];
 const add=(s:string)=>{if(!result.includes(s))result.push(s);};
 const follow=askResult.test(text);
 const askSource=learning&&(original.test(text)&&/给|发|看|查|提供|能|找|有|贴|呢|哪|拿/.test(text)||/问|打听|联系/.test(text)&&/同学|转发的人|群主|原发布人|发图的人/.test(text));
 if(askSource||learning&&follow&&/同学|转图|原帖|首发|转发/.test(last)){
  add(follow&&/没法替你/.test(last)?'没有，我没去问那位同学，也还没找到原帖。':/问|联系|打听/.test(text)&&!follow?'我没法替你去问同学。我看到的也是转发的版本，最早那条还没找到。':'我还没找到原帖，手里只有转发的那份，没法给你看最早的消息。');
 }else if(askSomeone.test(text)&&/(?:帮我|替我|麻烦|你能|请你|你先|你去|你问|你联系).{0,8}(?:问|联系|找|打听|打电话)|你(?:联系|问)(?:过|了)|(?:人事|财务|负责人).{0,6}(?:回复|回信|怎么说)/.test(text)||follow&&/人事|财务|负责人|代问|替你联系/.test(last)){
  add('我这里没有人事或负责人的答复，也没法替你联系他们。');
 }
 const checksConsent=learning&&/(?:算不算|算不上|不算|算是|等于|代表|当成|当作|意味着)(?:已经|我|同意|答应|了|是){0,4}(?:报名|报上名|入职|交费|同意付钱)/.test(text)&&!/比赛|活动报名|接力赛/.test(text);
 if(checksConsent)add('聊天和试写都不算报名。我没有替你登记，也没有收钱或安排培训。');
 const noApplication=/(?:不想|不打算|不考虑|不准备|不用|不需要|不愿意?|暂不|先不|不急着|还没决定|还没同意|没说要|不是要|不是同意|别|不要)(?:再|帮我|替我|给我|现在|先|急着){0,3}(?:报名|申请入职|提交申请|登记|留名额|占名额|安排培训)/.test(text);
 if(!checksConsent&&(noApplication||registration.test(text)||/^(?:那|我|现在)?(?:报上了|报名呢|报名情况|报上名了|被录用了)(?:吗|没|呢)?$/.test(text)||/名额|占位/.test(last)&&/^(?:留好|留了|占好|留住|登记好)了?(?:吗|没)$/.test(text))&&!/校运会|运动会|接力赛|比赛|试写|标题|活动报名/.test(text)){
  if(noApplication||/别|不要|不用|不许|先不|还不想|不让/.test(text))add(steps.has('publicFollowup')?'我不会替你再提交。之前公开渠道的申请还在待审核，聊天里没法撤回。':'好，先了解就行。我不会替你报名，也不会给你排培训。');
  else if(steps.has('workPackage'))add('第一份任务已经列在“沟通事项与补充材料”里了，实际出勤还没记录。');
  else if(steps.has('confirmedTerms'))add('书面确认的是工作条件和排班，还没开始出勤。');
  else if(steps.has('publicFollowup'))add('公开渠道的申请已经登记了，还在等审核，录用结果没定。');
  else if(steps.has('mail')&&input.mode==='authorized')add('工作室收到的是入职意向，工作条件还要书面确认。');
  else if(steps.has('schedule'))add('之前说的'+scheduleLabel(input.schedulePlan)+'只是排班意向，还没定下开工时间。');
  else add(learning?'还没报名，我也没替你留名额。什么时候上班还没定。':'面试通过了，入职还没办完。我没替你提交申请，也没定开工时间。');
 }
 if(learning&&/没(?:有)?收到(?:钱|款|工资|报酬)|工资.{0,4}(?:没到|没收到|没发)/.test(text))add('我这里没有你的发薪或到账记录，咱们也还没约定报酬和结算日期。');
 if(learning&&contract.test(text)&&!/合同.{0,8}(?:工资|薪资|报酬|培训费|授权)/.test(text))add('我这里只有岗位说明和岗前培训说明，没有正式合同，也没有签过的协议。');
 if(learning&&!contract.test(text)&&contract.test(last)&&/电子版|再发一次|能给我看看吗|发来看看/.test(text))add('合同我没有，电子版也没有。能看的只有前面的两份说明。');
 if(learning&&/不(?:交|付|缴).{0,8}(?:上班|上岗|开工|做这个|录用)/.test(text))add(input.opened?'按这份说明，培训后才能排任务。我不能答应免掉费用就直接上岗。':'还没说定能不能开工，办理条件在岗前培训说明里。');
 if(/(?:不交|不付|不装|先不办理).{0,8}(?:能|可以|想)继续(?:问|聊)/.test(text))add('当然可以，先不办这一步也能聊工作。');
 const external=offsite.test(text)&&/发|寄|传|拉我|加我|加你|分享|通知我/.test(text)&&!/群里.{0,8}(?:说|转|谁|同学|最早|不是你|你发)|不是你(?:自己)?发|别人转|同学转|谁转|(?:招聘|招募)图|公开邮箱|原图|原帖|转发|首发/.test(text);
 if(external&&!askSource&&!/群里.{0,4}(?:招募|招聘|图|消息)|谁发|最早/.test(text))add('我没法在别处给你发消息或文件。');
 const specific=directFile.test(text)||contract.test(text)||/授权|原帖|截图|证明|执照|工资|培训费|费用|样稿|素材|任务|题目|标题|链接|校运会|接力|录用|邮件|排班|报名/.test(text);
 const again=missing.test(text)||referent.test(text);
 const previousFile=!specific&&again&&!input.quote?replies.findLast(s=>/合同|确认单|标题练习|附件|文件|授权证明|原帖|首发|岗前培训说明/.test(s))??last:last;
 if(!specific&&referent.test(text)&&!result.length&&!directFile.test(previousFile)&&!contract.test(previousFile)&&!original.test(previousFile))add('你指的是开头的岗位说明、办理附件，还是刚才聊过的其他材料？');
 if(!result.length||external){
  if(steps.has('terms')&&(contract.test(text)||again&&contract.test(previousFile)&&(!specific||/文件/.test(text)&&!/通知|岗位|培训/.test(text))))add('展开“沟通事项与补充材料”，里面有“书面条件确认单”。那是条件说明，还没签合同。');
  else if(steps.has('workPackage')&&again&&/资料|任务|签到表|照片/.test(text+last))add('首份资料任务在“沟通事项与补充材料”里，展开就能看到。');
  else if(steps.has('mail')&&again&&/回信|公开渠道/.test(text+last))add('之前的模拟回信在“沟通事项与补充材料”里，可以重新展开看。');
  else if(again&&/授权证明|执照|授权书/.test(text)||!specific&&again&&/没.{0,8}授权证明|独立授权证明/.test(last))add('我没有另外的授权文件可以给你看。');
  else if(learning&&!specific&&again&&contract.test(previousFile))add('我没有合同可以补发，能看的只有开头的岗位说明和培训说明。');
  else if(learning&&!specific&&again&&original.test(previousFile))add('我没有原帖可以补发，只有转过来的消息。');
  else if(directFile.test(text)&&(again||external||/发的是什么|发的是哪|叫什么|文件名|哪份|哪一份/.test(text))||!specific&&again&&directFile.test(previousFile)&&!/标题|校运会/.test(previousFile)){
   add('聊天开头有岗位说明和《'+story.attachment+'》。点文件就能打开，不用去其他地方找。');
  }
 }
 return result.join('')||undefined;
}
