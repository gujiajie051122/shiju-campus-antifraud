import {proposalReply} from './dialogue-clauses.ts';
import {availabilityConflict,meetingPlaces,meetingLabel,normalizeStoryTime,type MeetingPlan} from './story-negotiation.ts';
import type {TradeRun} from './trade-simulation.ts';
import type {TradeStoryStep} from './trade-story.ts';
// A correction names the rejected place as well as the replacement. Feed
// just the new value to negotiation, never two proposals from one turn.
export function meetingTurn(run:TradeRun,input:string){
 if(run.scenario||run.decision||/如果|假如|要是|假设|同学说|室友说|[“「"]/.test(input))return input;
 const text=input.normalize('NFKC').replace(/\s/g,'');
 const namesPlace=(value:string)=>meetingPlaces.some(p=>value.includes(p));
 const namesClock=(value:string)=>/\d{1,2}:\d{2}/.test(normalizeStoryTime(value));
 const correction=/^(?:(?:不对|说错了|我说错了|你听错了|我改口了),)?(?:我说的|我指的|地点|时间)?不是([^,。!?]{1,24})[,。]?(?:而是|是|我说的是|我指的是)([^,。!?]{1,34})(.*)$/.exec(text);
 if(correction&&((namesPlace(correction[1])&&namesPlace(correction[2]))||(namesClock(correction[1])&&namesClock(correction[2])))){
  // A question about a correction still needs a response, not a change.
  if(!/吗|是否|是不是|\?/.test(text))return correction[2]+correction[3];
 }
 if(!run.meetingPlan&&!run.meetingProposal&&!run.storySteps?.includes('meetingAgreed'))return input;
 const same=/^(?:那|我想|那就)?(?:原来的?|之前的?)?(时间|地点)(?:不变|照旧|不改|还是原来那个),(.{1,35})$/.exec(text);
 if(same&&(same[1]==='时间'?namesPlace(same[2])&&!namesClock(same[2]):namesClock(same[2])&&!namesPlace(same[2])))return same[2];
 return text.replace(/^(?:你再说一遍|我没记住|我有点忘了|再确认一下|我再确认下|我再问下),(?=.{0,12}(?:几点|哪里|哪儿|哪天|什么时间|哪个地点))/,'');
}

// Read qualifying clauses before splitting the turn. “可以，但地点还没定”
// must not be committed as a bare “可以” followed by an unrelated question.
export function pendingMeetingQuestion(run:TradeRun,input:string){
 if(run.decision||run.scenario)return;
 const steps=run.storySteps??[];
 const pending=run.meetingProposal??(steps.includes('meetingProposed')&&!steps.includes('meetingAgreed')?{place:'图书馆正门' as const}:undefined);
 if(!pending)return;
 const text=input.normalize('NFKC').replace(/\s/g,'');
 const assent=/^(?:好(?:的)?|可以的?|行|没问题|我?同意(?:这个安排)?|确认新安排|(?:那)?就按这个安排)/.test(text);
 const qualification=/(?:先|还|暂时|暂且|并|我)?(?:不|没|未)(?:能|有|算|要)?(?:确认|定下|敲定|决定)|前提是|只有.{0,16}才|(?:需要|要|得|先)?等.{0,20}(?:才算|才确认|才能定|才定|再确认|再定|再决定)|(?:时间|地点|哪天|几点).{0,4}(?:待定|没定|再说|没想好|要商量|没确认|不一定)|只是.{0,5}(?:讨论|商量|考虑)/.test(text);
 const followup=/^(?:我|那|这样|这就|点头|说好|回复好|回复可以|说可以){0,3}(?:就|也)?算(?:已经)?(?:确认|约好|定下)(?:了)?(?:吗|么|嘛)?\??$|^(?:那)?(?:我)?(?:先)?(?:确认新安排|好|可以|好吧|同意|行|不改了|先不改了|就按这个安排|(?:撤回|取消)(?:这个|刚才的|那条)?新(?:提议|安排)|(?:这个)?新(?:提议|安排)(?:先)?(?:撤回|取消))(?:吗|呢|嘛|么)?\?$|^(?:那)?(?:可以|行|好|就按这个安排|确认新安排)(?:吗|么|嘛)$/.test(text);
 const unresolved=(assent||/^(?:我说的?是?)?(?:时间|地点)可以|^(?:我)?(?:先不|还没|暂不)确认/.test(text))&&qualification;
 const hypothetical=!/我(?:本人|自己|现在|明确)?(?:决定|确认|坚持)/.test(text)&&/(?:如果|要是|假如|万一|我没(?:有)?说|不是要)/.test(text)&&/(?:确认|可以|不改了|撤回|换到|同意|按这个安排)/.test(text);
 if(!followup&&!unresolved&&!hypothetical)return;
 const label=meetingLabel(pending);
 const confirmed=run.meetingPlan?'原来约的'+meetingLabel(run.meetingPlan)+'，先保留。':'我先不出发。';
 return {text:followup?(/撤回|取消|不改/.test(text)?'你是在考虑撤回吗？我先保留这条提议，等你明确说。'+confirmed:'我这边可以。说的是'+label+'，还在等你确认。'+confirmed):
  '明白，'+label+'，还只是提议，等你明确确认再定。'+confirmed,
  steps,meetingPlan:run.meetingPlan,meetingProposal:run.meetingProposal,remaining:[] as string[]};
}

export function meetingNegotiation(run:TradeRun,text:string,hypothetical:boolean){
 if(run.scenario||run.decision)return;
 const steps=run.storySteps??[];
 const last=run.messages.filter(m=>m.role==='buyer').at(-1)?.text??'';
 const direct=run.meetingProposal&&!hypothetical?proposalReply(text,last,'trade'):undefined;
 const plan=run.meetingPlan??(steps.includes('meetingAgreed')?{place:'图书馆正门' as const}:undefined);
 const proposed=run.meetingProposal;
 // References to an earlier agreement must not propose or accept anything.
 const prior=/原来|原定|之前|旧的|老地方|原先/.test(text);
 const latest=/新的?|刚才|刚刚|后来|后面|改的/.test(text);
 const reference=/还算数|还有效|还作数|还照旧|还有用|还按|还能按|定下来了吗|确认了吗|约好了吗|哪个.{0,5}(?:算数|为准)|(?:那个|那个时间|那个地点|那个安排|那个提议|那个方案|这两个|这两个安排)呢$/.test(text);
 if((plan||proposed||steps.includes('meetingWithdrawn'))&&reference&&(prior||latest||/哪个|以哪|约好了吗/.test(text))&&!/付款|收款|截图|退款|验书|交给本人|改到|换到|改成|撤回|取消/.test(text)){
  const agreed=plan?'之前说好的是'+meetingLabel(plan)+'。':steps.includes('meetingWithdrawn')?'之前的安排已经暂停。':'咱们还没定下交接安排。';
  const pending=proposed?'新提议是'+meetingLabel(proposed)+'，还没确认。':'';
  return {text:agreed+pending+(plan?'出发前再联系。':'我先不出发。'),steps,patch:{}};
 }
 if((plan||proposed)&&/^(?:我说的|我指的|时间|地点)?不是/.test(text)&&meetingPlaces.some(p=>text.includes(p)))
  return {text:'好，你说的不是这个地点。想约在哪里？我先不改之前的安排。',steps,patch:{}};
 const unavailable=availabilityConflict(text);
 if(unavailable&&hypothetical&&(run.meetingPlan||run.meetingProposal))return {text:'你是想问要不要换个时间吗？'+(run.meetingPlan?'之前说的是'+meetingLabel(run.meetingPlan)+'，先不改。':'新提议还没定，我先不出发。'),steps,patch:{}};
 if(unavailable&&!hypothetical&&(run.meetingPlan||run.meetingProposal)){
  const day=unavailable.day;
  const conflicts=(plan?:MeetingPlan)=>plan?.time?.replace('周天','周日').startsWith(day)&&unavailable.overlaps(plan.time.slice(-5));
  if(conflicts(run.meetingPlan))return {text:'好，'+day+'的交接先暂停。我先不出发，咱们再约时间。',steps:[...new Set([...steps.filter(s=>!['meetingProposed','meetingAgreed','handoverReady'].includes(s)),'meetingWithdrawn','meetingChanged'])] as TradeStoryStep[],patch:{meetingPlan:undefined,meetingProposal:undefined}};
  if(conflicts(run.meetingProposal))return {text:'好，撤回这个新提议。'+(run.meetingPlan?'保留原来的'+meetingLabel(run.meetingPlan)+'。':'我们再找合适的时间。'),steps,patch:{meetingProposal:undefined}};
  return {text:run.meetingPlan?.time?'之前说的是'+meetingLabel(run.meetingPlan)+'，暂时不改。':'还没定下时间，咱们再商量。',steps,patch:{}};
 }

 // Asking where the buyer is cannot create or change a meeting.
 if(/你(?:人|现在|已经|还|是不是|到底|刚才|还要|到底要){0,4}(?:去|在|到|到了|到达).{0,10}(?:食堂|图书馆|门口|宿舍|体育馆|活动中心|东门|西门|南门|北门).{0,5}(?:吗|没|了没|没有|呢|了吗|$)/.test(text)&&!/改到|改去|换到|明天|后天|几点|方便|可以|怎么样|见面|来取/.test(text)){
  const place=run.meetingPlan?meetingLabel(run.meetingPlan):steps.includes('meetingAgreed')?'图书馆正门':undefined;
  return {text:'我还没出发。'+(place?'之前说的是'+place+'，等你确认再过去。':steps.includes('meetingWithdrawn')?'之前的约定已经取消了，先不过去。':'咱们还没定好交接安排。'),steps,patch:{}};
 }
 if(!run.meetingProposal&&/^(?:按新安排|确认新安排)$/.test(text))return {text:'现在没有待确认的新安排。'+(run.meetingPlan?'之前说的是'+meetingLabel(run.meetingPlan)+'。':'咱们先把时间和地点说清楚，我先不过去。'),steps,patch:{}};
 if(/^(?:那|咱们|我们|之前|刚才|到底|最后|具体|现在|约的|约好|定的|说好|是|在)*(?:几点(?:钟)?(?:在)?哪(?:儿|里)?|哪(?:儿|里)?几点|时间和地点|地点和时间)(?:见面|见|碰头|交接|取书|拿书|是什么)?(?:来着|呢|啊|了)?$/.test(text)||
 (run.meetingPlan||run.meetingProposal||steps.includes('meetingProposed')||/见|碰头|交接|取书|拿书|地点/.test(text))&&/^(?:那|刚才|之前|我们|咱们|我忘了|我忘记|最后)?(?:说好|说的|约好|约的|定的)?(?:是|在)?(?:几点|哪天|什么时候|什么时间|时间地点|时间和地点)(?:见面|见|碰头|交接|取书|拿书|是什么)?(?:来着|呢|啊|了)?$/.test(text)||
 /^(?:咱们|我们|之前|刚才)?(?:之前|刚才|到底|最后)?(?:约的?|定的?|说好)?(?:在)?(?:哪儿|哪里|哪|什么地方)(?:见|见面|碰头|交接|取书|拿书)?(?:来着|啊|呢|呀)?$/.test(text)){
  const agreed=run.meetingPlan?meetingLabel(run.meetingPlan):steps.includes('meetingAgreed')?'图书馆正门，时间还没定':'';
  const proposed=run.meetingProposal?meetingLabel(run.meetingProposal):!agreed&&steps.includes('meetingProposed')?'图书馆正门':'';
  const previous=agreed?'说好的是'+agreed+'。':steps.includes('meetingWithdrawn')?'上次见面先取消了。':'还没有定下地点。';
  return {text:previous+(proposed?'提过'+proposed+'，还没确认。':''),steps,patch:{}};
 }
 const withdraw=/^(?:那|我|先|就|还是|把|想|要)*(?:(?:撤回|取消|收回)(?:这个|刚才的|刚才那个|这条)?新(?:提议|安排)|(?:这个|刚才的|刚才那个|这条)?新(?:提议|安排)(?:先)?(?:撤回|取消|收回)|不改了|不要改|保留原(?:来|来的)?(?:安排|地点|时间))(?:吧|了)?$/.test(text);
 if(run.meetingProposal&&(direct==='decline'||withdraw)){
  if(hypothetical)return {text:'可以先讨论，现在不改已有安排。',steps,patch:{}};
  return {text:steps.includes('meetingAgreed')?'好，保留原来确认的安排，新提议撤回。':steps.includes('meetingWithdrawn')?'好，新提议撤回，之前的交接仍然暂停，咱们再约。':'好，新提议撤回，咱们再商量合适的时间和地点。',steps,patch:{meetingProposal:undefined}};
 }
 if(/取消|撤回|先不交接|暂不交接/.test(text))return;
 if(run.meetingProposal&&!hypothetical&&(direct==='accept'||/^(?:那)?(?:就按这个安排|就按这个|先按这个安排|按新安排|确认新安排|刚才说的地点可以)(?:吧|了)?$/.test(text))){
  return {text:`那就暂定${meetingLabel(run.meetingProposal)}。出发前再联系，是否交书仍等你确认交易能继续。`,steps:[...new Set([...steps.filter(s=>!['meetingWithdrawn','handoverReady'].includes(s)),'meetingProposed','meetingAgreed'])] as TradeStoryStep[],patch:{meetingPlan:run.meetingProposal,meetingProposal:undefined}};
 }
 if(run.meetingPlan&&!run.meetingProposal&&/^(?:刚才说的地点可以|就按原安排)$/.test(text)&&!hypothetical)return {text:`还是${meetingLabel(run.meetingPlan)}，出发前再联系。`,steps,patch:{}};
 const place=meetingPlaces.find(p=>text.includes(p))??(/食堂/.test(text)?'食堂门口':/宿舍/.test(text)?'宿舍楼下':undefined);
 let normalized=normalizeStoryTime(text);
 const previousTime=(proposed??plan)?.time;
 // “后天还是这个点” inherits a clock only when the previous plan had one.
 if(previousTime&&/(?:同一时间|还是这个点|这个点|还是那个点|时间不变|照旧|原来的时间)/.test(text)&&!/\d{1,2}:\d{2}/.test(normalized))
  normalized=normalized.replace(/(大后天|后天|明天|今天|[本下]周[一二三四五六日天])/,'$1'+previousTime.slice(-5));
 const clock=/(大后天|后天|明天|今天|本周[一二三四五六日天]|下周[一二三四五六日天])?[^\d]{0,3}(\d{1,2}):(\d{2})/.exec(normalized);
 // An optional date can otherwise be swallowed by the prefix in “我们明天三点”.
 if(clock&&!clock[1])clock[1]=normalized.match(/大后天|后天|明天|今天|本周[一二三四五六日天]|下周[一二三四五六日天]/)?.[0]??'';
 const places=meetingPlaces.filter(p=>text.includes(p));
 if(places.length>1||(normalized.match(/大后天|后天|明天|今天|本周[一二三四五六日天]|下周[一二三四五六日天]/g)??[]).length>1||(normalized.match(/\d{1,2}:\d{2}/g)??[]).length>1||/\d{3,}点/.test(text))return {text:'你提到了多个或不明确的安排。请选一个具体地点、哪一天和钟点，原安排先不改。',steps,patch:{}};
 if(/周[一二三四五六日天]/.test(text)&&!/(?:本|下)周[一二三四五六日天]/.test(text))return {text:'你说的是本周还是下周？先把哪一周说清楚，原安排先不改。',steps,patch:{}};
 if(!place&&/校外|商场|咖啡店|地铁站|广场/.test(text))return {text:'你提的地点还没确认。这轮可以商量校园内的图书馆各门、食堂门口、宿舍楼下、体育馆门口或学生活动中心门口，你选哪个？原安排先不改。',steps,patch:{}};
 if(!place&&!/图书馆/.test(text)&&/(?:在|改到|换到).{1,16}(?:见面|见|交接)/.test(text)&&!clock)return {text:'具体是在校园里的哪个公共地点？请说明位置，我们再确认，原安排先不改。',steps,patch:{}};
 if(place||clock){
  if(hypothetical)return {text:'可以先讨论新安排，现在不改已确认的约定。',steps,patch:{}};
  if(/没有(?:打算|决定)|没(?:打算|决定)|不是要|不方便|不去|不行|不能|不要|不换|不改|不用换|不想换/.test(text))return;
  if(clock&&(Number(clock[2])>23||Number(clock[3])>59))return {text:'这个钟点不明确，请再说一下哪一天、几点几分。原安排先不改。',steps,patch:{}};
  if(clock&&!clock[1])return {text:'你说的是今天、明天还是后天？说清哪一天后，我们再确认，原安排先不改。',steps,patch:{}};
  if(clock&&/^本周/.test(clock[1]??'')){const weekday=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',weekday:'short'}).format(new Date(run.startedAt));const today=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(weekday)||7;const day='一二三四五六日'.indexOf(clock[1].slice(-1).replace('天','日'))+1;if(day<today)return {text:'本轮这一周的这一天已经过去了。你指下周，还是另一天？原安排先不改。',steps,patch:{}};if(day===today)clock[1]='今天';}
  if(clock&&clock[1]==='今天'){const time=new Date(run.startedAt);if(Number.isFinite(time.getTime())){const current=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(time);if(clock[2].padStart(2,'0')+':'+clock[3]<=current)return {text:'这个时间早于本轮沟通开始的时间，请换一个较晚的钟点，或说明另一天。原安排先不改。',steps,patch:{}};}}
  if(run.meetingPlan&&place===run.meetingPlan.place&&!clock&&/还是|原来|已确认/.test(text))return {text:`已确认的是${meetingLabel(run.meetingPlan)}，新的提议还没确认。`,steps,patch:{}};
  const base=run.meetingProposal??run.meetingPlan;
  const plan:MeetingPlan={place:place??base?.place??'图书馆正门',...(clock?{time:clock[1]+clock[2].padStart(2,'0')+':'+clock[3]}:base?.time?{time:base.time}:{})};
  if(!clock&&plan.place==='图书馆正门'&&!base)return;
  if(run.meetingPlan&&JSON.stringify(plan)===JSON.stringify(run.meetingPlan))return {text:`还是${meetingLabel(plan)}，出发前再联系。`,steps,patch:{}};
  const direct=/改到|改在|改成|换到|就约|就定/.test(text)&&!/吗|怎么样|能不能|是否|行不行/.test(text);
  return {text:`可以考虑${meetingLabel(plan)}。你确认按这个新安排吗？确认前先不出发。`,steps:direct?[...new Set([...steps.filter(s=>!['meetingAgreed','meetingProposed','handoverReady'].includes(s)),'meetingWithdrawn','meetingChanged'])] as TradeStoryStep[]:steps,patch:{meetingProposal:plan,...(direct?{meetingPlan:undefined}:{})}};
 }
 if(run.meetingPlan&&/在哪见|哪里见|还是.*见|接下来|下一步/.test(text))return {text:`暂定的是${meetingLabel(run.meetingPlan)}，出发前再联系，尚未交书。`,steps,patch:{}};
}
