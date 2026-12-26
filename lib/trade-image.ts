export const tradeImageMaxBase64=1_600_000;
export const tradeImageRequestLimit=tradeImageMaxBase64+40_100;
export const tradeImagePrefix='data:image/jpeg;base64,';
export const tradeImageTypes=['image/png','image/jpeg','image/webp'];

export function isTradeImage(value:unknown):value is string{
 if(typeof value!=='string'||!value.startsWith(tradeImagePrefix))return false;
 const base64=value.slice(tradeImagePrefix.length);
 return base64.length>=12&&base64.length<=tradeImageMaxBase64&&base64.length%4===0
  &&base64.startsWith('/9j/')&&/^[A-Za-z0-9+/]+={0,2}$/.test(base64);
}

export type PreparedTradeImage={src:string;width:number;height:number};

export async function prepareTradeImage(file:File):Promise<PreparedTradeImage>{
 if(!tradeImageTypes.includes(file.type))throw Error('请选择 PNG、JPG 或 WebP 图片。');
 if(file.size>12*1024*1024)throw Error('请选择 12 MB 以内的图片。');
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error('无法打开这张图片，请换一张试试。');});
 try{
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d',{alpha:false});
  if(!context)throw Error('无法处理图片，请换一张试试。');
  context.fillStyle='#fff';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const first=canvas.toDataURL('image/jpeg',.9);
  const encoded=isTradeImage(first)?first:canvas.toDataURL('image/jpeg',.7);
  if(!isTradeImage(encoded))throw Error('图片过大，请裁剪截图后再试。');
  return {src:encoded,width:canvas.width,height:canvas.height};
 }finally{bitmap.close();}
}
