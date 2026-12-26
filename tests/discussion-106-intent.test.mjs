import test from 'node:test';
import assert from 'node:assert/strict';
import {explainRequest} from '../lib/episode-options.ts';
import {parseDiscussion} from '../lib/episode-discussion.ts';
const episode={level:'advanced',variant:1};
test('questions in either order compare the same two options without committing',()=>{
 for(const [intent,lines] of Object.entries({
  both:['第一个和第二个差在哪？','第二种和第一种有什么区别？','第2项跟第1项有什么不一样？','后者和前者的区别在哪？'],
  first:['前面那个是什么意思？','前者具体指的是什么呀？'],
  second:['后面那条说的是什么呢？','第二个到底指什么？'],
 })){
  for(const text of lines){
   assert.equal(explainRequest(text,episode),intent,text);
   for(const scene of ['learning','interview','delivery','refund'])assert.ok(parseDiscussion({episodeDiscussion:true,episode,scene,text}));
  }
 }
 for(const text of ['前面那个订单是多少钱？','我决定选后面那个','第一个和第一个差在哪？','前面那条截图能证明吗','他说前面那个是什么意思？','第二个没付吗？','后面那个就行'])assert.equal(explainRequest(text,episode),undefined,text);
 assert.deepEqual(episode,{level:'advanced',variant:1});
});
