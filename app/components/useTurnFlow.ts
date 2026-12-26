import {useState} from 'react';
import type {FlowStage} from '@/lib/flow-stream';
import type {ReplyMeta} from '@/lib/provider-labels';

export type TurnReceipt={meta:ReplyMeta;events:FlowStage[]};
// Ephemeral display only. Keep operational telemetry out of exported student records.
export function useTurnFlow(){
 const [stage,setStage]=useState<FlowStage>('planning');
 const [receipts,setReceipts]=useState<Record<string,TurnReceipt>>({});
 function begin(signal:AbortSignal){
  const events:FlowStage[]=[];
  setStage('planning');
  return {
   report(value:FlowStage){
    if(signal.aborted)return;
    setStage(value);
    events.push(value);
   },
   finish(id:string,meta?:ReplyMeta){
    if(signal.aborted||!meta)return;
    const entry={meta,events};
    setReceipts(old=>({...Object.fromEntries(Object.entries(old).slice(-19)),[id]:entry}));
   }
  };
 }
 return {stage,begin,receipts};
}
