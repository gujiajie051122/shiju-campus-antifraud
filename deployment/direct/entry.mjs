import {GET as status} from '../../app/api/status/route.ts';
import {GET as usage} from '../../app/api/usage/route.ts';
import {POST as dialogue} from '../../app/api/dialogue/route.ts';
import {POST as reflection} from '../../app/api/reflection/route.ts';
import {POST as knowledge} from '../../app/api/knowledge/route.ts';
import {withSecurityHeaders} from '../../lib/security-headers.ts';

const routes = new Map([
 ['/api/status',['GET',status]],['/api/usage',['GET',usage]],
 ['/api/dialogue',['POST',dialogue]],['/api/reflection',['POST',reflection]],
 ['/api/knowledge',['POST',knowledge]],
]);
function fail(code,error){
 return withSecurityHeaders(Response.json({error},{status:code,headers:{'Cache-Control':'no-store'}}));
}
const directHandler = {
 async fetch(request,env){
  const url=new URL(request.url);
  const route=routes.get(url.pathname);
  if(!route)return url.pathname.startsWith('/api/')?fail(404,'接口不存在'):env.ASSETS.fetch(request);
  const [method,handle]=route;
  if(method!==request.method)return fail(405,'不支持的请求方法');
  const origin=request.headers.get('Origin');
  if((origin && origin!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site'||(method==='POST'&&!origin))
   return fail(403,'请求来源不匹配');
  if(method==='POST'){
   if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return fail(415,'需要 JSON 格式');
   if(Number(request.headers.get('Content-Length'))>1640100)return fail(413,'内容过长');
  }
  // Only server bindings can enable calls. No alternate host accepts production traffic.
  if(!env.DB||!env.DASHSCOPE_API_KEY||url.hostname!==env.SHIJU_HOST)
   return fail(503,'在线服务暂未启用');
  try {
   const response=await handle(request);
   return withSecurityHeaders(response);
  }catch{return fail(503,'服务暂时不可用，请稍后重试')}
 }
};

export {directHandler as default};
