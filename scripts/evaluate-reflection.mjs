import {reviewSamples} from './review-samples.mjs';
import {validateContextSelection} from '../lib/reflection-context.ts';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

const origin='http://127.0.0.1:18776';
const rows=[];
let cookie='';
for(const [i,{body,context,messages}] of reviewSamples().entries()){
 if(process.argv.length>3&&!process.argv.slice(3).includes(String(i+1)))continue;
 if(rows.length)await wait(31000);
 const payload=JSON.stringify({...body,consent:true});
 assert.ok(!messages.some(t=>payload.includes(t)));
 const start=Date.now();
 try{
 const response=await fetch(origin+'/api/reflection',{method:'POST',headers:{origin,'Content-Type':'application/json',...(cookie?{cookie}:{})},body:payload,signal:AbortSignal.timeout(30000)});
 cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
 const data=await response.json();
 const valid=validateContextSelection(data,context);
 const row={scene:['求职引导','面试','交书','退款'][i],status:response.status,provider:data.provider,attempts:data.attempts,budget:data.budgetCode,ms:Date.now()-start,engine:data.engine,valid:!!valid,choice:valid?.trainingId,reason:valid?.reasonFeedback,focus:valid?.focusIds,factor:valid?.factorId,options:context.training.map(t=>t.id)};
 console.log(row);rows.push(row);
 if(!response.ok||!valid||!row.choice||row.engine!=='model'||!row.reason||i===2&&row.reason.focusId!=='trade-buyer')process.exitCode=1;
 }catch(e){
  const row={scene:['求职引导','面试','交书','退款'][i],error:e.name,ms:Date.now()-start};
  rows.push(row);console.log(row);process.exitCode=1;
 }
 if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(rows,null,2));
}
