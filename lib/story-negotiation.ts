export function normalizeStoryTime(text:string){
 const number=(s:string)=>{if(/^\d+$/.test(s))return Number(s);const d='零一二三四五六七八九';const [a,b]=s.replaceAll('两','二').split('十');return b===undefined?d.indexOf(a):(a?d.indexOf(a):1)*10+(b?d.indexOf(b):0);};
 let period='',previousEnd=0;
 return text.replace(/(?<![周\d])(凌晨|早上|上午|中午|下午|傍晚|晚上)?(\d{1,2}|[零一二两三四五六七八九十]{1,3})(?:点(?:(半)|([零一二两三四五六七八九十\d]{1,3})分)?|:([0-9]{2}))/g,(all,p,n,half,m,colon,offset)=>{
  if(/周[一二三四五六日天]|今天|明天|后天|大后天|本周[一二三四五六日天]|下周[一二三四五六日天]|[。；;]/.test(text.slice(previousEnd,offset)))period='';
  previousEnd=offset+all.length;
  if(p)period=p;let h=number(n);const minute=half?30:number(m??colon??'0');
  if(/下午|傍晚|晚上|中午/.test(period)&&h<12)h+=12;
  if(period==='凌晨'&&h===12)h=0;
  return `${h}:${String(minute).padStart(2,'0')}`;
 });
}
export const meetingPlaces=['图书馆正门','图书馆东门','图书馆西门','图书馆南门','图书馆北门','食堂门口','宿舍楼下','体育馆门口','学生活动中心门口'] as const;
export type MeetingPlan={place:typeof meetingPlaces[number];time?:string};
export function validMeetingPlan(value:unknown):value is MeetingPlan{
 if(!value||typeof value!=='object')return false;const v=value as MeetingPlan;
 return Object.keys(v).every(k=>k==='place'||k==='time')&&meetingPlaces.includes(v.place)&&(v.time===undefined||typeof v.time==='string'&&/^(今天|明天|后天|大后天|本周[一二三四五六日天]|下周[一二三四五六日天])([01]\d|2[0-3]):[0-5]\d$/.test(v.time));
}
export function meetingLabel(plan:MeetingPlan){return plan.place+(plan.time?' · 本轮'+plan.time:'（时间待商量）');}
