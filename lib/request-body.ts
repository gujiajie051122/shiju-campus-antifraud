export async function readJSON(request:Request,max=16000):Promise<{value:unknown}|{response:Response}>{
 const origin=request.headers.get("origin");
 const originError=origin&&origin!==new URL(request.url).origin&&origin!=="https://shiju-campus-national-2026.netlify.app"
  ? Response.json({error:"请求来源不匹配"},{status:403})
  : null;
 const reader=request.body?.getReader();
 if(!reader)return {response:originError??Response.json({error:"请求内容为空"},{status:400})};

 const chunks:Uint8Array[]=[];
 let size=0;
 try{
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   // Finish reading rejected requests without buffering beyond the route limit.
   // Returning while the Worker proxy is still forwarding the body can break the next request.
   if(!originError&&size<=max)chunks.push(value);
  }
  if(originError)return {response:originError};
  if(size>max)return {response:Response.json({error:"内容过长"},{status:413})};
  const all=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){
   all.set(chunk,offset);
   offset+=chunk.byteLength;
  }
  return {value:JSON.parse(new TextDecoder().decode(all))};
 }catch{
  return {response:originError??Response.json({error:"请求格式错误"},{status:400})};
 }finally{
  reader.releaseLock();
 }
}
