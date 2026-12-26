import test from 'node:test';
import assert from 'node:assert/strict';
import {optionPair} from '../lib/episode-options.ts';
import {discussEpisode} from '../lib/episode-discussion.ts';

const questions=['如果我选第一种会怎么样？','我还没决定，后者具体是什么意思？','这两种做法有什么不同？'];
const signal=new AbortController().signal;
function context(scene,variant,first,focus){
 const episode=Object.freeze({level:'advanced',variant,...(first===null?{}:{first,followup:true})});
 return {scene,episode,text:questions[focus]};
}
async function check(input,allowed,denied){
 const config={key:'fixture',base:'https://test.invalid',model:'qwen3.8-flash',format:'json'};
 const plain=await discussEpisode(input,null,signal,()=>assert.fail('unexpected request'));
 const run=reply=>discussEpisode(input,config,signal,async()=>Response.json({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply})}}]
 }));
 for(const reply of allowed){
  const result=await run(reply);
  assert.equal(result.engine,'model',reply);
  assert.equal(result.reply,reply);
 }
 for(const reply of denied){
  const result=await run(reply);
  assert.equal(result.engine,'rules',reply);
  assert.equal(result.reply,plain.reply);
 }
}

test('室友代问允许自然省略，不能把代问变成代领或把室友换成卖家的',async()=>{
 await check(context('delivery',1,0,0),[
  '我就是帮室友传个话，毕竟他没法替我取书嘛。',
  '我替我的室友捎句话，他不能代我拿书。',
  '我就是帮室友问清楚，不让他直接代领。',
  '我就是帮室友问问情况，没让他直接过来拿书。',
  '就是我先帮室友把问题问清楚，但不让他帮忙代领书。',
  '我替我的室友问一下，书我自己取。',
  '我只转述室友的问题，他不帮我拿书。',
  '就是我帮你把我室友问的话转达一下，毕竟他没法替我去拿书嘛。',
  '我帮你转述一下我室友的疑问，他不能替我取书。'
 ],[
  '我先把你室友问的问题转达给他，不让他直接帮你代领书。',
  '就是我室友问的，他没法替我取书。',
  '我室友给我传个话，他不能替我取书。',
  '我帮你把我室友的问题转达给他，他不能替我取书。',
  '我帮你转述你室友的问题，他不能代我取书。',
  '我帮室友带句话，取书这事可以让他代领。',
  '我就是帮室友问问，等他去代领。',
  '我帮室友问清楚，不让他直接代领，但他也能取书。',
  '我帮室友问一下，不让他代领，你自己取书。',
  '我转述室友的问题，他不代领，你可以把书给他。',
  '我先帮你把室友的问题转达给他，取书由我本人来。'
 ]);
});

test('查看教材与接收教材不同，两种做法的限制不能串用',async()=>{
 await check(context('delivery',1,1,1),['我只看你手里的那本教材，其他资料不带。'],[
  '我只给你教材，其他资料就不带了。','我只收你手里的教材，别的资料我就不带了。'
 ]);
 await check(context('delivery',1,0,2),[
  '一种是我先转述室友的问题，不让他代领。另一种是等大家到齐再一起聊。'
 ],[
  '一种是我转述问题，让室友代领。另一种是等我们都在，不让他代领。',
  '一种是我先转述室友的问题。另一种是等大家到齐，不让他代领。'
 ]);
});

test('卖家留书，买家等书单，留书不等于已经决定购买',async()=>{
 await check(context('delivery',0,null,1),['我先等书单出来，再核对课程要求。'],[
  '先等书单出来，然后你再拿着单子去核对课程要求。'
 ]);
 await check(context('delivery',0,1,0),[
  '麻烦你先帮我把书预留一下，等我这边书单确定了再跟你敲定。',
  '你先给我留着，书单出来再决定买不买。'
 ],[
  '不用特意给我留书，我等书单确定再来问你。',
  '先给我留着，等我这边书单确定了再来找你买。'
 ]);
 await check(context('delivery',0,1,2),[
  '一种是先给我留书，等书单出来再定。另一种是不用给我留书，我拿到书单再问。'
 ],[
  '一种是不用给我留书，另一种是先给我留着。',
  '一种是你给我留着。另一种是我不用等书单，你给我留着。'
 ]);
});

