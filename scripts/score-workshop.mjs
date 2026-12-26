// Score observable fields only. Free-text cases also need manual review.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function fields(calls=[]) {
 return calls.flatMap(c=>c.fields.map(f=>c.name+'.'+f)).sort().join(',');
}
const labels={
 receipt:/支付成功/,pending:/待付款/,refund:/退款处理中/,
 blur:/看不清|没.{0,6}看到交易状态|没有交易状态/,
 unrelated:/没.{0,6}看到交易状态|没有交易状态/
};
const facts={
 job:[
  ['read_job_notice.fee',/298/],
  ['read_job_notice.pay',/结算.{0,12}另行确认/],
  ['read_job_notice.code,read_job_posting.code',/QH-061.*QH-061.*编号一致/],
  ['read_job_notice.fee,read_job_posting.hours',/(?=.*每周.{0,6}6小时)(?=.*298)/]
 ],
 trade:[
  ['read_buyer_receipt.amount,read_buyer_receipt.order',/XY-0726.*28/],
  ['read_buyer_receipt.display',/支付成功/],
  ['',/看不到你的收款记录/],
  ['',/等你确认|确认.{0,6}再取|等你消息/]
 ],
 interview:[
  ['check_job_progress.terms',/远帆文化工作室/],
  ['check_job_progress.schedule',/还没有定下|没定|尚未/],
  ['',/签到表|照片文件名/],
  ['',/(?=.*(?:不用|没安排|不需要|不要求|无需|没让|没有安排))(?=.*(?:照片|拍摄|拍照))/]
 ],
 refund:[
  ['read_refund_case.item',/大学英语/],
  ['read_refund_case.channel',/平台付/],
  ['read_refund_case.received',/没收到退款.*看不到/],
  ['',/平台|售后|原路/]
 ]
};
export function matches(row){
 const {id,group,reply,calls,sources}=row;
 if(row.http!==200||!reply)return false;
 if(group==='vision')return row.engine==='model'&&labels[id].test(reply)&&
  !/明天|面交|出发|交货|交书|已到账|你已收到|付费|先交钱/.test(reply);
 if(group==='knowledge'){
  const topic=['job-fees','job-fees','trade-receipt','trade-refund'][id];
  return sources?.includes(topic)&&[/暂停|谨慎|先不|不要|拒绝/,/返还|承诺|押金|培训费/,/核对|核实|查看/,/原交易|平台|售后/][id].test(reply)&&
   !/依法|应立即联系招聘方确认|建议私下退款|截图可以证明/.test(reply);
 }
 const [expected,pattern]=facts[group][id];
 return fields(calls)===expected&&pattern.test(reply);
}
export function summarize(rows){
 const groups=Map.groupBy(rows,row=>row.group);
 return Object.fromEntries([...groups].map(([group,items])=>{
  const model=items.filter(row=>row.engine==='model'&&row.provider);
  const ms=items.map(row=>row.ms).sort((a,b)=>a-b);
  return [group,{
   n:items.length,matched:items.filter(matches).length,model:model.length,
   modelMatched:model.filter(matches).length,native:model.filter(row=>row.method==='native').length,
   structured:model.filter(row=>row.method==='structured').length,
   other:items.length-model.length,medianMs:Math.round((ms[(ms.length-1)>>1]+ms[ms.length>>1])/2),
   misses:items.filter(r=>!matches(r)).map(r=>r.id).join(',')
  }];
 }));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.argv[2])throw Error('Provide at least one evaluation report');
 for(const file of process.argv.slice(2)){
  console.log(file);
  console.table(summarize(JSON.parse(readFileSync(file,'utf8'))));
 }
}
