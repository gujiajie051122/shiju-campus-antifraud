import {env} from 'cloudflare:workers';
// Only the named production binding can provide the model key. Never compile .env files.
const configuration=Object.freeze({
 get DASHSCOPE_API_KEY(){return env.DASHSCOPE_API_KEY;},
 SHIJU_QWEN_ONLY:'true',SHIJU_BAILIAN_ENABLED:'true',SHIJU_REVIEW_MODE:'true',
 SHIJU_BAILIAN_DAILY_LIMIT:'1000',AI_SITE_DAILY_LIMIT:'1000',AI_USER_DAILY_LIMIT:'60',
 AI_USER_PER_MINUTE:'12',AI_SITE_CONCURRENT:'8',AI_MIN_INTERVAL_MS:'850',
 AI_REQUIRE_SIGN_IN:'false'
});
export {configuration as 'process.env'};
