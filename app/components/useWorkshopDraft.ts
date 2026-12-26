import {useState,useEffect} from 'react';

// Text only. A reload can recover an unsent message in the same tab. Neither
// the durable history, exported runs nor a replay ever inherit this draft.
function restored(key:string){
 try{return key&&typeof window!=='undefined'?sessionStorage.getItem(key)?.slice(0,1000)??'':'';}
 catch{return '';}
}
export function useWorkshopDraft(scene:'job'|'trade',run?:{id:string;decision?:unknown}|null){
 const key=run?'shiju.draft.'+scene+'.'+run.id:'';
 const closed=!!run?.decision;
 const [value,setValue]=useState(()=>({key,text:closed?'':restored(key)}));
 if(key!==value.key)setValue({key,text:closed?'':restored(key)});
 useEffect(()=>{
  if(!key||key!==value.key)return;
  try{
   if(closed||!value.text.trim())sessionStorage.removeItem(key);
   else sessionStorage.setItem(key,value.text);
  }catch{/* A blocked storage area must not block typing. */}
 },[key,value,closed]);
 function change(next:string|((old:string)=>string)){
  setValue(old=>({key,text:typeof next==='string'?next:next(old.key===key?old.text:'')}));
 }
 return [value.key===key?value.text:'',change] as const;
}
