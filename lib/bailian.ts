// Server-side model identifiers shared by routing, cost controls and the comparison runner.
export const flash='qwen3.8-flash';
export const plus='qwen3.7-plus';
export const paidModels=[flash,plus] as const;
export type PaidModel=typeof paidModels[number];

export function preferPlus(input:{text:string;history:unknown[];quote?:unknown}){
 const t=input.text.trim();
 return input.history.length>=10||!!input.quote||t.length>=72||
  /并不是|不是.{1,32}而是|难道|明明|怎么又|到底|前后|矛盾|不一致|之前说|刚才说|记得|撤回|改口|如果.{1,45}(?:就|但|还|才)|即使|除非|只要.{1,20}就|一边.+一边/.test(t);
}
