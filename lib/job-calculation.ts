import type {JobChatInput} from './job-conversation.ts';
import {jobTerms} from './job-terms.ts';

const numeral='零一二三四五六七八九';
function numberOf(raw:string){
 const s=raw.replace(/两/g,'二');
 if(/^\d{1,3}(?:\.\d{1,2})?$/.test(s))return Number(s);
 if(s.length===1&&numeral.includes(s))return numeral.indexOf(s);
 const m=/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(s);
 return m?(m[1]?numeral.indexOf(m[1]):1)*10+(m[2]?numeral.indexOf(m[2]):0):NaN;
}
const period=/周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天]/;
const interval=/([零一二三四五六七八九十两\d]{1,3})(?:点(半)?|:([0-5]\d))\s*(?:到|至|–|~|-)\s*([零一二三四五六七八九十两\d]{1,3})(?:点(半)?|:([0-5]\d))/;
const excluded=/比如|如果|假如|假设|要是|同学说|他(?:说|问)|她(?:说|问)|你说|听说|我没说|[“”「」]/;
function proposedHours(input:JobChatInput,onlyDay?:string){
 // Count only the student's own stated windows. A later cancellation or
 // ambiguous change invalidates the estimate, never the actual schedule.
 const windows=new Map<string,number>();
 let latest='';
 for(const message of input.history){
  if(message.role!=='user')continue;
  const t=message.content.normalize('NFKC').replace(/\s/g,'');
  if(excluded.test(t)||/记得|复述|刚才|之前|说过|提交|(?:其他|别的|以后的|下(?:一)?个?|每)(?:周|星期)(?:不一定|还不确定|没准)/.test(t))continue;
  if(/撤回|不算了|换成|改成|先不排|先别排|取消|换到|改到|都不行|不去了/.test(t))windows.clear();
  let day=interval.test(t)&&/^(?:我|只能|只|就|在|上午|下午|早上|晚上){0,4}[零一二三四五六七八九十两\d]/.test(t)?latest:'';
  const named=t.match(new RegExp(period.source,'g'));
  if(named?.length)latest=named.length===1?named[0].replace(/星期|礼拜/,'周').replace('天','日'):'';
  for(const part of t.split(/[,。;！!]|但是|不过/)){
   day=part.match(period)?.[0]?.replace(/星期|礼拜/,'周').replace('天','日')??day;
   if(/(?:有课|没空|不行|没时间|不能来|不方便|改不了|待定|没确定|不确定|还得看|没想好|排不开|没准|也许|未定|考试|有事|说不准|不一定)/.test(part)){
    const segment=part.match(/上午|早上|下午|晚上|傍晚|中午/)?.[0]?.replace('早上','上午');
    if(day){
     for(const k of windows.keys())if(k.startsWith(day)&&(!segment||k===day||k===day+segment))windows.delete(k);
    }else windows.clear();
    continue;
   }
   if(!/(?:没课|有空|得空|方便|可以|能来|能做|能上|有时间|能去|也行|我只能)/.test(part)||/[?？]|吗|行不行|可以不/.test(part))continue;
   const m=interval.exec(part.replace(period,day=>' '.repeat(day.length)));
   if(!m&&!period.test(part))continue;
   if(!m||!day||period.test(part.slice(m.index))||interval.test(part.slice(m.index+m[0].length))){windows.clear();continue;}
   const start=numberOf(m[1]),end=numberOf(m[4]);
   const hours=end-start+((m[5]?30:Number(m[6]??0))-(m[2]?30:Number(m[3]??0)))/60;
   if(start>23||end>23||!(hours>0&&hours<=12)||hours*2%1!==0){windows.clear();continue;}
    const segment=part.match(/上午|早上|下午|晚上|傍晚|中午/)?.[0]?.replace('早上','上午')??(end<=12?'上午':start>=18?'晚上':start>=12?'下午':'');
    windows.set(day+segment,hours);
  }
 }
 return [...windows].reduce((total,[slot,hours])=>total+(!onlyDay||slot.startsWith(onlyDay)?hours:0),0);
}

