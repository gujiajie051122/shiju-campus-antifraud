export type ReplyMeta={
 engine:'model'|'rules';
 provider?:string;
 attempts?:string[];
 ms?:number;
};

// Visitor copy only. The provider, attempt list and duration are not display labels.
export function formatKnowledgeLabel(engine:'model'|'retrieval'|'none'){
 if(engine==='retrieval')return '已收录知识要点';
 if(engine==='none')return '资料边界';
 return '知识讲解 · AI 整理';
}

export function formatWorkshopMeta(meta?:ReplyMeta){
 if(!meta)return '';
 return meta.engine==='model'?'AI 回复':'本地回复';
}

const notices={
 provider_daily:'今日 AI 服务额度已用完，北京时间零点恢复。',
 user_daily:'你今天的 AI 回复次数已用完，北京时间零点恢复。',
 site_daily:'本站今日 AI 回复次数已用完，北京时间零点恢复。',
 busy:'正在处理其他请求，请稍后再试。',
 rapid:'操作较快，请稍后再试。',
 signin:'请先登录，再使用 AI 服务。'
};
const reviewFallback='本次 AI 复盘暂未完成，仍可查看本轮操作摘要。';

// Never echo service diagnostics or a previously stored provider warning.
export function serviceNotice(data:unknown,fallback=reviewFallback){
 const code=data&&typeof data==='object'&&'budgetCode' in data?data.budgetCode:undefined;
 return typeof code==='string'&&Object.hasOwn(notices,code)?notices[code as keyof typeof notices]:fallback;
}
export function savedReviewNotice(message:string){
 return Object.values(notices).includes(message)?message:reviewFallback;
}
