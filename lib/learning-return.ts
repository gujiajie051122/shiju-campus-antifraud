import {tracks,type Track} from './learning-tracks.ts';
import {lessons,type LearningProgress} from './learning.ts';
import {practiceBank,practiceCorrect} from './practice-bank.ts';

const topics:Record<'job'|'trade',readonly Track[]>={
 job:['identity','process','fee'],
 trade:['receipt','handover','refund','channel']
};
type ReviewOrigin={from:'job'|'trade';run:string;topic?:Track;reviewLesson?:string};
export type LearningTab='courses'|'quiz'|'ask';
type Destination={tab:LearningTab;lesson?:string;scope?:string};

// Only stable route identifiers are carried between tabs, never a return URL,
// model output, the user's draft answer, or other arbitrary query parameters.
export function readReviewOrigin(params:URLSearchParams):ReviewOrigin|undefined{
 const from=params.get('fromReview'),run=params.get('run');
 if((from!=='job'&&from!=='trade')||!run||!/^[\w-]{1,80}$/.test(run))return;
 if(['fromReview','run','topic'].some(k=>params.getAll(k).length>1))return;
 const topic=topics[from].find(t=>t===params.get('topic'));
 const reviewLesson=topic?relatedLesson(topic,params.get('reviewLesson')):undefined;
 return {from,run,topic,...(reviewLesson&&params.getAll('reviewLesson').length===1?{reviewLesson}:{})};
}
function relatedLesson(topic:Track,id?:string|null){
 if(topic==='process'&&id==='job-record')return id;
 if((topic==='receipt'||topic==='channel')&&id==='trade-record')return id;
}
export function returnToReview({from,run,topic}:ReviewOrigin){
 const params=new URLSearchParams({run});
 if(topic)params.set('topic',topic);
 return (from==='job'?'/review':'/simulation/trade')+'?'+params+'#review-practice';
}
export function validQuizScope(value:string|null){
 return value&&(value==='wrong'||lessons.some(l=>l.id===value)||practiceBank.some(q=>q.id===value))?value:'';
}
export function learningPath({tab,lesson,scope}:Destination,origin?:ReviewOrigin){
 const params=new URLSearchParams();
 if(tab!=='courses')params.set('tab',tab);
 if(tab==='courses'&&lesson&&lessons.some(l=>l.id===lesson))params.set('lesson',lesson);
 if(scope&&validQuizScope(scope)&&(tab==='quiz'||origin))params.set('scope',scope);
 if(origin){
  params.set('fromReview',origin.from);
  params.set('run',origin.run);
  if(origin.topic)params.set('topic',origin.topic);
  if(origin.topic&&origin.reviewLesson&&relatedLesson(origin.topic,origin.reviewLesson))params.set('reviewLesson',origin.reviewLesson);
 }
 return params.size?'/learn?'+params:'/learn';
}

// These totals cover saved work for the lesson across this browser. They are
// neither the review's two practice answers nor a score for this simulation.
export function learningSnapshot(topic:Track,progress:LearningProgress,reviewLesson?:string){
 const track={...tracks[topic],lesson:relatedLesson(topic,reviewLesson)??tracks[topic].lesson};
 const items=practiceBank.filter(item=>item.lesson===track.lesson);
 const done=items.filter(item=>progress.practice?.[item.id]);
 const revisit=done.filter(item=>item.kind==='材料分析'?progress.practice?.[item.id].review:
  practiceCorrect(item,progress.practice?.[item.id])===false);
 return {title:track.title,lesson:track.lesson,complete:progress.completed.includes(track.lesson),
  total:items.length,submitted:done.length,revisit:revisit.length};
}
