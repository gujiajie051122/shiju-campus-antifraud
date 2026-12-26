// Minimize accidental disclosure at the server's provider boundary. The original
// dialogue in the browser is not rewritten. This does not inspect uploaded pixels.
const separator=/[\u200b-\u200d\u2060\ufeff]/g;
const mobile=/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/g;
const idNumber=/(?<!\d)\d{6}[ -]?(?:19|20)\d{6}[ -]?\d{3}[0-9Xx](?!\d)/g;
const accountNumber=/(?<!\d)(?:\d[ -]?){15,18}\d(?![ -]?\d)/g;
const email=/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[a-zA-Z]{2,24}\b/g;
const oneTimeCode=/((?:(?:短信|登录|支付|动态)?验证码|校验码|动态码|取款码|提取码|口令码|OTP)(?:是|为|就是|如下)?[\s：:=,，"'“”‘’]*)(?:\d[ -]?){3,7}\d(?!\d)/gi;
const password=/((?:登录密码|支付密码|交易密码|账号密码|账户密码|银行卡密码|密码|password|api[ _-]?key|access[_ -]?token)\s*(?:是|为|[:：=])\s*["'“‘]?)[a-zA-Z0-9!@#$%^&*._+~=/\-]{4,}/gi;

export function maskModelText(value:string){
 const clean=value.replace(separator,'').replace(/[０-９]/g,d=>String.fromCharCode(d.charCodeAt(0)-0xfee0));
 return clean
  .replace(/\bsk-[a-zA-Z0-9_-]{16,}/g,'[密钥已隐藏]')
  .replace(email,'[邮箱已隐藏]')
  .replace(idNumber,'[证件号已隐藏]')
  .replace(accountNumber,'[长号码已隐藏]')
  .replace(mobile,'[手机号已隐藏]')
  .replace(password,'$1[凭据已隐藏]')
  .replace(oneTimeCode,'$1[验证码已隐藏]');
}

// A numeric field cannot be replaced by a bare placeholder in serialized JSON.
// Keep the structure usable by the provider and leave simulation numbers intact.
function maskMessageContent(content:string){
 if(!/^\s*[\[{]/.test(content))return maskModelText(content);
 try{
  const parsed:unknown=JSON.parse(content);
  return JSON.stringify(parsed,(key,value:unknown)=>{
   if(typeof value!=='string'&&typeof value!=='number')return value;
   const raw=String(value);
   if(/^(?:验证码|短信验证码|动态码|OTP|password|密码|api[ _-]?key|access[_ -]?token)$/i.test(key)&&raw.trim())return '[凭据已隐藏]';
   const masked=maskModelText(raw);
   return masked===raw?value:masked;
  });
 }catch{return maskModelText(content);}
}

// Operate only on textual message content, including stringified tool inputs,
// rather than walking the entire envelope (model names, tool schemas and JPEGs).
export function maskModelMessages(body:Record<string,unknown>){
 if(!Array.isArray(body.messages))return body;
 const messages=body.messages.map((item:unknown)=>{
  if(!item||typeof item!=='object')return item;
  const msg=item as Record<string,unknown>;
  if(typeof msg.content==='string')return {...msg,content:maskMessageContent(msg.content)};
  if(!Array.isArray(msg.content))return msg;
  return {...msg,content:msg.content.map((part:unknown)=>{
   if(!part||typeof part!=='object'||!('text' in part)||typeof part.text!=='string')return part;
   return {...part,text:maskMessageContent(part.text)};
  })};
 });
 return {...body,messages};
}
