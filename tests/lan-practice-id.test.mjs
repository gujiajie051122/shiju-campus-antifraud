import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceId} from '../lib/practice-id.ts';

test('练习记录在没有 randomUUID 的局域网浏览器保持原格式，可连续生成不同记录',()=>{
 const legacy={getRandomValues:crypto.getRandomValues.bind(crypto)};
 const ids=new Set(Array.from({length:500},()=>practiceId(legacy)));
 assert.equal(ids.size,500);
 for(const id of ids)assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test('有原生支持时继续调用浏览器方法',()=>{
 const id=crypto.randomUUID();
 assert.equal(practiceId({randomUUID:()=>id,getRandomValues:()=>assert.fail()}),id);
});
