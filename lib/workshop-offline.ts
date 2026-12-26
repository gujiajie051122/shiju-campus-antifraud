// Explicit client-only recovery after an interrupted text turn. Keep model
// transports and server credentials out of this dependency tree.
import {explainRequest,optionPair} from './episode-options.ts';
import type {episodeDiscussion} from './practice-episodes.ts';
import {jobTurnReply,type JobChatInput} from './job-conversation.ts';
import {planLookup} from './workshop-plan.ts';
import {fallbackLookup} from './workshop-lookup.ts';
import {questionsPaymentWait,tradeGroundedReply} from './trade-grounding.ts';
import {tradeReceiptQuestion,tradeReceiptAnswer,onlyDeclinesTradePickup} from './trade-conversation.ts';
import {tradePerspective} from './trade-perspective.ts';
import type {TradeChat} from './trade-dialogue.ts';
import type {ToolTrace} from './workshop-catalog.ts';

type LocalReply={text:string;meta:{engine:'rules'};lookup?:ToolTrace;attachment?:never};
const local=(text:string,lookup?:ToolTrace):LocalReply=>({text,meta:{engine:'rules'},...(lookup?{lookup}:{})});

export function explainLocally(input:NonNullable<ReturnType<typeof episodeDiscussion>>){
 const choices=optionPair(input.scene,input.episode);
 const focus=explainRequest(input.text,input.episode);
 if(!focus)throw Error('No visible choice');
 return local(focus==='both'?'一种是'+choices[0].description+'。另一种是'+choices[1].description+'。'
  :choices[focus==='first'?0:1].description+'。');
}

export function answerLocally(input:JobChatInput|TradeChat):LocalReply{
 if('image' in input&&input.image)throw Error('Offline image interpretation unavailable');
 const plan=planLookup(input);
 if(plan){
  const result=fallbackLookup(input,plan);
  if(result)return local(result.reply,result.lookup);
 }
 if('mode' in input)return local(jobTurnReply(input));
 const point=tradePerspective(input);
 if(point)return local(point.fallback);
 const grounded=tradeGroundedReply(input);
 if(grounded)return local(grounded);
 if(/怎么联系|如何联系|不方便接电话|别打电话|发消息就行|联系我|能不能文字/.test(input.text))return local('咱们就在这里发消息吧。你方便了再回我。');
 if(input.scenario==='refund'){
  if(/哪(?:一)?本|书名/.test(input.text))return local('我取消的是那本二手大学英语教材。');
  if(/怎么付|哪.{0,5}付|支付方式|付款渠道/.test(input.text))return local('当时是在平台上付的书款。');
  if(/退款|退钱|到账|收到了|流水|退给|支出/.test(input.text))return local('我这边还没收到退款。你查完再跟我说吧。');
  return local('你具体想问取消订单的哪一步？');
 }
 const receipt=tradeReceiptQuestion(input.text);
 if(receipt)return local(tradeReceiptAnswer(receipt,input.screenshotViewed));
 if(questionsPaymentWait(input))return local('我这里有付款提示，但看不到你那边的收款情况。等你核实了我们再约。');
 if(onlyDeclinesTradePickup(input.text)||/等等|等我|等你|先别来|暂缓/.test(input.text))return local('好，我先不过去，等你确认了再说。');
 if(/哪(?:一)?本|书名/.test(input.text))return local('我要的是二手高等数学教材。');
 if(/付款|没收到|钱|到账|支付|收款|流水/.test(input.text))return local('我这边看到的是付款提示，你收到没有我看不到。');
 return local('我没太听明白，你说的是刚才哪件事？');
}
