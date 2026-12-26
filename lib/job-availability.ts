import type {JobChatInput} from './job-conversation.ts';

const normalize=(s:string)=>s.normalize('NFKC').replace(/\s/g,'').replace(/星期|礼拜/g,'周').replace(/周天/g,'周日');
const day=/周[一二三四五六日]/;
const section=/上午|早上|下午|中午|晚上|傍晚/;
const hour='(?:[零一二两三四五六七八九十]{1,3}|\\d{1,2})';
const range=new RegExp('('+hour+')(?:点|:00)?(?:到|至|[-—–~])('+hour+')(?:点|:00)(?!半|[零一二两三四五六七八九十\\d])');
function asHour(s:string){
 if(/^\d+$/.test(s))return Number(s);
 const nums='零一二三四五六七八九',n=s.replace('两','二');
 if(n.length===1&&nums.includes(n))return nums.indexOf(n);
 const m=/^([一二]?)十([一二三四五六七八九]?)$/.exec(n);
 return m?(m[1]?nums.indexOf(m[1]):1)*10+(m[2]?nums.indexOf(m[2]):0):NaN;
}
function windowOf(d:string,part:string){
 const segment=part.match(section)?.[0]??'';
 const period=segment==='早上'?'上午':segment;
 const m=range.exec(part.replace(day,''));
 if(!m)return segment&&!/[点:\d]/.test(part)?{d,label:d+segment,part:period,key:d+period}:undefined;
 const afternoon=/下午|晚上|傍晚/.test(period);
 const adjusted=(s:string)=>asHour(s)+(afternoon&&asHour(s)<12?12:0);
 const start=adjusted(m[1]),end=adjusted(m[2]);
 if(!(start>=0&&start<end&&end<=24)||period==='上午'&&end>12)return;
 const block=period||(end<=12?'上午':start>=18?'晚上':start>=12?'下午':'');
 return {d,label:d+segment+m[0],part:block,key:d+start+'-'+end};
}
type Window=NonNullable<ReturnType<typeof windowOf>>;
const recall=/^(?:那|所以|你|您|能|可以|能不能|请|帮我|再|还|记得|说一下|说下|说说|复述一下|一下|我|刚刚|刚才|说过|说的|提过|的|到底|现在|[，,]){0,12}(?:哪几段|哪些时段|哪几个时段|哪几天|哪些时间)(?:时间|时段|是|我|可以|能来|方便|有空|没课|呢|吗){1,6}[?。!]*$/;
// Reconstruct only the student's own proposals, never the contact's suggestions.
// A named exclusion cancels that period, not an unrelated period on the same day.
export function studentWindows(input:JobChatInput){
 if(!recall.test(normalize(input.text)))return;
 const slots=new Map<string,Window>();
 for(const m of input.history){
  if(m.role!=='user')continue;
  const text=normalize(m.content);
  if(/假设|如果|假如|要是|同学说|听说|他说|她说|你说|我没说|不是说|[“「"]|记得|提醒|哪几段|联系|再聊|面试|有课吗/.test(text))continue;
  if(/全部取消|都不行|都没空|全部撤回|都取消|改成|改到|换到|换成/.test(text))slots.clear();
  let d='';
  for(const clause of text.split(/[,。;!]|但是|不过/)){
   const next=clause.match(day)?.[0];
   d=next??d;
   if(!d||!next&&!section.test(clause)&&!range.test(clause))continue;
   const part=clause.match(section)?.[0]?.replace('早上','上午');
   if(/没空|没时间|考试|有课|有活动|要上课|要回家|不行|不方便|不能|取消|不确定|还得看|不一定|待定|撤回|不要排|别排/.test(clause)){
    for(const [k,s] of slots)if(s.d===d&&(!part||!s.part||part===s.part))slots.delete(k);
    continue;
   }
   if(!/没课|有空|有时间|方便|可以|能来|能做|能去|怎么样|改到|改成|换到|换成/.test(clause)||/吗|行不行|能不能|不可以|你有空/.test(clause))continue;
   const slot=windowOf(d,clause);
   if(slot)slots.set(d+slot.part,slot);
  }
 }
 return [...slots.values()];
}

// Verify both the day and the interval before treating “9-12点” like “九点到十二点”.
// Only the matched time spans are erased for the independent numeric fact check.
export function verifiedRecallText(reply:string,windows:Window[]){
 const seen=new Set<string>();
 const slot=new RegExp('('+day.source+')(?:'+section.source+')?(?:'+range.source+')?','g');
 const rest=normalize(reply).replace(slot,(label,d)=>{
  const found=windowOf(d,label);
  if(!found||!windows.some(w=>w.key===found.key))return label;
  seen.add(found.key);
  return '这段';
 });
 if(!windows.length||windows.some(w=>!seen.has(w.key))||day.test(rest)||section.test(rest)||range.test(rest)||/\d|[零一二两三四五六七八九十]点|定好|已经|确定了|就按|来上班|安排好|不方便|没有空|没空|不能来|不行|有课|补交|材料|收费|费用/.test(rest))return;
 if(!/记下|记了|记得|你说|提到|你提|有空|方便|可以|空档/.test(rest))return;
 return rest;
}