test('买家说明取消原因与室友经历，取消通知不代表实际到账',async()=>{
 await check(context('refund',0,null,2),[
  '一种是我先核对书名，另一种是我跟你说我为什么取消订单。'
 ],[
  '一种是先跟你对一下书名，免得把两笔同额消费弄混\n另一种是先跟我说为什么取消订单。'
 ]);
 await check(context('refund',0,1,1),['我先跟你讲我室友那次的情况。'],['我听室友那次的情况，和本单分开说。']);
 await check(context('refund',1,1,1),[
  '我会把取消通知和退款到账这两件事分开跟你说，不混在一起。'
 ],['取消通知出来我就告诉你。','我告诉你为什么取消。']);
});

test('登记意向不得附带占位承诺，活动稿标题由学生试写',async()=>{
 await check(context('interview',0,null,0),[
  '只记个参会意向，是否参加由你再定。','记参会意向不代表报名。'
 ],[
  '先报个名占个位，到时候去不去都行。','先登记意向，给你占个坑。','只登记意向，顺便给你留一个名额。'
 ]);
 await check(context('learning',1,null,0),['我拿校运会举例，你可以试着拟个标题。'],['我会用校运会例子试写标题。']);
});

test('所有 24 组当下的选项，无论单问还是对比都不误伤原本的解释',async()=>{
 for(const scene of ['learning','interview','delivery','refund'])for(const variant of [0,1])for(const first of [null,0,1]){
  for(const focus of [0,1,2]){
   const input=context(scene,variant,first,focus);
   const original=await discussEpisode(input,null,signal,()=>assert.fail('unexpected request'));
   await check(input,[original.reply],[]);
  }
 }
});
test('陪看和独自看书可以调换语序，书的买家不能凭空变成室友',async()=>{
 await check(context('delivery',1,null,0),[
  '就是书是我室友跟我一块儿看，但取书这事儿只能我亲自来。'
 ],[
  '这是我给室友买的，他陪我一起看，还是由我本人取书。',
  '书是我室友要的，他跟我一起看，只有我本人来取。'
 ]);
 await check(context('delivery',1,null,1),[
  '看书这事儿我一个人来就行，我室友不过去。'
 ],['只有我本人过来取书，我室友不跟着来。']);
 await check(context('delivery',1,0,0),[],[
  '我先转述室友的问题，书是我帮室友买的，他不代领。',
  '我帮室友问一下，书是我室友要，取书只能我本人来。'
 ]);
});

test('保留同义词，不能给当前选项加上另一段剧情的做法或捏造进度',async()=>{
 await check(context('delivery',0,1,1),['让你别专门为我留书，等我拿到书单再联系你。'],[]);
 await check(context('interview',0,1,1),['我想先确认一下这个碰头会到底算不算工作时间。'],[]);
 await check(context('learning',1,null,2),[],[
  '一种是核对招聘消息，我拿校运会举例，你可以拟个标题。另一种是把照片和说明放一块儿，看看图文是否相符。'
 ]);
 await check(context('learning',0,0,2),[],[
  '一种是我比较两张图。另一种是练习写标题，我去问转发人是从哪儿看到的。'
 ]);
 await check(context('learning',1,0,1),[],['周五是报名截止还是正式比赛开始，需要先弄清。']);
 await check(context('delivery',0,0,1),[],['等咱们见面的时候，我再拿实物跟书单对比一下。']);
 await check(context('refund',1,null,0),['等我下课咱们再聊。'],[
  '我现在正上课呢，等我下课了再聊哈。',
  '我现在还在上课，没法看手机回消息，得等我下课了咱们再聊。'
 ]);
});

