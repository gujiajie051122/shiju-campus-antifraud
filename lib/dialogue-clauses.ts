// Quotes describe someone else's words; conditional commas keep the same premise.
export function dialogueClauses(input:string){
 const parts=input.normalize('NFKC').replace(/[“「『][^”」』]*[”」』]|"[^"]*"/g,'').split(/([，,。！？!?；;\n])/);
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
