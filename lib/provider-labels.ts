export const providerLabels:Record<string,string>={
 'bailian-flash':'百炼 Qwen3.8-Flash',
 'bailian-plus':'百炼 Qwen3.7-Plus',
 zhipu:'智谱 GLM-4.7-Flash',
 cloudflare:'Cloudflare Qwen3.8-27B',
 local:'本机 Qwen3 4B',
 legacy:'云端模型',
};

export function providerLabel(id?:string){
 return id?providerLabels[id]??id:'';
}

export type ReplyMeta={
 engine:'model'|'rules';
 provider?:string;
 attempts?:string[];
 ms?:number;
};

export function formatKnowledgeLabel(engine:'model'|'retrieval'|'none',provider?:string,attempts?:string[]){
 if(engine==='retrieval')return '已收录知识要点 · 本地检索';
 if(engine==='none')return '资料边界';
 const name=providerLabel(provider);
 const switched=Array.isArray(attempts)&&attempts.length>1;
 if(!name)return '知识讲解 · AI 生成';
 return `知识讲解 · ${name}${switched?'（已自动切换）':''}`;
}

export function formatWorkshopMeta(meta?:ReplyMeta){
 if(!meta)return '';
 if(meta.engine==='rules')return '本地规则引擎';
 const name=providerLabel(meta.provider)||'云端模型';
 const switched=Array.isArray(meta.attempts)&&meta.attempts.length>1;
 const latency=typeof meta.ms==='number'&&meta.ms>0?` · ${(meta.ms/1000).toFixed(1)}s`:'';
 return `${name}${switched?'（已自动切换）':''}${latency}`;
}