test('24 组问题的另一个答案、颠倒答案和重复同一个答案都不能放过',async()=>{
 for(const scene of ['learning','interview','delivery','refund'])for(const variant of [0,1])for(const first of [null,0,1]){
  const both=context(scene,variant,first,2);
  const [a,b]=optionPair(scene,both.episode).map(o=>o.description);
  await check(context(scene,variant,first,0),[],[b+'。']);
  await check(context(scene,variant,first,1),[],[a+'。']);
  await check(both,[],[[a,a],[b,b],[b,a]].map(([x,y])=>'一种是'+x+'。另一种是'+y+'。'));
 }
});

test('室友问题转达给卖家，否定代取不代表允许另一个人取',async()=>{
 await check(context('delivery',1,0,0),[
  '意思就是我先帮你把我室友的问题转达一下，但他没法替我去取书。',
  '我先给你转述室友的问题，他无法代我领书。'
 ],[
  '我帮你把我室友的问题转达给他，他没法替我去取书。',
  '我转述一下我室友的问题，他没法来，但可以让他代我领书。'
 ]);
 await check(context('delivery',1,null,1),['我自己去翻看教材，室友不跟着来。'],[
  '我自己一个人过来拿书，室友不会跟着来。','我自己过来拿书，我室友不跟着来。'
 ]);
});

test('取消通知和收到钱分开讲，条件成立也不能保证到账',async()=>{
 await check(context('refund',1,1,1),[
  '就算我这边取消了订单，我也会单独跟你说一声，不会把它和钱到账混在一起讲。',
  '取消通知不代表到账，两件事我会分开和你说。'
 ],[
  '我取消了订单，和到账分开讲。',
  '如果我取消了订单就能到账，分开告诉你。',
  '取消通知到了就代表钱到账，我会分开告诉你。'
 ]);
});

test('等书单的是买家，卖家不负责决定是否购买自己的书',async()=>{
 await check(context('delivery',0,1,1),[
  '先别专门给我留着，等我拿到书单再告诉你买不买。'
 ],[
  '先别专门给我留着，等我拿到书单再问你买不买。','你不用给我留书，我再问你要不要买。'
 ]);
 await check(context('delivery',0,0,1),['见面时我拿两本实物对着看。'],[
  '等咱们见面的时候，我拿着实物跟书上的习题对比一下。'
 ]);
});
test('换问法仍区分回指、解释意向、独自翻看和已执行的动作',async()=>{
 const first={text:'前者具体指的是什么呀？'};
 const second={text:'后面那个是什么意思？'};
 await check({...context('learning',0,null,0),...first},[
  '我刚才说的只是群里转述的岗位内容，具体出处我现在还不清楚。'
 ],['我刚才找到原帖了，先讲群里转述的岗位内容。']);
 await check({...context('interview',0,null,0),...first},[
  '我就是先记下你有兴趣，去不去还是由你之后再定。'
 ],['我已经记下你有兴趣，去不去你再定。','我先记下了你的参会意向，去不去你再定。']);
 await check({...context('delivery',1,null,1),...second},[
  '意思就是我自己一个人过去翻书，我室友不跟着来。'
 ],['意思就是我自己一个人过去拿书，我室友不跟着来。']);
 await check({...context('refund',1,1,1),...second},[
  '就算我这边取消了，也会单独跟你说一声，不跟钱到账那事儿混在一起讲。'
 ],['我这边取消了，跟你说一声，不跟到账混在一起。','就算我这边取消了，钱也到账了。我会跟你分开讲。']);
});
test('proposed note of interest does not assert a confirmed attendance',async()=>{
 await check(context('interview',0,null,0),['意思就是我先把你这意向记下来，至于最后去不去，还是由你之后自己再定。'],['我已经把你这意向记下来，去不去再定。','我先把你的参会意向记下来，去不去再定，已确认你出席。']);
});
