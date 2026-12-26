import type {JobRun} from './job-workshop.ts';
import {normalizeStoryTime} from './story-negotiation.ts';

import {initialSchedule} from './job-terms.ts';
export {initialSchedule};
const weekdays = ['周一','周二','周三','周四','周五','周六','周日'] as const;
type Shift = {day:typeof weekdays[number]; start:string; end:string};
export type JobSchedule = [Shift, Shift];

const minutes = (clock:string) => {
 const [hour,minute] = clock.split(':').map(Number);
 return hour * 60 + minute;
};
const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function validJobSchedule(value:unknown):value is JobSchedule {
 if(!Array.isArray(value)||value.length!==2)return false;
 if(!value.every(slot=>slot&&typeof slot==='object'&&Object.keys(slot).length===3
  &&weekdays.includes(slot.day)&&typeof slot.start==='string'&&typeof slot.end==='string'
  &&clockPattern.test(slot.start)&&clockPattern.test(slot.end)&&minutes(slot.end)>minutes(slot.start)))return false;
 return value[0].day!==value[1].day&&value.reduce((total,slot)=>total+minutes(slot.end)-minutes(slot.start),0)===360;
}

export function customSchedule(text:string):JobSchedule|undefined {
 const normalized=normalizeStoryTime(text).replaceAll('周天','周日');
 const pad=(clock:string)=>clock.padStart(5,'0');
 const proposed=[...normalized.matchAll(/(周[一二三四五六日])\s*(?:的)?\s*(?:从)?(\d{1,2}:\d{2})(?:开始)?\s*(?:到|至|[—–~-])\s*(?:当天)?\s*(\d{1,2}:\d{2})/g)]
  .map(([,day,start,end])=>({day,start:pad(start),end:pad(end)}));
 if(!validJobSchedule(proposed))return;
 return proposed;
}

// Legacy records without an explicit schedule used the same two shifts.
export function agreedHours(run:JobRun):JobSchedule|undefined{
 if(!run.storySteps?.includes('schedule'))return;
 return run.schedulePlan??[{day:'周二',start:'18:00',end:'21:00'},{day:'周六',start:'14:00',end:'17:00'}];
}

export const scheduleLabel=(plan?:JobSchedule)=>plan
 ?plan.map(({day,start,end})=>day+start+'–'+end).join('、')
 :'周二18:00–21:00、周六14:00–17:00';

// Only read confirmation records still present in this branch. An old user
// suggestion, a quoted shift or an unaccepted counteroffer is not an agreement.
export function previousHours(run:JobRun){
 if(!run.storySteps?.includes('scheduleChanged'))return;
 for(let i=run.logs.length-1;i>=0;i--){
  const {action,text}=run.logs[i];
  const written=action==='directory'&&text.startsWith('模拟公开渠道书面确认：');
  const confirmed=action==='actor'&&(/(?:^|\n)好，我记下周.+这是我们刚确认的排班意向/.test(text)
   ||/(?:^|\n)好，那?先按周二18:00–21:00、周六14:00–17:00/.test(text));
  if(!written&&!confirmed)continue;
  const plan=customSchedule(text);
  if(plan)return plan;
 }
}

export function dayRecall(run:JobRun,text:string){
 const matched=/^(?:那|还有|我|我记得|所以|刚才|之前|你说|我是问|我问的是|是想问|请问|就是说|我记错了){0,4}(?:你|我|说的|是|那)?(?:周|星期|礼拜)([一二三四五六日天])(?:我|的班|的时间|的排班|那天)?(?:是|不是|到底|要|要不要|还|安排在|从){0,3}(?:几点(?:到几点)?|什么时候|什么时间|哪个时段|有(?:没有)?(?:我|我的)?(?:班|排班|安排)|上班|有空|\d{1,2}:\d{2})?(?:上班|下班|开始|结束|来|到|去|见面)?(?:的|来着|吗|吧|呢|呀|啊|没){0,3}$/.exec(text);
 if(!matched)return;
 const day='周'+matched[1].replace('天','日');
 const active=agreedHours(run);
 if(!active&&!run.scheduleProposal&&!run.storySteps?.includes('scheduleChanged'))return;
 const slot=active?.find(s=>s.day===day);
 const pending=run.scheduleProposal?.find(s=>s.day===day);
 const current=slot?(run.storySteps?.includes('confirmedTerms')?'书面确认的是':'排班意向是')+day+slot.start+'–'+slot.end+'。'
  :active?day+'不在当前排班里，现在记的是'+scheduleLabel(active)+'。'
  :run.storySteps?.includes('scheduleChanged')?'原排班已暂停，'+day+'没有确认的班。':'目前还没定下排班。';
 return current+(pending?'新提议里'+day+'是'+pending.start+'–'+pending.end+'，还没有确认。':'');
}

// A request to move one existing shift does not revoke the other shift.
// The carried-over hours are a proposal and still need explicit acceptance.
export function moveShift(run:JobRun,text:string){
 const active=agreedHours(run);
 if(!active||/不想|不要|不是|没说|没有|没打算|别改|不改|不换|是否已经|\d{1,2}:\d{2}/.test(text))return;
 const ask=/周([一二三四五六日天])(?:那天|的班|的时段)?(?:能|可以|想|能不能|可不可以)?(?:移|挪|换|改|调)(?:到|成|去)周([一二三四五六日天])/.exec(text);
 if(!ask)return;
 if(/或|还是/.test(text)||(text.match(/(?:移|挪|换|改|调)(?:到|成|去)周/g)?.length??0)>1)return {reply:'这里有几个换班选项，你想把哪一天换到哪一天？原排班先保留。'};
 const from='周'+ask[1].replace('天','日'),to='周'+ask[2].replace('天','日');
 if(!active.some(slot=>slot.day===from)||active.some(slot=>slot.day===to))return {reply:'目前说好的是'+scheduleLabel(active)+'。要改哪一天、换到哪一天？我先不改原排班。'};
 const plan=active.map(slot=>slot.day===from?{...slot,day:to}:slot);
 if(!validJobSchedule(plan))return;
 return {plan,reply:'如果起止时间不变，可以把'+from+'换到'+to+'，这样是'+scheduleLabel(plan)+'。原排班先保留。如果两个时段都合适，回复“确认新排班”。'};
}
