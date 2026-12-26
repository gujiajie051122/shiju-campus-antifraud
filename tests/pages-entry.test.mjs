import test from 'node:test';
import assert from 'node:assert/strict';
import pages from '../deployment/pages/_worker.js';

const site='https://demo.example';
const backend='https://backend.example';
const env={SHIJU_BACKEND_URL:backend};
const post=(path='/api/dialogue',headers={})=>new Request(site+path,{method:'POST',headers:{Origin:site,'Content-Type':'application/json',...headers},body:'{}'});

test('Pages isolates its backend, blocks cross-site POSTs and leaves static routes accessible',async t=>{
  const external=t.mock.method(globalThis,'fetch',async()=>{throw Error('network disabled')});
  const home=await pages.fetch(new Request(site+'/'),{ASSETS:{fetch:()=>new Response('home')}});
  assert.equal(await home.text(),'home');
  for (const invalid of ['','http://backend.example',site,backend+'/path',backend+'?access=1','https://private@backend.example']) {
    assert.equal((await pages.fetch(post(),{SHIJU_BACKEND_URL:invalid})).status,503);
  }
  assert.equal((await pages.fetch(post(undefined,{Origin:'https://other.example'}),env)).status,403);
  assert.equal((await pages.fetch(post(undefined,{'Sec-Fetch-Site':'cross-site'}),env)).status,403);
  assert.equal((await pages.fetch(post('/api/not-listed'),env)).status,404);
  assert.equal((await pages.fetch(post('/api/usage'),env)).status,405);
  assert.equal((await pages.fetch(post(undefined,{'Content-Type':'text/plain'}),env)).status,415);
  assert.equal(external.mock.callCount(),0);
});
test('Pages preserves just the quota cookie, streaming type and allowed attachment selector',async t=>{
  const visitor='shiju_ai_visitor='+crypto.randomUUID();
  const type='application/x-ndjson';
  const simulated=t.mock.method(globalThis,'fetch',async()=>{
    const headers=new Headers({'Content-Type':type});
    headers.append('Set-Cookie',visitor+'; Max-Age=3600; HttpOnly');
    headers.append('Set-Cookie','unrelated=demo; Max-Age=1000');
    return new Response('{"type":"result","value":{"ok":true}}\n',{headers});
  });
  const request=post('/api/dialogue?attachment=image&extra=ignored',{Cookie:'unrelated=demo; '+visitor,Accept:type,Authorization:'test-only','oai-authenticated-user-id':'not-a-user'});
  const r=await pages.fetch(request,env);
  assert.equal(r.status,200);
  const [url,opts]=simulated.mock.calls[0].arguments;
  assert.equal(url,backend+'/api/dialogue?attachment=image');
  assert.equal(opts.headers.get('Origin'),backend);
  assert.equal(opts.headers.get('Accept'),type);
  assert.equal(opts.headers.get('Cookie'),visitor);
  assert.equal(opts.headers.get('Authorization'),null);
  assert.equal(opts.headers.get('oai-authenticated-user-id'),null);
  assert.equal(r.headers.get('Content-Type'),type);
  assert.match(r.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(r.headers.getSetCookie(),[visitor+'; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax']);
  assert.equal((await r.json()).value.ok,true);
});
