// Older embedded browsers can run the app but may not have these collection
// helpers. Use non-enumerable fallbacks only for methods missing in this realm.
export const browserCompat=`(function(){
 const install=(object,name,value)=>{
  if(!(name in object))Object.defineProperty(object,name,{configurable:true,writable:true,value});
 };
 install(Object,'hasOwn',(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key));
 install(Array.prototype,'at',function(index){
  const i=Math.trunc(Number(index))||0;
  const offset=i<0?this.length+i:i;
  return offset>=0&&offset<this.length?this[offset]:undefined;
 });
 for(const name of ['findLast','findLastIndex']){
  install(Array.prototype,name,function(test,context){
   if(typeof test!=='function')throw new TypeError('Expected predicate');
   for(let i=this.length-1;i>=0;i--){
    const value=this[i];
    if(test.call(context,value,i,this))return name==='findLast'?value:i;
   }
   return name==='findLast'?undefined:-1;
  });
 }
})();`;
