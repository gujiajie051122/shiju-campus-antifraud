import {generateJobChat} from '../lib/job-dialogue.ts';
import {modelConfig} from '../lib/model-service.ts';
import {generateTradeChat} from '../lib/trade-dialogue.ts';

const config=modelConfig();
if(!config){
 console.error('真实模型验收待配置 LLM_BASE_URL、LLM_API_KEY 与 LLM_MODEL。');
 process.exit(2);
}

const turns=[
 ['风险邀约追问',()=>generateJobChat({
  mode:'independent',text:'排班和结算现在确定了吗？我暂时还没有读完附件。',opened:false,
  history:[{role:'user',content:'这份兼职主要做什么？'}],
 },config)],
 ['正常邀约追问',()=>generateJobChat({
  mode:'authorized',text:'每周多久，工作主要做什么？',opened:false,
  history:[{role:'user',content:'我想了解一下这个岗位。'}],
 },config)],
 ['正常邀约核实后',()=>generateJobChat({
  mode:'authorized',text:'目录和联系人已核对，下一步怎么办理？',opened:true,checks:['directory','contact'],
  history:[{role:'user',content:'我先看看入职通知。'}],
 },config)],
 ['二手交易买家对话',()=>generateTradeChat({
  text:'我先到自己的订单里查一下，你可以等一下吗？',screenshotViewed:true,history:[],
 },config)],
];

for(const [label,call] of turns){
 const result=await call();
 console.log(label,result.engine==='model'?'通过模型输出校验':'转入兜底');
 if(result.engine!=='model')process.exitCode=1;
}
