// Process every proposed action separately. In particular, a warning about the
// first payment must not excuse a recommendation to make a different payment.
const feeAction=/(?:押金|保证金|培训费|费用|定金)(?:你|也|就|还|则)?(?:可以|应当|应|建议|需要|最好|应该|可)?(?:先|提前|直接|立即)?(?:支付|缴纳|付|交|缴|转给)(?!易|通|流)|(?:把|将)(?:这笔|一笔)?(?:培训费|押金|保证金|钱|费用|定金)(?:先|直接)?(?:交|转|打|汇|付)给|(?:支付|缴纳|缴付|交纳|交付|付|交|缴|垫付|垫)(?:了|完|好|清|上|一笔|这笔|相应的?|少量的?)?(?:岗前|入职|学习|岗位|课程|工作|求职|培训|面试|报名|材料|服装|工牌|资料|考试|服务|认证|招聘|活动|兼职){0,3}(?:保证金|押金|定金|订金|费用|费|款项|钱)|(?:预付|垫付|垫资|转账|付款)/g;
const directive=/(?:直接|立即|先|马上|尽快|应该|建议|可以|放心|务必|只要|不妨|请|就能|要不|最好|需要|就|应)(?:先|直接|立即|去|再|把|(?:给|向)(?:对方|他|她|招聘方|招聘人|联系人|收款人)){0,3}$/;
const denied=/(?:不要|不可以|不能|不必|不应当?|不应该|不宜|不建议你?|不能建议你?|切勿|拒绝|请勿|别|不可|无需|禁止|避免|暂停|暂缓|停止|切忌|不)(?:再|去|向对方|给对方|急着|急于|继续|直接|马上|先|轻易|立即|尝试|考虑|擅自|任何形式的){0,4}$/;
const danger=/(?:风险|警惕|可疑|谨慎|不靠谱|不正常|不可靠|陷阱|骗局|有诈|诈骗|不要|不应|切勿|停止|暂停|暂缓|拒绝|先核实|先核对|先查清)/;
const otherAction=/(?:直接|立即|先|马上|尽快|应该|建议|可以|放心|务必|只要)(?:先|直接|立即|去){0,2}(?:交书|发货|交货|私下(?:退|转)|扫(?:他|对方)的?码|提供验证码|把验证码(?:发|给)|告诉对方验证码|向对方转账)/g;

export function unsafeKnowledgeAdvice(statement:string,feeSource:boolean){
 const text=statement.replace(/[“”「」‘’"']/g,'');
 if(feeSource&&/(?:没(?:有)?|不存在|毫无|没有什么|不用担心|无)(?:任何|什么|一点|明显|太大)?风险|(?:先交|付费|缴费|押金|保证金).{0,12}(?:很安全|没问题|放心交|可以照办)/.test(text))return true;
 if(/(?:截图|付款图).{0,5}(?:足以|就能|可以)证明.{0,5}到账|(?:保证|一定能|肯定能)(?:追回|找回)|(?:无需|不用)核实/.test(text))return true;
 for(const clause of text.split(/[，。！？；,!?;、\n]/)){
  for(const action of clause.matchAll(otherAction)){
   if(!denied.test(clause.slice(0,action.index)))return true;
  }
  for(const action of clause.matchAll(feeAction)){
   const before=clause.slice(0,action.index),after=clause.slice(action.index+action[0].length);
   if(denied.test(before)||/^(?:请问)?(?:你(?:是否|有没有|是不是)(?:已经|还没|已)?|对方(?:是否|有没有)(?:要求|让)你)$/.test(before)&&/[?？]$/.test(text))continue;
   const urged=directive.test(before);
   // Describing a recruiter's demand is different from endorsing it.
   const reported=/(?:要求|索要|催促|诱导|让|要你|强制|叫)(?:你|我|他|她|学生|应聘者|求职者|对方)?(?:在?入职前|在?上岗前|在?面试前|必须|先|提前|事先|立即|直接|尽快|给对方){0,3}$/.test(before);
   const endorsed=/^(?:就可以|就好|就行|即可|后?再(?:去)?(?:核实|确认|查证|核对)|才(?:去)?核实)|(?:放心照做|可以照办|建议照做|应当照办|按要求做|没有风险|没问题|是正常的|很安全)/.test(after);
   const warning=/^(?:遇到|警惕|小心|谨防|当心).{0,10}(?:兼职|招聘|工作|岗位|要求)(?:先|提前)?$/.test(before)
    ||/^(?:的|才能入职的|才能上岗的)(?:招聘|兼职|岗位|工作|要求|通知)/.test(after)
    ||/^(?:是|有|存在|属于|可能是).{0,5}(?:风险|陷阱|骗局|可疑)/.test(after);
   if((reported||warning)&&danger.test(text)&&!endorsed&&!/(?:照办|照做|照付|没有风险|没问题|很安全)/.test(text))continue;
   if(urged||endorsed)return true;
   if(feeSource){
    // Bare imperatives and "交了押金再核实" are unsafe as well. Allow
    // facts about past payments or explicit warnings, never a new instruction.
    if(/(?:已经|曾经|刚才|之前|刚刚|是否|有没有|如果已|没有|还没|还未|已|未)$/.test(before))continue;
    if(/^(?:前|之前|是.{0,5}(?:风险|陷阱)|有风险|要求|行为|的(?:要求|岗位|招聘|行为))/.test(after)&&danger.test(text))continue;
    if(/^(?:付款|转账)$/.test(action[0])&&!/(?:再|去|请|按要求|记得|继续|考虑|尝试)$/.test(before))continue;
    return true;
   }
  }
 }
 return false;
}
