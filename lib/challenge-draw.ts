// Draw only at a new session boundary. A repeated answer is possible, so the
// previous outcome alone cannot reveal which evidence the next case contains.
export function drawChallenge<T extends string>(
 options:readonly [T,...T[]], recent:readonly T[], random:()=>number,
):T{
 const horizon=options.length*2;
 const sample=recent.slice(0,horizon);
 // Favour underrepresented variants. After two full rounds without a variant,
 // catch it up even if the random source keeps favouring the same case.
 const overdue=sample.length===horizon?options.filter(option=>!sample.includes(option)):[];
 const pool=overdue.length?overdue:options;
 const weights=pool.map(option=>1/(1+sample.filter(v=>v===option).length));
 let cursor=random()*weights.reduce((sum,w)=>sum+w,0);
 for(const [i,option] of pool.entries()){
  cursor-=weights[i];
  if(cursor<0)return option;
 }
 return pool[pool.length-1];
}
