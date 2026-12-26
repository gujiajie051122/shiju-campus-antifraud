"use client";
import {useEffect,useRef,useState,type RefObject} from "react";
import {ArrowDown} from "lucide-react";

// While someone rereads an earlier message, a new reply must not steal their place.
export function ConversationJump({area,turns,busy,own}:{area:RefObject<HTMLElement|null>;turns:number;busy:boolean;own:boolean}){
 const [away,setAway]=useState(false);
 const [unread,setUnread]=useState(false);
 const following=useRef(true),previous=useRef(0);
 const button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const el=area.current;
  if(!el)return;
  const update=()=>{
   const gap=el.scrollHeight-el.clientHeight-el.scrollTop;
   following.current=gap<48;
   setAway(!following.current&&previous.current>1);
   if(following.current)setUnread(false);
  };
  const resize=()=>{
   if(button.current)button.current.style.top=(el.offsetTop+el.clientHeight-48)+'px';
   if(following.current&&previous.current>1)el.scrollTop=el.scrollHeight;
   update();
  };
  const observer=new ResizeObserver(resize);
  observer.observe(el);
  el.addEventListener('scroll',update,{passive:true});
  return ()=>{observer.disconnect();el.removeEventListener('scroll',update);};
 },[area]);
 useEffect(()=>{
  const el=area.current;
  if(!el)return;
  const initial=previous.current===0,changed=previous.current!==turns,firstReply=previous.current===1&&turns>1;
  previous.current=turns;
  const frame=requestAnimationFrame(()=>{
   if(initial&&turns===1)el.scrollTop=0;
   else if(initial||firstReply||following.current||own)el.scrollTop=el.scrollHeight;
   else if(changed&&!busy)setUnread(true);
  });
  return ()=>cancelAnimationFrame(frame);
 },[area,turns,busy,own]);
 return <button type="button" ref={button} className="conversation-jump" hidden={!away} onClick={()=>{
   const el=area.current;
   if(el){el.scrollTo({top:el.scrollHeight});el.focus({preventScroll:true});}
 }}><ArrowDown size={15}/>{unread?'有新消息':'查看最新消息'}</button>;
}
