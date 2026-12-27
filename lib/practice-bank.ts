import {courseContent} from './course-content.ts';
import {courseNotes} from './course-notes.ts';
import {practiceGuides,practiceScenes} from './practice-scenes.ts';
export const practiceKinds=['单选题','多选题','判断题','材料分析'] as const;
export type PracticeKind=typeof practiceKinds[number];
export type PracticeQuestion={id:string;lesson:string;topic:string;kind:PracticeKind;skill:string;material:string;question:string;options:string[];correct:number[];optionNotes:string[];explanation:string;sourceId:string;reference:string[];sample:string};
export type PracticeResponse={answer:number[]|string;review:boolean;at:string};
export const practiceBank:PracticeQuestion[]=[];
for(const [ci,c] of courseContent.entries()){
 const n=courseNotes[c.id];
 const [evidence,path,...checks]=practiceGuides[c.id];
 const subjects=checks.map(([label])=>label),reference=checks.map(([,detail])=>detail);
 const sample=`${evidence}我会${path}，重点核对${subjects.join('、')}。`;
 for(const [si,material] of [c.scene,...practiceScenes[c.id]].entries()){
  const base={lesson:c.id,topic:c.topic,material,sourceId:c.sourceId,reference,sample};
  function add(k:number,kind:PracticeKind,skill:string,question:string,options:string[],correct:number[],notes:string[],explanation:string){
   const shift=(ci+si+k)%Math.max(options.length,1),order=options.map((_,i)=>(i+shift)%options.length);
   practiceBank.push({...base,id:`bank-${c.id}-${si+1}-${k+1}`,kind,skill,question,options:order.map(i=>options[i]),correct:order.flatMap((i,j)=>correct.includes(i)?[j]:[]),optionNotes:order.map(i=>notes[i]),explanation});
  }
  add(0,'单选题','选择下一步','面对这段情境，下一步更合理的是？',
   [c.action,c.wrong1,c.wrong2],[0],[n.why,evidence,n.reminder],n.why);
  add(1,'单选题','区分证据与推断','根据现有信息，哪一项判断更严谨？',
   [evidence,'只要有人提供材料，就可以认定对方的说法可靠。','仅凭当前疑点就可以认定某个具体的人已经违法。'],[0],
   [n.why,'材料的来源和能证明的事项仍需分别核实。','风险线索能提示我们暂停核查，不能替代事实调查。'],n.why);
  add(2,'单选题','寻找核对入口','针对本情境，应优先采用哪条核对路径？',
   [path,'只向当前联系人反复求证。','先尝试一次有风险的操作，再根据结果判断是否可靠。'],[0],
   [evidence,'同一个人重复保证，无法提供独立证据。','一次尝试就可能带来损失，操作成功也不能保证后续安全。'],
   `可以${path}。${evidence}`);
  add(3,'多选题','落实核实动作','下列哪些做法有助于妥善处理这段情境？',
   [n.steps[0],n.steps[1],c.wrong1,c.wrong2],[0,1],[n.why,n.reminder,evidence,`更稳妥的做法是${path}。`],n.steps.join(''));
  add(4,'多选题','明确核对范围','处理这件事，需要重点核对哪些内容？',
   [...subjects,'对方的态度是否足够诚恳'],[0,1,2],
   [...reference,'态度不能证明身份、流程或交易事实。'],reference.join(''));
  add(5,'判断题','辨别处理误区',`有人建议“${c.wrong1}”。这样处理是否合理？`,
   ['合理','不合理'],[1],[evidence,n.why],`${evidence}更稳妥的做法是${c.action}。`);
  add(6,'判断题','理解核实边界',`在上述情境中，选择“${c.action}”是否合理？`,
   ['合理','不合理'],[0],[n.why,`这一步有助于核实情况。${evidence}`],n.steps.join(''));
  add(7,'材料分析','分析并表达','现有材料能说明什么？你会通过什么渠道，重点核对哪些内容？',[],[],[],evidence);
 }
}
export function practiceCorrect(q:PracticeQuestion,response:PracticeResponse|undefined):boolean|undefined{
 if(!response||q.kind==='材料分析')return undefined;
 const selected=response.answer;return Array.isArray(selected)&&selected.length===q.correct.length&&q.correct.every(i=>selected.includes(i));
}
export function readPractice(value:unknown):Record<string,PracticeResponse>{
 const data=value&&typeof value==='object'?value as Record<string,unknown>:{};const result:Record<string,PracticeResponse>={};
 for(const q of practiceBank){const raw=data[q.id];if(!raw||typeof raw!=='object')continue;const r=raw as PracticeResponse;
  if(typeof r.review!=='boolean'||typeof r.at!=='string')continue;
  if(q.kind==='材料分析'){if(typeof r.answer!=='string'||!r.answer.trim()||r.answer.length>1000)continue;}
  else if(!Array.isArray(r.answer)||!r.answer.length||new Set(r.answer).size!==r.answer.length||r.answer.some(i=>!Number.isInteger(i)||i<0||i>=q.options.length)||(q.kind!=='多选题'&&r.answer.length!==1))continue;
  result[q.id]={answer:Array.isArray(r.answer)?[...r.answer]:r.answer,review:r.review,at:r.at};
 }return result;
}
