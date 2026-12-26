import assert from 'node:assert/strict';
import test from 'node:test';
import {statSync} from 'node:fs';
import sharp from 'sharp';
import {isTradeImage,prepareTradeImage,tradeImagePrefix} from '../lib/trade-image.ts';

const file = path => 'public/'+path+'.webp';
const bytes = path => statSync(file(path)).size;
async function checkSize(path, width, height) {
 const decoded = await sharp(file(path)).raw().toBuffer({resolveWithObject:true});
 assert.equal(decoded.info.width,width,path);
 assert.equal(decoded.info.height,height,path);
}

test('job | thumbnails and comparison photos preserve both angles at smaller resolutions',async()=>{
 for(const name of ['closing-a','closing-b','rehearsal']){
  const full='documents/'+name;
  await checkSize(full,1536,1024);
  for(const width of name==='rehearsal'?[720]:[360,720]){
   const small='previews/'+name+'-'+width;
   await checkSize(small,width,width*2/3);
   assert.ok(bytes(small)<bytes(full)/3,small);
  }
 }
});
test('workshops | avatar and receipt previews decode independently of the full receipt and lossless code',async()=>{
 for(const name of ['chat-recruiter','chat-student','trade-buyer-chen']){
  await checkSize('previews/'+name+'-96',96,96);
  assert.ok(bytes('previews/'+name+'-96')<bytes('design/'+name));
 }
 await checkSize('previews/trade-buyer-payment-156',156,232);
 await checkSize('documents/trade-buyer-payment',720,1072);
 assert.ok(bytes('previews/trade-buyer-payment-156')<bytes('documents/trade-buyer-payment')/4);
 const code=await sharp('public/documents/trade-refund-cash-code.png').metadata();
 assert.deepEqual([code.format,code.width,code.height],['png',264,264]);
});
test('trade | draft, sent and enlarged images retain resized JPEG dimensions and request format',async t=>{
 const jpeg=tradeImagePrefix+'/9j/AAAAAAAA';
 let closed=0;
 const canvas={getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=>jpeg};
 const savedBitmap=globalThis.createImageBitmap,savedDocument=globalThis.document;
 t.after(()=>{
  if(savedBitmap)globalThis.createImageBitmap=savedBitmap;else delete globalThis.createImageBitmap;
  if(savedDocument)globalThis.document=savedDocument;else delete globalThis.document;
 });
 globalThis.document={createElement:()=>canvas};
 for(const [width,height,w,h] of [[3000,1500,1600,800],[900,2700,533,1600],[123,87,123,87]]){
  globalThis.createImageBitmap=async()=>({width,height,close:()=>closed++});
  const result=await prepareTradeImage({type:'image/png',size:1234});
  assert.deepEqual(result,{src:jpeg,width:w,height:h});
  assert.ok(isTradeImage(result.src));
 }
 assert.equal(closed,3);
 await assert.rejects(prepareTradeImage({type:'text/plain',size:100}),/请选择/);
 await assert.rejects(prepareTradeImage({type:'image/png',size:13*1024*1024}),/12 MB/);
});
