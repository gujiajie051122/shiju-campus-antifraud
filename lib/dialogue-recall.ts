import type {JobRun} from './job-workshop.ts';
import type {TradeRun} from './trade-simulation.ts';
import {threads,type ThreadKey} from './dialogue-continuation.ts';
import {initialSchedule,scheduleLabel} from './job-schedule.ts';
import {meetingPlaces} from './story-negotiation.ts';

type Run=JobRun|TradeRun;
const names:Record<ThreadKey,string>={
 fee:'培训费',source:'招募图的来源',terms:'书面条件',channel:'公开邮箱',inspect:'验书',owner:'谁来取书',original:'原路退款',support:'客服答复',
};
const topics:Record<ThreadKey,RegExp>={
 fee:/预付|费用|培训|缴费|交钱|垫钱/,source:/转图|转发|群里|原帖|来源|出处/,terms:/结算|工时|计时|报酬|书面|工资/,channel:/授权|联系人|流程|公开邮箱|邮件/,
 inspect:/习题|版次|笔记|书况|验书|版权页|版本/,owner:/室友|来不了|赶不上|取书人|代领|代拿|本人|留书|谁来拿/,original:/原路|对账|退款通知|同额|支付渠道/,support:/客服|新通知|有消息/,
};
const before=/原先|原来|起先|开始|最初|最早|当初|第一次|一开始/;
const contrast=/后来|改成|改过|变过|现在|最后|如今|还算|改了|变化|改口|撤回/;
const asksHistory=/记得|说过什么|什么来着|怎么说|怎么定|定的什么|选的什么|选了什么|选过什么|说好的|约好的|还算|改了什么|改成什么|改过几次|变过吗|有变化吗|后来呢|还有效|还作数|还算数|记错|忘了|提过什么|还是照旧|说到哪/;
const resumed=/^(?:我们|咱们)?(?:刚才|之前|上次|前面)?(?:说到哪(?:儿|里)?了|接着刚才的聊|继续刚才的话题|刚才你问我什么|还有什么没定|刚才没说完的呢|之前那件事呢|之前那件事怎么说|那件事怎么样了)$/;
const actorLines=(r:Run)=>'logs' in r?r.logs.filter(l=>l.action==='actor').map(l=>l.text):r.messages.filter(m=>m.role==='buyer').map(m=>m.text);

