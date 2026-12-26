// With the local rules-only demo running, export the same routes and assets used by Pages.
import { mkdir, mkdtemp, copyFile, readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.SHIJU_PREVIEW_PORT || 18777);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('请检查 SHIJU_PREVIEW_PORT');
const preview = 'http://127.0.0.1:' + port;
const dist = join(root, 'dist/client');
const output = join(root, 'outputs');
const pages = ['/', '/learn', '/review', '/records', '/simulation', '/simulation/trade'];
async function get(path) {
  const response = await fetch(preview + path, {signal: AbortSignal.timeout(15000), redirect: 'error'});
  if (!response.ok) throw Error('读取本机演示失败 ' + path);
  return response;
}
const status = await (await get('/api/status')).json();
assert.equal(status.version,'0.3.2-mainline');
assert.equal(status.dialogue,'rules','请先在另一个终端运行 npm run demo');
const html = new Map();
for (const path of pages) {
  const page = await (await get(path)).text();
  assert(page.includes('识局') && page.includes('/_next/static/'), '页面不完整 ' + path);
  assert(!/https?:\/\/(?:localhost|127\.0\.0\.1)|[?&](?:token|api_key)=/i.test(page), '来源不可发布');
  html.set(path === '/' ? 'index.html' : path.slice(1)+'.html',page);
}
await mkdir(output,{recursive:true});
const target = await mkdtemp(join(output,'pages-'));
let files = 0;
async function copy(folder, into) {
  await mkdir(into, {recursive:true});
  for (const entry of await readdir(folder, {withFileTypes:true})) {
    if (entry.name.startsWith('.') || ['vinext-client-entry-manifest.json','_redirects','_headers','_worker.js','_routes.json'].includes(entry.name)) continue;
    const from = join(folder,entry.name), dest = join(into,entry.name);
    if (entry.isDirectory()) await copy(from,dest);
    else if (entry.isFile() && !/\.(?:map|pem|key|toml)$/i.test(entry.name)) {
      await copyFile(from,dest);
      files++;
    }
  }
}
await copy(dist,target);
for (const [filename,content] of html) {
  for (const ref of content.matchAll(/(?:href|src)="(\/_next\/static\/[^"?#]+)(?:\?[^"]*)?"/g)) {
    const name = ref[1];
    if (name.includes('..') || name.includes('\\')) throw Error('静态文件路径不合法');
    assert((await stat(join(target,name.slice(1)))).isFile(), name);
  }
  const file = join(target,filename);
  await mkdir(resolve(file,'..'),{recursive:true});
  await writeFile(file,content);
  files++;
}
for (const name of ['_headers','_worker.js','_routes.json']) {
  const template = await readFile(join(root,'deployment/pages',name));
  await writeFile(join(target,name),template);
  files++;
}
console.log('六页导出完成，共 '+files+' 个文件，输出位置 '+target);
console.log('未上传任何文件。发布到独立站点前，需配置自己的 HTTPS 后端 SHIJU_BACKEND_URL。');
