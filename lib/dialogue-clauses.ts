// Quotes describe someone else's words; conditional commas keep the same premise.
export function isConditionalPremise(text:string){
 return /^(?:(?:只是|我只是)?问(?:一下)?)?(?:如果|假如|要是|假设)/.test(text)&&!/吗|呢|怎么|怎样|什么|为何|为什么|能不能|能否|是否|可否/.test(text);
}
export function dialogueClauses(input:string){
 const parts=input.normalize('NFKC').replace(/[“「『][^”」』]*[”」』]|"[^"]*"/g,'').replace(/(?:但是|但|不过|而且|另外|然后|随后|并且)/g,'，').split(/([，,。！？!?；;\n])/);
 const result:{text:string;hypothetical:boolean}[]=[];
 let hypothetical=false;
 for(let i=0;i<parts.length;i+=2){
  const text=parts[i].trim();
  if(/如果|假如|要是|假设|能不能不|可不可以不/.test(text))hypothetical=true;
  if(text)result.push({text,hypothetical});
  if(/[。！？!?；;\n]/.test(parts[i+1]??''))hypothetical=false;
 }
 return result;
}
