import {useState} from 'react';
import type {FlowStage} from '@/lib/flow-stream';
import {formatWorkshopMeta,type ReplyMeta} from '@/lib/provider-labels';

// The header identifies only the current reply. Do not retain a route, timing,
// or model history, or attribute an old response to a new turn after replay.
export function useTurnFlow(){
 const [stage,setStage]=useState<FlowStage>('planning');
 const [latest,setLatest]=useState<{id:string;engine:ReplyMeta['engine']}>();
 function begin(signal:AbortSignal){
  setStage('planning');
  return {
   report(value:FlowStage){
    if(!signal.aborted)setStage(value);
   },
   finish(id:string,engine?:ReplyMeta['engine']){
    if(!signal.aborted)setLatest(engine?{id,engine}:undefined);
   }
  };
 }
 function sourceFor(id?:string){
  if(!latest||latest.id!==id)return;
  return formatWorkshopMeta(latest);
 }
 return {stage,begin,sourceFor};
}
