import {useEffect,useRef,type KeyboardEvent} from 'react';

export function sendOnEnter(event:KeyboardEvent<HTMLTextAreaElement>){
 // Some IMEs end composition before dispatching the Enter key that selects a candidate.
 if(event.key!=='Enter'||event.shiftKey||event.nativeEvent.isComposing||event.keyCode===229)return;
 event.preventDefault();
 if(!event.repeat)event.currentTarget.form?.requestSubmit();
}

export function useWorkshopViewport(){
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const viewport=window.visualViewport;
  if(!viewport)return;
  let frame=0;
  const measure=()=>{
   const host=root.current;
   if(!host)return;
   // On phones the visual viewport shrinks under the keyboard while 100dvh can stay unchanged.
   const input=document.activeElement;
   const typing=host.contains(input)&&input?.matches('textarea,input:not([type=radio],[type=checkbox])');
   const reduced=viewport.scale===1&&window.innerHeight-viewport.height>105;
   if(reduced&&(typing||host.hasAttribute('data-keyboard'))){
    // Retain the layout while a tap moves focus from the textarea to Send.
    if(typing&&input)host.dataset.keyboard=input.closest('.job-composer,.trade-composer')?'composer':'panel';
    host.style.setProperty('--keyboard-height',Math.floor(viewport.height)+'px');
    host.style.setProperty('--keyboard-top',Math.round(viewport.offsetTop)+'px');
   }else{
    host.removeAttribute('data-keyboard');
    host.style.removeProperty('--keyboard-height');
    host.style.removeProperty('--keyboard-top');
   }
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
  viewport.addEventListener('resize',schedule);
  viewport.addEventListener('scroll',schedule);
  document.addEventListener('focusin',schedule);
  return ()=>{
   cancelAnimationFrame(frame);
   viewport.removeEventListener('resize',schedule);
   viewport.removeEventListener('scroll',schedule);
   document.removeEventListener('focusin',schedule);
  };
 },[]);
 return root;
}
