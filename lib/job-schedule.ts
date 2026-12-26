import {normalizeStoryTime} from './story-negotiation.ts';

export const initialSchedule='周六 14:00–17:00、周日 09:00–12:00，可协商调整';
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

export const scheduleLabel=(plan?:JobSchedule)=>plan
 ?plan.map(({day,start,end})=>day+start+'–'+end).join('、')
 :'周二18:00–21:00、周六14:00–17:00';