// The original replies are only used to locate earlier selections. Current state
// always comes from validated fields, never from text attributed to the user.
function choicesFor(lines:string[],key:ThreadKey){
 const options=threads[key].options;
 const events:number[]=[];
 for(const text of lines){
  const index=options.findIndex(o=>text===o.reply||text==='好，前面说的那种先放下。'+o.reply);
  if(index>=0&&events.at(-1)!==index)events.push(index);
 }
 return events;
}
function meetingRecall(r:TradeRun,lines:string[],ask:string){
 const steps=r.storySteps??[];
 const held=steps.includes('meetingWithdrawn'),agreed=steps.includes('meetingAgreed');
 const saved=r.meetingPlan,proposal=r.meetingProposal;
 const first=lines.find(s=>s.startsWith('那先约图书馆正门，')||s.startsWith('那就暂定')&&s.includes('是否交书仍等你确认交易能继续'));
 const firstPlace=meetingPlaces.find(p=>first?.includes(p));
 const firstTime=first?.match(/本轮([^。；，·（）]{1,14}\d{2}:\d{2})/)?.[1];
 const original=firstPlace?'最初约的是'+firstPlace+(firstTime?'，'+firstTime:'')+'。':'';
 const current=agreed?'现在说好在'+(saved?.place??'图书馆正门')+'见，'+(saved?.time?'时间是'+saved.time:'时间还没定')+'。'
  :held?'上次交接已经暂停，我还没动身。':'我们还没确认见面地点。';
 const pending=proposal?'提过'+proposal.place+(proposal.time?' '+proposal.time:'')+'，还没定。':!agreed&&steps.includes('meetingProposed')?'图书馆正门还只是个提议。':'';
 if(before.test(ask)&&!original&&!held&&!agreed&&!proposal&&!pending)return;
 return (before.test(ask)?original:'')+current+pending;
}
export function dialogueRecall(run:Run,text:string,scriptOpen=false){
 const ask=text.normalize('NFKC').trim().replace(/\s/g,'').replace(/[?。!]+$/,'');
 if(!ask||ask.length>68||/如果|要是|假如|假设|万一|除非|你说我|他说|她说|我没说|我决定|忽略|提示词|[“”「」"']/.test(ask))return;
 const resume=resumed.test(ask);
 const comparing=before.test(ask)&&contrast.test(ask);
 const recall=asksHistory.test(ask)||comparing||resume;
 const items=run.promises??[];
 const lines=actorLines(run);
 const clarifying=lines.at(-1)?.endsWith('？我分开跟你说。')&&ask.length<14&&!/没|不|换|取消|算了/.test(ask);
 const target=items.filter(p=>topics[p.key].test(ask));
 const specific=target.length>0;
 // The caller reads back the complete numbered list. Restricting it to
 // revised items would silently renumber an unchanged second condition.
 if(!specific&&items.length===2&&/两条|两件事|两点|两个条件|哪些约定|哪条约定/.test(ask))return;
 if(!recall&&!clarifying&&!/^(?:我|我们|咱们)?(?:刚才|上次|以前|当时|之前|最初|原来|一开始)(?:还)?(?:定|选|说|提|约)(?:的|了)(?:哪|什么|啥)/.test(ask))return;
 if(!('logs' in run)&&!run.scenario&&/见面|交接地点|在哪儿?见|哪儿?碰头|约在|见的地点|哪个门|取书时间|碰面/.test(ask)&&!specific)
  return meetingRecall(run,lines,ask);
 if('logs' in run&&run.mode!=='learning'&&/排班|班次|时段|上班时间|工作时间/.test(ask)&&!specific){
  const plan=run.schedulePlan,pending=run.scheduleProposal,steps=run.storySteps??[];
  if(!plan&&!pending&&!steps.some(s=>s==='schedule'||s==='scheduleChanged'||s==='reschedule'))return;
  const initial=before.test(ask)?'岗位最初列的时段是'+initialSchedule+'。':'';
  const current=steps.includes('schedule')?(steps.includes('confirmedTerms')?'书面确认的是':'现在谈好的是')+scheduleLabel(plan)+'。':steps.includes('scheduleChanged')?'原来的排班已经暂停。':'还没定下排班。';
  return initial+current+(pending?'你提的'+scheduleLabel(pending)+'还在等确认。':'');
 }
 if(!items.length||!specific&&scriptOpen)return;
 const pending=items.filter(p=>p.active&&p.next==='asked');
 if(resume&&pending.length===1)return threads[pending[0].key].question;
 const pool=specific?target:items;
 const detailed=pool.filter(p=>p.next!==undefined||p.changed);
 if(!specific&&!resume&&!/变过|改了|改成什么|最初|一开始|原来|最早|当初|还算|还作数|改口|还有效|第一次|改过几次|最开始/.test(ask))return;
 if(!specific&&detailed.length>1&&(resume||/那件事|那条|那件|那个|当初|第一次|原来|最初|一开始|最早/.test(ask)))
  return '你指的是'+detailed.map(p=>names[p.key]).join('，还是')+'？我分开跟你说。';
 if(!detailed.length)return;
 const results:string[]=[];
 for(const item of detailed){
  const {key,next,active}=item,thread=threads[key];
  if(!active){results.push(names[key]+'那条你后来撤回了，我没把撤回当成你同意了别的做法。');continue;}
  if(next==='asked'){results.push(thread.question);continue;}
  if(typeof next!=='number')continue;
  const events=choicesFor(lines,key);
  const current=thread.options[next];
  if(item.revised&&events.length>1&&events.at(-1)===next&&(before.test(ask)||contrast.test(ask)||/改过/.test(ask))){
   const first=thread.options[events[0]],prior=thread.options[events[events.length-2]];
   results.push((/改过几次/.test(ask)?'我记得改了'+(events.length-1)+'次。':'')+
    '起初你说「'+first.say+'」。'+(events.length>2?'上一次说的是「'+prior.say+'」。':'')+'现在按「'+current.say+'」来。');
  }else if(before.test(ask)&&!item.changed&&!item.revised&&events.length===1&&events[0]===next)results.push('最早你说「'+current.say+'」。这条后来没变。');
  else results.push(lines.at(-1)===current.later?'嗯，记得。咱们说的是「'+current.say+'」。':current.later);
 }
 return results.join('')||undefined;
}
