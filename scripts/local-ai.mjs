import {parseEnv} from 'node:util';
import {normalizeKey} from './setup-bailian.mjs';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {existsSync,readFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {resolve,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {projectRoot} from './sites-env.mjs';

const executable=resolve(process.env.SHIJU_LLAMA_SERVER || '../llama-b13171/llama-server.exe');
const weights=resolve(process.env.SHIJU_QWEN_MODEL || '../Qwen3-4B-Q4_K_M.gguf');
const demo=process.argv.includes('--demo');
const multi=!demo&&process.argv.includes('--multi');
const qwen=!demo&&!multi&&process.argv.includes('--qwen');
const providers=resolve(qwen&&process.env.SHIJU_PROVIDERS_FILE||'.dev.vars.providers');
const overrides=[];
if(qwen){
 if(!existsSync(providers))throw Error('请先在本机配置百炼。');
 const options=parseEnv(readFileSync(providers,'utf8'));
 if(options.SHIJU_BAILIAN_ENABLED!=='true'||options.SHIJU_RULES_ONLY==='true'||normalizeKey(options.DASHSCOPE_API_KEY??'')!==options.DASHSCOPE_API_KEY)
  throw Error('请先检查本机百炼按量开关和密钥。');
 overrides.push('--var','SHIJU_QWEN_ONLY:true');
 if(process.env.SHIJU_QWEN_TEST_LIMIT!==undefined){
  const limit=Number(process.env.SHIJU_QWEN_TEST_LIMIT);
  const existing=Number(options.SHIJU_BAILIAN_DAILY_LIMIT||1000);
  if(![limit,existing].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000))
   throw Error('请核对本机测试上限。');
  overrides.push('--var','SHIJU_BAILIAN_DAILY_LIMIT:'+Math.min(limit,existing));
 }
}
const port=Number(process.env.SHIJU_PREVIEW_PORT || (demo?18777:qwen?18778:18776));
const modelPort=Number(process.env.SHIJU_LOCAL_MODEL_PORT || 18769);
if(port===modelPort||[port,modelPort].some(p=>!Number.isInteger(p)||p<1024||p>65535))throw Error('请指定两个不同的本地端口。');
const local=!demo&&!qwen&&existsSync(executable)&&existsSync(weights);
for(const file of [...(multi||demo||qwen?[]:[executable,weights]),'dist/server/wrangler.json']){
 if(!existsSync(file))throw Error('找不到 '+file+'，请检查本地模型文件或先运行 npm run build。');
}
// Do not mistake a previous preview on the same port for this child.
await new Promise((resolve,reject)=>{
 const probe=createServer();
 probe.once('error',()=>reject(Error('本机端口 '+port+' 已占用或不可用。请关闭旧预览，或设置 SHIJU_PREVIEW_PORT 后重试。')));
 probe.listen(port,'127.0.0.1',()=>probe.close(resolve));
});
const runtime=join(projectRoot,'.sites-runtime');
mkdirSync(runtime,{recursive:true});
const dir=mkdtempSync(join(runtime,'local-ai-'));
const token=randomBytes(32).toString('hex');
const keyFile=join(dir,'token');
const varsFile=join(dir,'.dev.vars');
const controller=new AbortController();
const {signal}=controller;
const done=()=>controller.abort();
const children=[];
function run(program,args,optional=false){
 const child=spawn(program,args,{windowsHide:true,stdio:'ignore'});
 children.push(child);
 const stopped=()=>{
  if(signal.aborted)return;
  if(optional){console.warn('本机模型不可用，继续使用已配置的云端模型或预设回复。');return}
  console.error('服务进程退出',program);process.exitCode=1;done();
 };
 child.on('error',stopped);
 child.on('exit',stopped);
}
async function ready(url,headers,check){
 for(let n=0;n<75;n++){
  signal.throwIfAborted();
  try{
   const response=await fetch(url,{headers,signal:AbortSignal.timeout(1500),redirect:'error'});
   if(response.ok){const value=await response.json();if(check(value))return value;}
  }catch{/* The local process may still be loading. */}
  await delay(500,undefined,{signal});
 }
 throw Error('等待本地服务超时 '+url);
}
process.once('SIGINT',done);
process.once('SIGTERM',done);
try{
 writeFileSync(join(dir,'preview.pid'),String(process.pid));
 writeFileSync(keyFile,token+'\n',{mode:0o600});
 writeFileSync(varsFile,'SHIJU_RULES_ONLY='+demo+'\nSHIJU_MULTI_AI='+(multi||demo||qwen)+'\n'+(local?'SHIJU_LOCAL_MODEL_PORT='+modelPort+'\nSHIJU_LOCAL_MODEL_TOKEN='+token+'\n':''),{mode:0o600});
 if(local){
 const model='Qwen3-4B-Q4_K_M';
 run(executable,['-m',weights,'--host','127.0.0.1','--port',String(modelPort),'--api-key-file',keyFile,'--no-ui','-fa','off','--no-cache-prompt','--cache-ram','0','-c','8192','-np','1','-t','10','--reasoning','off','--temp','0','--alias',model],multi);
 if(!multi&&!demo){
  await ready('http://127.0.0.1:'+modelPort+'/v1/models',{Authorization:'Bearer '+token},r=>r.data?.some(m=>m.id===model));
  console.log('本地文字模型已就绪',model);
 }
 }
 run(process.execPath,['--no-warnings','--experimental-vm-modules','./node_modules/wrangler/wrangler-dist/cli.js','dev','--config','dist/server/wrangler.json','--local','--env-file',varsFile,...((multi||qwen)&&existsSync(providers)?['--env-file',providers]:[]),...overrides,'--persist-to','.wrangler/state','--ip','127.0.0.1','--port',String(port),'--inspector-port','0']);
 const origin='http://127.0.0.1:'+port;
 const usage=await ready(origin+'/api/usage',{},r=>Array.isArray(r.providers)&&(!demo||!r.configured)&&(!local||r.providers.some(p=>p.id==='local')));
 if(qwen){
  if(usage.providers.map(p=>p.id).join(',')!=='bailian-flash,bailian-plus')throw Error('未能启用百炼双模型独立预览。');
  console.log('本机预览仅使用百炼 Flash 和 Plus，实际请求按量计费。');
 }
 if(demo)console.log('本机演示模式，不加载模型密钥。可使用规则对话、资料检索和本轮判断。');
 else if(!usage.configured)console.warn('未配置可用模型，使用规则演练。');
 else if(usage.remaining===undefined)console.warn('无法读取模型用量，请检查是否已执行 npm run db:init:local。');
 console.log('首页',origin+'/');
 console.log('识局本地预览已就绪',origin+'/simulation');
 if(demo&&process.argv.includes('--check')){
  // Run against the child we own. Never attach to an existing preview or paid router.
  process.env.CHECK_URL=origin;
  process.env.CHECK_GENERATION='0';
  await import('../tests/http-check.mjs');
  await import('./check-demo.mjs');
  await import('./check-story-dialogue.mjs');
 }else if(!signal.aborted)await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
} catch(error){
 if(!signal.aborted){console.error(error.message);process.exitCode=1}
} finally {
 done();
 for(const child of children.reverse())if(child.exitCode===null)child.kill();
 rmSync(dir,{recursive:true,force:true});
}
