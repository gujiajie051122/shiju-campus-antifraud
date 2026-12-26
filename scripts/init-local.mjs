import './sites-env.mjs';
import {readFileSync} from 'node:fs';
const {getPlatformProxy}=await import('wrangler');
const proxy=await getPlatformProxy({
 configPath:'wrangler.local.jsonc',envFiles:[],persist:true,remoteBindings:false,
});
try {
 const db=proxy.env.DB;
 const statements=readFileSync('drizzle/0000_lucky_hammerhead.sql','utf8')
  .split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean)
  .map(s=>db.prepare(s.replace(/^CREATE (TABLE|INDEX) /,'CREATE $1 IF NOT EXISTS ')));
 await db.batch(statements);
 // Local initialization is repeatable and upgrades pre-diagnostic ledgers in place.
 const hasCode=()=>db.prepare("SELECT name FROM pragma_table_info('ai_requests') WHERE name='validation_code'").first();
 if(!await hasCode()){
  try{await db.prepare(readFileSync('drizzle/0001_validation_code.sql','utf8').trim()).run();}
  catch(error){if(!await hasCode())throw error;}
 }
 await db.prepare('SELECT request_id,actor_hash,model,started_at,outcome,validation_code,total_tokens FROM ai_requests LIMIT 0').all();
 console.log('本机用量库已就绪，保留已有记录。');
} finally {
 await proxy.dispose();
}