// A new duration in a follow-up is an alternative example, not overtime and
// not a cumulative time sheet. Recompute from the user's numbers and posting.
const quantity=/([零一二三四五六七八九十两]{1,3}|\d{1,3}(?:\.\d{1,2})?)(?:个)?(半)?(?:小时|钟头)(半)?/;
const unsafePay=/同学说|她说|他说|听说|培训|押金|保证金|工资卡|扣|加班|提成|税|减|补贴|对方|退费|(?:日|周|天)结|每小时\d/;
function exampleHours(input:JobChatInput){
 const samples:number[]=[];
 for(const m of input.history.slice(-10)){
  if(m.role!=='user')continue;
  const t=m.content.normalize('NFKC').replace(/\s/g,'');
  if(/不是|不对|合计|一共|别合|没说/.test(t))continue;
  if(unsafePay.test(t)||/上课|有空|排班|来得及|周[一二三四五六日]|工作内容|费用|合同|邮箱|工价和/.test(t)){samples.length=0;continue;}
  const q=t.match(quantity);
  if(!q||quantity.test(t.slice((q.index??0)+q[0].length)))continue;
  if(!/多少|怎么(?:结|算|计费)|工资|工钱|报酬|算一下|算算/.test(t)&&!(samples.length&&/呢|如果|要是|换成|假如/.test(t)))continue;
  const hours=numberOf(q[1])+(q[2]||q[3]?0.5:0);
  if(hours>0&&hours<=168)samples.push(hours);
 }
 return samples;
}
export function calculationReply(input:JobChatInput){
 const t=input.text.normalize('NFKC').replace(/\s/g,'');
 const only=/^(?:那|现在|目前|先|我|就|如果|只|单独){1,6}(?:算|看|算上)(?:这)?(周[一二三四五六日天])(?:的|这段|的话|,|目前|现在){0,5}还(?:差|缺|剩)(?:多少|几)(?:个)?(?:小时|钟头|工时)?(?:呢|吗)?[?。!]*$/.exec(t);
 const sum=/^(?:刚才|前面|上面|我|说的|提的|这|那|两个|两段|时间|时段|空档){2,9}(?:合起来|加起来|合计|一共|总共)(?:能|可以|有|够|到|满|凑够|凑到){0,4}(?:几|多少|6|六)(?:个)?(?:小时|钟头|工时)(?:吗|呢|了)?[?。!]*$/.test(t);
 const duration=/^(?:这周|那|目前|现在|我|说的|明确|确定|实际|能来|能做|能去|的|有){1,9}(?:几|多少)(?:个)?(?:钟头|小时)(?:呢|了)?[?。!]*$/.test(t)&&/明确|能来|能去|能做/.test(t);
 if(only||sum||duration||/^(?:那|这样|所以|我|一周|每周|现在|现在算下来|算下来|这周|一共|这样算){0,4}还(?:差|缺|剩|需要|得补|要补)(?:多少|几)(?:个)?(?:小时|钟头|工时|时间)(?:呢|吗|要补)?[?。!]*$/.test(t)){
  const hours=proposedHours(input,only?.[1]?.replace('天','日'));
  if(!hours)return '一周大约要做6小时。你现在能空出哪几段时间？我和你一起算。';
  const gap=hours<6?'还差大约'+(6-hours)+'小时':'已经够一周大约6小时的量了';
  return (only?'只按'+only[1]+'算，有':'按你提的时间算，有')+hours+'小时，'+gap+'。这只是估算，我还没给你定排班。';
 }
 // Only the verified job publishes a rate. Do not compute from a number
 // suggested by the student, or turn an example into a payroll entry.
 if(unsafePay.test(t))return;
 if(input.mode==='learning'&&(
   /^(?:假如|如果|要是|我|只|做|干|上|了){1,6}[零一二三四五六七八九十两\d]+个?(?:钟头|小时)(?:能|可以|会)(?:给我|拿|拿到|赚|赚到|到)[零一二三四五六七八九十百千万两\d]+(?:元|块)?(?:钱)?[吗么吧?。!]*$/.test(t)
   ||/^(?:那|我|没|没有|不是|说|认定){2,6}你(?:答应|说过|承诺|保证)[零一二三四五六七八九十百千万两\d]+(?:元|块)?(?:钱)?[啊呀吗?。!]*$/.test(t)))
  return '我明白，那只是你举的数。单价还没定，我算不出实际能拿多少钱。';
 const published=input.mode==='authorized'&&input.storyVersion===2;
 const price=Number.parseFloat(jobTerms.pay);
 const moneyFor=(n:number)=>Number((price*n).toFixed(2));
 const explain=(n:number)=>n+'小时按每小时'+price+'元算是'+moneyFor(n)+'元';
 const samples=exampleHours(input);
 if(published&&samples.length>=2){
  const [first,last]=samples.slice(-2);
  if(/^(?:我|说的|问的|指的|是|要|就要){1,5}(?:后面|后|第二|后边)(?:那|的|一个|个|那个|一个数|数|例子|算法|金额){0,4}[?。!]*$/.test(t))
   return '后一个例子是'+explain(last)+'，不跟前一个相加。';
  if(/^(?:我|都)?(?:没|没有|别|不用|不要)(?:让|请)?你?(?:把|将)?(?:这|之前|上面|那)?(?:两次|两个|两笔)(?:的|钱|数|工时|时间|例子){0,2}(?:合计|加起来|相加|一起算|算一起|合在一起)[?。!]*$/.test(t)
   ||/^(?:那|我|请|麻烦|你|先|能不能|把|这|那|两个|两种|算法|例子|数|时长|时间|金额){1,10}(?:分别|分开|单独)(?:算|给我看|说说|算一下|展示|讲讲|列一下|算给我看){1,3}[?。!]*$/.test(t)
   ||/^(?:我|说的|指的|问的|这|那个){1,5}不是(?:这月|本月|这个月|一共|一共做了|一共干了|合计){0,4}[零一二三四五六七八九十两\d.]+个?半?(?:小时|钟头)半?[啊呀。?!]*$/.test(t))
   return '我分开算。'+explain(first)+'，'+explain(last)+'。两种假设不相加，实际结算还得核对工时。';
 }
 if(samples.length&&/^(?:那|换成|换作|如果|要是|假如|假设|我|只有|只|算|按|改成|做|干|上|工作|了|实际|这个月|这月|本月){0,8}(?:[零一二三四五六七八九十两]{1,3}|\d{1,3}(?:\.\d{1,2})?)个?半?(?:小时|钟头)半?(?:的话)?呢[?。!]*$/.test(t)){
  const q=t.match(quantity)!;
  if(q[2]&&q[3])return;
  const n=numberOf(q[1])+(q[2]||q[3]?0.5:0);
  if(n>0&&n<=168)return published?'换成'+explain(n)+'。实际还是得看咱们核对过的工时。':'这份岗位说明没写单价，我还算不出报酬。';
 }
 const m=/^(?:(?:如果|假如|假设|要是|那|换成|改成|我|本月|这月|这个月|上月|这次|今天|实际|一共|一周|总共|只|做|干|工作|上|算|是|按|了|才|就|只算)){0,12}([零一二三四五六七八九十两]{1,3}|\d{1,3}(?:\.\d{1,2})?)(?:个)?(半)?(?:小时|钟头)(半)?(?:的话|工时|呢)?[,。]?(?:按(?:你们|你|这个岗位)(?:的)?(?:算法|时薪|单价))?(?:的|那|能|我|有|是|一共|可以|拿|到|得|挣|赚|该|报酬|工资|工钱|给|算|领|应发|结|付){0,7}(?:多少(?:钱|元|块|工资|报酬)?|怎么(?:结|算|计费|结算)|算一下|算算)(?:呢|啊|呀)?[?。!]*$/.exec(t);
 if(!m||m[2]&&m[3])return;
 const hours=numberOf(m[1])+(m[2]||m[3]?0.5:0);
 if(!(hours>0&&hours<=168))return;
 if(input.mode!=='authorized'||input.storyVersion!==2)return '我这边的岗位说明没写每小时多少钱，暂时算不出这笔报酬。';
 if(!Number.isFinite(price))return;
 const money=Number((hours*price).toFixed(2));
 return '按每小时'+price+'元算，'+hours+'小时是'+money+'元。实际按咱俩核对过的工时结，每月10日结上个月的。';
}
