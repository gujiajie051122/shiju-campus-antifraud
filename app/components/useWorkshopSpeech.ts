"use client";

import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';

type SpeechRecognitionEventLike={
 results:ArrayLike<ArrayLike<{transcript:string}>>;
};

type SpeechRecognitionLike={
 lang:string;
 continuous:boolean;
 interimResults:boolean;
 start:()=>void;
 stop:()=>void;
 abort:()=>void;
 onresult:((event:SpeechRecognitionEventLike)=>void)|null;
 onerror:((event:{error?:string})=>void)|null;
 onend:(()=>void)|null;
};

type SpeechRecognitionCtor=new()=>SpeechRecognitionLike;

function getSpeechCtor():SpeechRecognitionCtor|undefined{
 if(typeof window==='undefined')return undefined;
 const win=window as unknown as {SpeechRecognition?:SpeechRecognitionCtor;webkitSpeechRecognition?:SpeechRecognitionCtor};
 return win.SpeechRecognition??win.webkitSpeechRecognition;
}

const noopSubscribe=()=>()=>{};

export function useWorkshopSpeech({
 onTranscript,
 onNotice,
}:{
 onTranscript:(text:string)=>void;
 onNotice?:(message:string)=>void;
}){
 const speechAvailable=useSyncExternalStore(noopSubscribe,()=>Boolean(getSpeechCtor()),()=>false);
 const ttsAvailable=useSyncExternalStore(noopSubscribe,()=>typeof window!=='undefined'&&'speechSynthesis' in window,()=>false);
 const [listening,setListening]=useState(false);
 // The request holds the render's session. Turning narration back on creates
 // a new one so late replies from an earlier session stay silent.
 const [audioSession,setAudioSession]=useState<symbol|null>(null);
 const liveAudio=useRef<symbol|null>(null);
 const recognitionRef=useRef<SpeechRecognitionLike|null>(null);
 const onTranscriptRef=useRef(onTranscript);
 const onNoticeRef=useRef(onNotice);
 useEffect(()=>{onTranscriptRef.current=onTranscript;onNoticeRef.current=onNotice;},[onTranscript,onNotice]);

 const stopSpeaking=useCallback(()=>{
  if(typeof window!=='undefined'&&'speechSynthesis' in window){
   try{window.speechSynthesis.cancel();}catch{}
  }
 },[]);

 const stopAll=useCallback(()=>{
  liveAudio.current=null;
  setAudioSession(null);
  const mic=recognitionRef.current;
  recognitionRef.current=null;
  try{mic?.abort();}catch{}
  setListening(false);
  stopSpeaking();
 },[stopSpeaking]);

 useEffect(()=>stopAll,[stopAll]);

 const speak=useCallback((text:string)=>{
  if(!audioSession||audioSession!==liveAudio.current||!ttsAvailable||!text.trim())return;
  try{
   window.speechSynthesis.cancel();
   const utterance=new SpeechSynthesisUtterance(text.slice(0,500));
   utterance.lang='zh-CN';
   utterance.rate=1.02;
   window.speechSynthesis.speak(utterance);
  }catch{}
 },[audioSession,ttsAvailable]);

 const toggleAudio=useCallback(()=>{
  if(!ttsAvailable){
   onNoticeRef.current?.('当前浏览器暂不支持语音朗读，可直接阅读文字回复。');
   return;
  }
  const next=liveAudio.current?null:Symbol('workshop speech');
  liveAudio.current=next;
  setAudioSession(next);
  if(!next)stopSpeaking();
 },[stopSpeaking,ttsAvailable]);

 const toggleMic=useCallback(()=>{
  if(listening){
   try{recognitionRef.current?.stop();}catch{}
   setListening(false);
   return;
  }
  const Ctor=getSpeechCtor();
  if(!Ctor){
   onNoticeRef.current?.('当前浏览器暂不支持语音输入，请使用文字键盘输入。');
   return;
  }
  stopSpeaking();
  try{
   const instance=new Ctor();
   instance.lang='zh-CN';
   instance.continuous=false;
   instance.interimResults=false;
   instance.onresult=event=>{
    if(recognitionRef.current!==instance)return;
    const parts:string[]=[];
    for(let i=0;i<event.results.length;i++){
     const item=event.results[i]?.[0]?.transcript;
     if(item)parts.push(item);
    }
    const transcript=parts.join('').trim();
    if(transcript){
     onTranscriptRef.current(transcript.slice(0,1000));
     onNoticeRef.current?.('语音已转为文字，确认无误后点击发送即可。');
    }
   };
   instance.onerror=event=>{
    if(recognitionRef.current!==instance)return;
    setListening(false);
    if(event.error==='aborted')return;
    const message=event.error==='not-allowed'||event.error==='service-not-allowed'
     ?'浏览器没有允许语音输入，可在网站权限中开启麦克风或继续打字。'
     :event.error==='network'?'语音服务暂时无法连接，请使用文字输入。'
     :event.error==='no-speech'?'没有听到声音，可以再说一次或打字。':'未能识别到语音，请检查麦克风权限或改用文字输入。';
    onNoticeRef.current?.(message);
   };
   instance.onend=()=>{
    if(recognitionRef.current!==instance)return;
    setListening(false);
    recognitionRef.current=null;
   };
   recognitionRef.current=instance;
   instance.start();
   setListening(true);
  }catch{
   setListening(false);
   onNoticeRef.current?.('麦克风未能启动，可直接使用文字输入。');
  }
 },[listening,stopSpeaking]);

 return {speechAvailable,ttsAvailable,listening,audioOn:audioSession!==null,toggleMic,toggleAudio,speak,stopAll};
}
