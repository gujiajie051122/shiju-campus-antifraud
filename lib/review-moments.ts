import {tracks,type Track} from './coaching-plan.ts';
import {dialogueClauses} from './dialogue-clauses.ts';
import {conditionChange,conditionNames,questionPoints,type FeeCondition} from './job-questions.ts';
import {jobChatInput} from './job-conversation.ts';
import {jobStoryResponse} from './job-story.ts';
import {tradeStoryReply} from './trade-story.ts';
import {choices,readCheckpoint,type StoryRun} from './story-branches.ts';
import {awaitingAnswer,scenarioExchange,pathFor} from './practice-episodes.ts';
import type {Episode} from './practice-episodes.ts';

// All excerpts stay in memory on this device. An index is the length of the
// original log before the line, not a text search (two turns can be identical).
type Moment={round:number;quote:string;reply?:string;index?:number;note?:string;
 earlier?:{round:number;quote:string;reply?:string};alternative?:{say:string;reply:string}};
type Turn=Omit<Moment,'earlier'|'alternative'>&{rank:number;change?:string;episode?:Episode};

const cue:Record<Track,RegExp>={
 fee:/发票|收据|票据|抵扣|培训|先交|预付|拒付/,
 identity:/最早|首发|原图|最初|公开渠道/,
 process:/工时|签到|空项|空着|交接|资料|核实的部分|整份|拍摄|照片|到场/,
 handover:/室友|书单|目录|图书馆|约好|改约/,
 receipt:/流水|同额|另一单|转给|进账|看错|说错/,
 refund:/流水|同额|另一单|转给|进账|看错|说错/,
 channel:/流水|支出|同额|转给|重复退|另一单|看错|说错/
};
const knowledgeByEvent:Record<string,string>={
 taskPartial:'这一步保留了待核对项。只交接能确认的资料，也要单独保留空项和原始记录。',
 taskPaused:'你暂停了整份任务，原排班没有撤销。恢复任务前还要核对原始记录。',
 paymentTraceOpen:'你提出了同额流水，但还没有对上订单。金额相同不能证明是哪一笔。',
 paymentTraceMatched:'你把这笔流水归到本单。聊天中的归属说明不能代替本人订单或售后记录。',
 paymentTraceOther:'你把这笔流水排除在本单之外。本单仍需单独核实。'
};
function changeOf(before:readonly string[],after:readonly string[],track:Track){
 const key=after.find(s=>!before.includes(s)&&Object.hasOwn(knowledgeByEvent,s)&&
  (s.startsWith('task')?track==='process':track==='receipt'||track==='channel'||track==='refund'));
 if(key)return {change:key,note:knowledgeByEvent[key],rank:6};
}
function episodeTrack(run:StoryRun,e:Episode){
 return 'logs' in run?run.mode==='learning'?(e.variant?'process':'identity'):'process'
  :run.scenario?'refund':'handover';
}
function alternative(run:StoryRun,turn:Turn){
 if(!turn.index)return;
 const before=readCheckpoint(run,turn.index);
 if(!before)return;
 if(turn.episode&&before.episode&&awaitingAnswer(before.episode)){
  const picked=turn.episode.followup?turn.episode.second:turn.episode.first;
  if(picked===undefined)return;
  const option=scenarioExchange(pathFor(before),before.episode).options[1-picked];
  return {say:option.say,reply:option.reply};
 }
 if(!turn.change)return;
 if('logs' in before){
  if(turn.change.startsWith('task')){
   const say=turn.change==='taskPartial'?'整份任务先暂停，等原始记录':'我先整理能核实的部分，空项先留着';
   const response=jobStoryResponse(before,say);
   if(response?.reply)return {say,reply:response.reply};
  }
  if(turn.change.startsWith('fee-')){
   const say=turn.change==='fee-receipt'?'我只接受从工资里扣':'我要求先拿到发票';
   const response=questionPoints(jobChatInput(before,say))[0];
   if(response)return {say,reply:response.answer};
  }
 }else if(turn.change.startsWith('paymentTrace')){
  const say=turn.change==='paymentTraceOther'?(before.scenario?'我有一笔28元的支出，不确定是不是退给你了':'我这边有两笔28元的进账，分不清哪笔是你的'):'我刚才看错了，那笔是另一单的';
  const reply=tradeStoryReply(before,say);
  if(reply?.text)return {say,reply:reply.text};
 }
}

// Prefer changes with recorded consequences. A later hypothetical, a
// quotation or a request to recall something cannot replace a concrete turn.
export function findMoment(run:StoryRun,track:Track):Moment|undefined{
 const lines='logs' in run?run.logs.flatMap((l,offset)=>l.action==='user'||l.action==='actor'?
  [{mine:l.action==='user',text:l.text,quoted:!!l.quote,offset}]:[])
  :run.messages.map((m,offset)=>({mine:m.role==='seller',text:m.text,quoted:false,offset}));
 const points=choices(run);
 const relevant:Turn[]=[];
 let fee:FeeCondition|undefined,round=0;
 for(const [i,l] of lines.entries()){
  if(!l.mine)continue;
  round++;
  const quote=l.text.trim();
  if(!quote)continue;
  const next=lines[i+1], reply=next&&!next.mine?next.text:undefined;
  const point=points.findIndex(p=>p.length===l.offset&&p.label.startsWith('回复「'));
  const index=point>0?point:undefined;
  const turn:Turn={round,quote,reply,index,rank:0};
  if(track==='fee'&&'logs' in run&&run.mode==='learning'&&!l.quoted){
   const change=conditionChange(quote,fee,lines[i-1]?.text);
   if(change){
    fee=change==='released'?undefined:change;
    turn.change='fee-'+change;
    turn.note=fee?'你提出的条件是「'+conditionNames[fee]+'」。需要对方明确接受，才能当作已谈妥。':'你撤回了先前的付款条件。这不代表你已经同意付款。';
    turn.rank=6;
   }
  }
  if(index){
   const prior=points[index].state,after=points[index-1].state;
   const delta=changeOf(prior.storySteps??[],after.storySteps??[],track);
   if(delta)Object.assign(turn,delta);
   const e=after.episode;
   if(!turn.rank&&e&&prior.episode&&episodeTrack(run,e)===track&&
     (e.first!==prior.episode.first||e.second!==prior.episode.second)){
    turn.episode=e;
    turn.rank=4;
    turn.note='你在这轮选了「'+scenarioExchange(pathFor(run),e).options[(e.followup?e.second:e.first)!].say+'」。这项选择只改变对话进展。';
   }
  }
  if(!turn.rank){
   const clauses=dialogueClauses(quote);
   const focus=clauses.filter(c=>!c.reported&&!c.hypothetical).map(c=>c.text).join(' ');
   if(!tracks[track].signal.test(focus)&&!cue[track].test(focus))continue;
   turn.rank=/记得|刚才说过|再说一遍|还算数|之前说的/.test(quote)?1:
    /看错|说错|改口|不对|更正|撤回|改成|改为|决定|我只|我不/.test(focus)?4:2;
  }
  relevant.push(turn);
 }
 const best=relevant.reduce<Turn|undefined>((a,b)=>!a||a.rank<=b.rank?b:a,undefined);
 if(!best)return;
 const earlier=relevant.findLast(t=>t.round<best.round&&t.quote!==best.quote&&t.rank>1);
 return {round:best.round,quote:best.quote,reply:best.reply,note:best.note,
  index:best.index&&readCheckpoint(run,best.index)?best.index:undefined,
  earlier:earlier?{round:earlier.round,quote:earlier.quote,reply:earlier.reply}:undefined,
  alternative:alternative(run,best)};
}
