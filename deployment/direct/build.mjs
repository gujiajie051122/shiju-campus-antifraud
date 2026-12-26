import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const dir=resolve(process.argv[2]);
const routes=JSON.parse(await readFile(join(dir,'_routes.json'),'utf8'));
assert.deepEqual(routes.include,['/api/*']);
const result=await build({absWorkingDir:root,entryPoints:['deployment/direct/entry.mjs'],bundle:true,
 inject:['deployment/direct/production-env.mjs'],alias:{'@':root},external:['cloudflare:workers'],
 format:'esm',platform:'browser',target:'es2022',write:false,metafile:true,legalComments:'eof',minify:true,charset:'utf8'});
const body=result.outputFiles[0].text;
assert(!/process\.env|sk-[a-zA-Z0-9_]{20,}|appgprj_|\.chatgpt\.site|[a-z]:\\\\Codex/i.test(body));
assert(body.includes('DASHSCOPE_API_KEY') && body.includes('qwen3.8-flash') && body.includes('qwen3.7-plus'));
assert(gzipSync(body).length < 3*1024*1024);
await writeFile(join(dir,'_worker.js'),body);
console.log('Built direct API worker',Object.keys(result.metafile.inputs).length,Buffer.byteLength(body),gzipSync(body).length);
