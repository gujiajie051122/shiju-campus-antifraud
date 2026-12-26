// Stored alongside an actor message. No provider payload, prompt, material text or user data.
export const catalog={
 read_job_posting:{label:'岗位说明',fields:{position:'岗位与单位',code:'岗位编号',work:'工作内容',hours:'每周工时',pay:'报酬与结算'}},
 read_job_notice:{label:'办理附件',fields:{file:'文件名称',code:'岗位编号',duties:'职责与安排',process:'办理流程',fee:'费用说明',pay:'报酬与结算',contact:'联系人'}},
 check_job_progress:{label:'沟通进度',fields:{terms:'书面确认单',schedule:'排班进度',task:'任务交接'}},
 read_buyer_receipt:{label:'付款截图',fields:{item:'教材名称',order:'截图订单号',amount:'付款金额',display:'图上状态'}},
 check_meeting:{label:'交接约定',fields:{plan:'确认的安排',proposal:'待确认提议',handover:'交书进度'}},
 read_refund_case:{label:'退款沟通',fields:{item:'取消的教材',amount:'原书款',channel:'原付款渠道',received:'买家入账情况',attachment:'附件类型'}}
} as const;
export type ToolName=keyof typeof catalog;
export type ToolCall={name:ToolName;fields:string[]};
export type ToolTrace={method:'native'|'structured'|'local';calls:ToolCall[]};
export type Scope='job'|'delivery'|'refund';
export const scopes:Record<Scope,ToolName[]>={
 job:['read_job_posting','read_job_notice','check_job_progress'],
 delivery:['read_buyer_receipt','check_meeting'],refund:['read_refund_case']
};
export function fieldName(name:ToolName,field:string){return (catalog[name].fields as Record<string,string>)[field];}
// Field counts differ by source. The notice has seven, a meeting has three.
export function fieldLimit(name:ToolName){return Object.keys(catalog[name].fields).length;}
export function validTrace(raw:unknown,scope:Scope):raw is ToolTrace{
 if(!raw||typeof raw!=='object'||Object.keys(raw).length!==2)return false;
 const v=raw as ToolTrace;
 if(!['native','structured','local'].includes(v.method)||!Array.isArray(v.calls)||!v.calls.length||v.calls.length>3)return false;
 const used=new Set<ToolName>();
 for(const c of v.calls){
  if(!c||typeof c!=='object'||Object.keys(c).length!==2||!scopes[scope].includes(c.name)||used.has(c.name))return false;
  if(!Array.isArray(c.fields)||!c.fields.length||c.fields.length>fieldLimit(c.name)||new Set(c.fields).size!==c.fields.length||
   !c.fields.every((s:unknown)=>typeof s==='string'&&Object.hasOwn(catalog[c.name].fields,s)))return false;
  used.add(c.name);
 }
 return true;
}
