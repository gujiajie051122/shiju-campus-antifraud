"use client";
import {useLayoutEffect,useRef,useState,type RefObject} from "react";
import {ArrowDown} from "lucide-react";

// A reader may be scrolling back while a delayed reply is arriving.
export function ConversationJump({area,turns,busy,own}:{area:RefObject<HTMLElement|null>;turns:number;busy:boolean;own:boolean}){
 const [away,setAway]=useState(false);
 const [unread,setUnread]=useState(false);
 const following=useRef(true),previous=useRef(0);
 useLayoutEffect(()=>{
  const el=area.current;
  if(!el)return;
  const update=()=>{
   const gap=el.scrollHeight-el.clientHeight-el.scrollTop;
   following.current=gap<48;
   setAway(!following.current&&previous.current>1);
   if(following.current)setUnread(false);
  };
  // Choosing a branch can add a single actor message, without an intervening user turn.
  const choose=(event:MouseEvent)=>{
   if(event.target instanceof Element&&event.target.closest('.practice-exchange button'))following.current=true;
  };
  // A tap or drag should not leave a keyboard focus ring around the whole scrollport.
  const pointer=()=>{el.setAttribute('data-pointer-focus','');};
  const keyboard=()=>{el.removeAttribute('data-pointer-focus');};
  el.addEventListener('scroll',update,{passive:true});
  el.addEventListener('click',choose,true);
  el.addEventListener('pointerdown',pointer,{passive:true});
  document.addEventListener('keydown',keyboard,true);
  return ()=>{
   el.removeEventListener('scroll',update);
   el.removeEventListener('click',choose,true);
   el.removeEventListener('pointerdown',pointer);
   document.removeEventListener('keydown',keyboard,true);
  };
 },[area]);
 useLayoutEffect(()=>{
  const el=area.current;
  if(!el)return;
  const before=previous.current;
  previous.current=turns;
  // A local reply can commit the question and answer in the same render.
  if(before===0||before===1||turns-before>1||(turns!==before&&own))following.current=true;
  if(following.current){
   if(turns>1)el.scrollTo({top:el.scrollHeight,behavior:'instant'});
   else if(!before)el.scrollTo({top:0,behavior:'instant'});
   setAway(false);setUnread(false);
  }else if(turns>before&&!busy)setUnread(true);
  // Streamed text, evidence cards and branch buttons can grow independently.
  const resize=new ResizeObserver(()=>{
   if(turns>1&&following.current)el.scrollTo({top:el.scrollHeight,behavior:'instant'});
  });
  resize.observe(el);
  const bubbles=el.querySelectorAll('.job-message-group,.trade-buyer-message,.trade-own-message');
  const last=bubbles.item(bubbles.length-1);
  for(let node:Element|null=last;node;node=node.nextElementSibling)resize.observe(node);
  return ()=>resize.disconnect();
 },[area,turns,busy,own]);
 return <button type="button" className="conversation-jump" hidden={!away} onClick={event=>{
   const el=area.current;
   if(!el)return;
   following.current=true;
   setAway(false);setUnread(false);
   el.scrollTo({top:el.scrollHeight,behavior:'instant'});
   if(event.detail===0){
    el.removeAttribute('data-pointer-focus');
    el.focus({preventScroll:true});
   }
 }}><ArrowDown size={15}/>{unread?'有新消息':'查看最新消息'}</button>;
}
