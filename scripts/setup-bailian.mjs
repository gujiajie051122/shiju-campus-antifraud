// Local setup only. No key in arguments, logs, browser requests or errors.
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

class SetupError extends Error {}
export function normalizeKey(value) {
 // Remove only known wrappers. Never extract a substring from arbitrary text.
 const key=value.replace(/^[\s\u200B-\u200D]+|[\s\u200B-\u200D]+$/gu,'')
  .replace(/^(?:DASHSCOPE_API_KEY[ \t]*=[ \t]*|Bearer[ \t]+)/i,'')
  .replace(/^(["'])([^\r\n]+)\1$/,'$2').trim();
 if(!key)throw new SetupError('没有收到密钥。');
 if(/[*•…]|\.\.\./.test(key))throw new SetupError('这是脱敏值，请复制完整密钥。');
 if(!key.startsWith('sk-'))throw new SetupError('未找到 sk- 前缀。请从百炼创建成功的弹窗复制完整密钥。');
 if(key.startsWith('sk-sp-'))throw new SetupError('这是套餐专用密钥，请使用百炼按量付费 API Key。');
 if(key.indexOf('sk-',3)>=0)throw new SetupError('检测到多个密钥前缀，请只粘贴一次。');
 if(!/^sk-[A-Za-z0-9._~+/-]+={0,2}$/.test(key)||key.length>512)
  throw new SetupError('密钥中含额外文字或不支持的字符，请重新复制。');
 if(key.length<15)throw new SetupError('内容过短，请检查是否复制完整。');
 return key;
}

export function configuredFile(source,input,enable=true) {
 const key=normalizeKey(input);
 const settings={
  DASHSCOPE_API_KEY:key,
  SHIJU_BAILIAN_ENABLED:String(enable===true),
  SHIJU_REVIEW_MODE:'true',
  SHIJU_BAILIAN_DAILY_LIMIT:parseEnv(source).SHIJU_BAILIAN_DAILY_LIMIT||'1000',
 };
 const nl=source.includes('\r\n')?'\r\n':'\n';
 let result=source;
 for(const [name,value] of Object.entries(settings)){
  const line=name+'='+value;
  const rx=new RegExp('^[ \\t]*(?:export[ \\t]+)?'+name+'[ \\t]*=[^\\r\\n]*','gm');
  result=rx.test(result)?result.replace(rx,()=>line):result+(result&&!result.endsWith('\n')?nl:'')+line+nl;
 }
 const parsed=parseEnv(result);
 if(!/^\d{1,6}$/.test(settings.SHIJU_BAILIAN_DAILY_LIMIT)||Number(settings.SHIJU_BAILIAN_DAILY_LIMIT)>100000)
  throw new SetupError('每日上限应为 0 到 100000 的整数。');
 if(Object.entries(settings).some(([k,v])=>parsed[k]!==v))throw new SetupError('本机配置格式异常，未保存。');
 return result;
}

const path=fileURLToPath(new URL('../.dev.vars.providers',import.meta.url));
const current=()=>existsSync(path)?readFileSync(path,'utf8'):'';
function save(source,next) {
 const tmp=path+'.'+process.pid+'.tmp';
 writeFileSync(tmp,next,{flag:'wx',mode:0o600});
 try{
  if(current()!==source)throw new SetupError('设置已变更，请重开窗口。');
  renameSync(tmp,path);
 }catch(error){unlinkSync(tmp);throw error;}
}
async function main(){
 const source=current();
 if(process.argv[2]==='--from-dialog'&&!process.stdin.isTTY){
  // The local Windows dialog sends only the submitted value via a private pipe.
  let input='';
  process.stdin.setEncoding('utf8');
  for await(const chunk of process.stdin){
   input+=chunk;
   if(input.length>1024)throw new SetupError('输入过长，请只粘贴一次密钥。');
  }
  const data=JSON.parse(input);
  if(typeof data.key!=='string'||typeof data.enable!=='boolean')throw new SetupError('输入无效。');
  save(source,configuredFile(source,data.key,data.enable));
  return;
 }
 if(!process.stdin.isTTY||!process.stdout.isTTY)throw new SetupError('请在本机交互终端运行。');
 const limit=parseEnv(source).SHIJU_BAILIAN_DAILY_LIMIT||'1000';
 process.stdout.write('确认启用后 Qwen3.8-Flash 和 Qwen3.7-Plus 按量计费，合计每日最多尝试 '+limit+' 次。\n');
 const mute=new Writable({write(_chunk,_encoding,done){done();}});
 const rl=createInterface({input:process.stdin,output:mute,terminal:true,historySize:0});
 try{
  process.stdout.write('请粘贴 API Key 并回车（输入不显示，留空退出） ');
  const key=(await rl.question('')).trim();
  process.stdout.write('\n');
  if(!key)return;
  const next=configuredFile(source,key);
  process.stdout.write('格式检查通过。确认保存到本机并启用付费模型？按 Y 回车确认，其他键取消。');
  if((await rl.question('')).toLowerCase()!=='y')return;
  save(source,next);
  process.stdout.write('\n设置完成。重启多模型预览后生效。\n');
 }finally{rl.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{
  console.error(error instanceof SetupError?error.message:'无法读写本机配置，请检查文件权限和占用情况。');
  process.exitCode=1;
 });
}
