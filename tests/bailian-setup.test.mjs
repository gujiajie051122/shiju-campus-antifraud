import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEnv} from 'node:util';
import {normalizeKey,configuredFile} from '../scripts/setup-bailian.mjs';

test('Windows setup accepts one complete value with common wrappers and retains the disabled switch',()=>{
 const fake='sk-simulated.test-key+/==';
 for(const input of [fake,'"'+fake+'"','DASHSCOPE_API_KEY="'+fake+'"','Bearer '+fake,'\u200B'+fake+'\uFEFF']){
  assert.equal(normalizeKey(input),fake);
  const config=parseEnv(configuredFile('SHIJU_BAILIAN_DAILY_LIMIT=19\r\n',input,false));
  assert.equal(config.DASHSCOPE_API_KEY,fake);
  assert.equal(config.SHIJU_BAILIAN_ENABLED,'false');
  assert.equal(config.SHIJU_BAILIAN_DAILY_LIMIT,'19');
 }
});
test('Windows setup rejects masks, unrelated text, plans, repeated paste and extra settings without echoing values',()=>{
 const fake='sk-simulated-test-key';
 for(const input of ['sk-abc***def','sk-short','unrelated text','sk-sp-simulated-test-key',fake+fake,fake+'\nSHIJU_BAILIAN_ENABLED=true',fake+' notes']){
  assert.throws(()=>normalizeKey(input),err=>!err.message.includes(input));
 }
});
