import {scenarioRecords} from './scenario-records.ts';
import {progressFor} from './review-journey.ts';
import type {StoryRun} from './story-branches.ts';

export const routes={learning:'群内招聘',interview:'入职面试',delivery:'教材交付',refund:'订单退款'};
type Route=keyof typeof routes;

function route(r:StoryRun):Route{
 return 'logs' in r?(r.mode==='learning'?'learning':'interview'):(r.scenario??'delivery');
}

export function verificationSeries(rows:ReturnType<typeof scenarioRecords>){
 const completed=rows.filter(r=>r.run.decision&&!r.run.branch?.parent)
  .map(r=>({...r,route:route(r.run),ended:('logs' in r.run?r.run.logs.at(-1)?.at:r.run.completedAt)??r.at}))
  .sort((a,b)=>Date.parse(b.ended)-Date.parse(a.ended));
 const groups=[...new Set(completed.map(r=>r.route))];
 return groups.map(id=>{
  const sample=completed.filter(r=>r.route===id).slice(0,5).reverse();
  const points=sample.map(row=>{
   const checks=progressFor(row.run,[]).rows;
   return {id:row.run.id,at:row.ended,href:row.href,total:checks.length,
    seen:checks.filter(c=>c.seen).length,missing:checks.filter(c=>!c.seen).map(c=>c.label)};
  });
  const latest=points.at(-1)!;
  const previous=points.at(-2);
  const delta=previous?latest.seen-previous.seen:null;
  const note=delta===null?'已记录第一次核查。':delta===0?'与上次查看的项数相同。':'比上次'+(delta>0?'多':'少')+'查了 '+Math.abs(delta)+' 项。';
  const repeated=latest.missing.map(label=>({label,missed:points.filter(p=>p.missing.includes(label)).length}))
   .filter(m=>m.missed>=2).sort((a,b)=>b.missed-a.missed)[0];
  const suggestion=repeated?'最近 '+points.length+' 次有 '+repeated.missed+' 次漏查'+repeated.label+'，下次先补这一项。'
   :latest.missing.length?'还可补查'+latest.missing.join('、')+'。':'本轮核查项已看全。';
  return {id,title:routes[id],points,latest,note,suggestion};
 });
}
