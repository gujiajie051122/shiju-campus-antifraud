import type {StoryRun} from '@/lib/story-branches';
import {reviewFeedback} from '@/lib/review-feedback';
import styles from './ReviewGoal.module.css';

// Derived locally on every visit, including a completed branch after a rollback.
export function ReviewGoal({run,history,next}:{run:StoryRun;history:StoryRun[];next:string}){
 const feedback=reviewFeedback(run,history);
 const goal=feedback?.goal;
 return <div className={styles.goal} aria-label="本轮练习目标">
  {feedback?.progress&&<p className={styles.progress}>{feedback.progress}</p>}
  <h3>{goal?'重试目标 · '+goal.skill:'下一步'}</h3>
  {goal&&<details><summary>为什么练这一步</summary><p>{goal.observed}</p></details>}
  <p>{goal?.next??next}</p>
  {goal&&<a href="#review-practice">查看本轮练习</a>}
 </div>;
}
