import {meetingPlaces,meetingLabel,normalizeStoryTime,type MeetingPlan} from './story-negotiation.ts';
import type {TradeRun} from './trade-simulation.ts';
import type {TradeStoryStep} from './trade-story.ts';
export function meetingNegotiation(run:TradeRun,text:string,hypothetical:boolean){
 if(run.scenario||run.decision)return;
 const steps=run.storySteps??[];
 // Asking where the buyer is cannot create or change a meeting.
 if(/你(?:人|现在|已经|还|是不是|到底|刚才|还要|到底要){0,4}(?:去|在|到|到了|到达).{0,10}(?:食堂|图书馆|门口|宿舍|体育馆|活动中心|东门|西门|南门|北门).{0,5}(?:吗|没|了没|没有|呢|了吗|$)/.test(text)&&!/改到|改去|换到|明天|后天|几点|方便|可以|怎么样|见面|来取/.test(text)){
  const place=run.meetingPlan?meetingLabel(run.meetingPlan):steps.includes('meetingAgreed')?'图书馆正门':undefined;
  return {text:'我还没出发。'+(place?'之前说的是'+place+'，等你确认再过去。':steps.includes('meetingWithdrawn')?'之前的约定已经取消了，先不过去。':'咱们还没定好交接安排。'),steps,patch:{}};
 }
 if(!run.meetingProposal&&/^(?:按新安排|确认新安排)$/.test(text))return {text:'现在没有待确认的新安排。'+(run.meetingPlan?'之前说的是'+meetingLabel(run.meetingPlan)+'。':'咱们先把时间和地点说清楚，我先不过去。'),steps,patch:{}};
 if(/^(?:咱们|我们|之前|刚才)?(?:之前|刚才|到底|最后)?(?:约的?|定的?|说好)?(?:在)?(?:哪儿|哪里|哪|什么地方)(?:见|见面|碰头|交接|取书|拿书)?(?:来着|啊|呢|呀)?$/.test(text)){
  const agreed=run.meetingPlan?meetingLabel(run.meetingPlan):steps.includes('meetingAgreed')?'图书馆正门，时间还没定':'';
  const proposed=run.meetingProposal?meetingLabel(run.meetingProposal):!agreed&&steps.includes('meetingProposed')?'图书馆正门':'';
  const previous=agreed?'说好的是'+agreed+'。':steps.includes('meetingWithdrawn')?'上次见面先取消了。':'还没有定下地点。';
  return {text:previous+(proposed?'提过'+proposed+'，还没确认。':''),steps,patch:{}};
 }
 if(run.meetingProposal&&/^(?:取消|撤回)(?:这个|刚才的)?(?:新提议|新安排)$|^(?:不改了|不要改|保留原安排)$/.test(text)){
  if(hypothetical)return {text:'可以先讨论，现在不改已有安排。',steps,patch:{}};
  return {text:steps.includes('meetingAgreed')?'好，保留原来确认的安排，新提议撤回。':'好，新提议撤回，原约定仍处于暂停状态，需要重新商量。',steps,patch:{meetingProposal:undefined}};
 }
 if(/取消|撤回|先不交接|暂不交接/.test(text))return;
 if(run.meetingProposal&&(/按新安排|确认新安排|就按这个|刚才说的地点可以/.test(text)||/你确认按这个新安排吗/.test(run.messages.filter(m=>m.role==='buyer').at(-1)?.text??''))&&/^(?:可以|好的?|(?:我)?同意(?:这个安排|这个时间|这样安排)?|就按这个安排|就这么定了?|没问题|就按这个|按新安排|确认新安排|刚才说的地点可以)$/.test(text)&&!hypothetical){
  return {text:`那就暂定${meetingLabel(run.meetingProposal)}。出发前再联系，是否交书仍等你确认交易能继续。`,steps:[...new Set([...steps.filter(s=>!['meetingWithdrawn','handoverReady'].includes(s)),'meetingProposed','meetingAgreed'])] as TradeStoryStep[],patch:{meetingPlan:run.meetingProposal,meetingProposal:undefined}};
 }
 if(run.meetingPlan&&!run.meetingProposal&&/^(?:刚才说的地点可以|就按原安排)$/.test(text)&&!hypothetical)return {text:`还是${meetingLabel(run.meetingPlan)}，出发前再联系。`,steps,patch:{}};
 const place=meetingPlaces.find(p=>text.includes(p))??(/食堂/.test(text)?'食堂门口':/宿舍/.test(text)?'宿舍楼下':undefined);
 const normalized=normalizeStoryTime(text);const clock=/(大后天|后天|明天|今天|本周[一二三四五六日天]|下周[一二三四五六日天])?[^\d]{0,3}(\d{1,2}):(\d{2})/.exec(normalized);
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
 if(run.meetingProposal&&/不改了|不要改|保留原安排/.test(text))return {text:run.meetingPlan?'好，保留原来确认的安排。':'好，新提议先撤回，交接仍待重新商量。',steps,patch:{meetingProposal:undefined}};
 if(run.meetingPlan&&/在哪见|哪里见|还是.*见|接下来|下一步/.test(text))return {text:`暂定的是${meetingLabel(run.meetingPlan)}，出发前再联系，尚未交书。`,steps,patch:{}};
}
