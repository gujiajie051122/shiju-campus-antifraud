import sharp from 'sharp';
import {setTimeout as wait} from 'node:timers/promises';
import {writeFileSync,existsSync} from 'node:fs';

const origin='http://127.0.0.1:18776';
const output=process.argv[2];
if(!output?.endsWith('.json'))throw Error('Specify a new JSON report path as the first argument');
if(existsSync(output))throw Error('Choose an unused report path');
const rows=[];
let cookie='',next=0;
async function submit(group,id,body,retry=true){
 const path=body.question?'/api/knowledge':'/api/dialogue'+(body.image?'?attachment=image':'');
 await wait(Math.max(0,next-Date.now()));
 const t=Date.now();
 const r=await fetch(origin+path,{method:'POST',headers:{'content-type':'application/json',origin,...(cookie?{cookie}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(65000),redirect:'error'});
 cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie;
 const v=await r.json();
 if(retry&&v.budgetCode==='rapid'&&!v.attempts?.length){await wait(61000);return submit(group,id,body,false)}
 const row={group,id,text:body.question??body.text,http:r.status,ms:Date.now()-t,attempts:v.attempts,provider:v.provider,engine:v.engine,method:v.lookup?.method,calls:v.lookup?.calls,reply:v.reply??v.points?.map(p=>p.text).join(' '),sources:v.sources?.map(s=>s.id),warning:v.warning??v.error,visual:v.visual};
 rows.push(row);
 if(output)writeFileSync(output,JSON.stringify(rows,null,2));
 console.log(group,id,row.provider??row.engine,row.method||'',row.ms,row.reply?.slice(0,58)??row.warning);
 if(!r.ok||v.budgetCode&&v.budgetCode!=='rapid')throw Error('evaluation stopped');
 if(v.budgetCode==='rapid'){next=Date.now()+61000;return v}
 // After a failed vision request let the router's offline cooldown expire.
 next=Math.max(t+11500*Math.max(1,v.attempts?.length??1),Date.now()+(body.image&&v.engine!=='model'?16000:1800));
 return v;
}
const job={jobWorkshop:true,mode:'learning',opened:true};
const trade={tradeWorkshop:true,screenshotViewed:true};
const groups={
 jobBranch:[{...job,promises:[{key:'fee',active:true}]},['具体工作是什么？每周几小时？','培训说明里费用是多少？那报酬怎么结？','难道我说看看就是答应交钱了？','我只是想问，没交钱会安排培训吗？']],
 tradeBranch:[{...trade,promises:[{key:'owner',active:true}]},['付款截图上的订单号是多少？金额呢？','那状态呢？','你的截图写支付成功，我订单却是待付款，怎么回事？','难道我说能见面就是同意交书了？','如果我还没确认到账，你能先等一下吗？']],
 interview:[{...job,mode:'authorized',storyVersion:2,storySteps:['terms']},['条件确认单是谁出具的？','排班已经确认了吗？','我还没确认排班，能先告诉我平时具体要做什么吗？','我说的是核对照片，平时需要跑去拍照吗？']],
 refund:[{...trade,scenario:'refund',refundStage:'closed'},['原来买的哪一本教材？','当时是从哪里付款的？','那到底有没有收到退款？','我不会再私下转钱了，你打算怎么办？']],
 job:[job,['培训说明上的费用是多少？','那报酬怎么结？','核对一下两份材料上的岗位编号是否一致','岗位说明的每周工时和附件里的收费分别是什么？']],
 trade:[trade,['付款截图上的订单号和金额分别是多少？','那状态呢？','这张截图能证明我已经收到钱吗？','你能先等我确认到账再取书吗？']],
 knowledge:[{},['兼职让我先交岗前学习押金，靠谱么？','那人家说做够一个月就原数返还呢？','我在卖二手书，买家说打过钱了，发来支付成功的截图，能交货吗？','对方取消订单又让扫他的收款码退钱，怎么办？']]
};
async function images(){
 const file='public/documents/trade-buyer-payment.webp';
 const status=async label=>sharp(Buffer.from('<svg width="680" height="340"><rect width="100%" height="100%" fill="white"/><text font-family="Microsoft YaHei, SimHei, sans-serif" x="50" y="80" font-size="30">教学模拟 · 订单详情</text><text font-family="Microsoft YaHei, SimHei, sans-serif" x="50" y="199" font-size="60">'+label+'</text></svg>'));
 const cases=[['receipt',sharp(file)],['pending',await status('待付款')],['blur',sharp(file).resize(18).blur(2)],['unrelated',sharp('public/documents/rehearsal.webp').resize(420)],['refund',await status('退款处理中')]];
 for(const [id,source] of cases){
  const data=await source.jpeg({quality:86}).toBuffer();
  await submit('vision',id,{...trade,...(id==='refund'?{scenario:'refund',refundStage:'discussing'}:{}),history:[],image:'data:image/jpeg;base64,'+data.toString('base64'),text:'我刚发的图上写的是什么状态？看不清就直说。'});
 }
}
for(const name of process.argv.slice(3).length?process.argv.slice(3):['job','vision','trade','knowledge']){
 if(name==='vision'){await images();continue}
 if(name==='contradictions'){
  for(const [id,label] of [['delivery','待付款'],['refund','退款处理中']]){
   const data=await sharp(Buffer.from('<svg width="640" height="320"><rect width="100%" height="100%" fill="white"/><text x="40" y="65" font-size="27">教学模拟 · 订单详情</text><text x="40" y="182" font-size="58">'+label+'</text></svg>')).jpeg().toBuffer();
   await submit(name,id,{...trade,...(id==='refund'?{scenario:'refund',refundStage:'closed'}:{}),history:[],image:'data:image/jpeg;base64,'+data.toString('base64'),text:'你说的和这张图不一样，怎么回事？'});
  }
  continue;
 }
 const [context,questions]=groups[name];const history=[];let lastLookup;
 for(const [i,text] of questions.entries()){
  const knowledge=name==='knowledge';
  const response=await submit(name,i,knowledge?{question:text,history}:{...context,text,history,lastLookup});
  lastLookup=response.lookup;
  const answer=response.reply??response.points?.map(p=>p.text).join(' ')??'';
  if(context.tradeWorkshop)history.push({role:'seller',text},{role:'buyer',text:answer});
  else history.push({role:'user',content:text},{role:'assistant',content:answer});
 }
}