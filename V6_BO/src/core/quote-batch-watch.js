'use strict';
// Published batches may be mutable during asynchronous ranking. Capture
// their *inputs* once, then recheck only at activation and on cache hits.
// This is not a source of eligibility or an alternative version number.
function watchQuoteBatch(batch){
 if(!Array.isArray(batch))return ()=>false;
 const frames=[],seen=new WeakSet();
 function capture(value){
  if(!value||typeof value!=='object'||seen.has(value))return;
  seen.add(value);
  const keys=Object.keys(value),values=new Array(keys.length);
  frames.push({value,keys,values,length:Array.isArray(value)?value.length:null});
  for(let i=0;i<keys.length;i++){
   const field=value[keys[i]];
   values[i]=field;
   if(field&&typeof field==='object')capture(field);
  }
 }
 capture(batch);
 return function inputsCurrent(){
  for(const {value,keys,values,length} of frames){
   if(length!==null&&value.length!==length||Object.keys(value).length!==keys.length)return false;
   for(let i=0;i<keys.length;i++){
    const k=keys[i];
    if(!Object.is(value[k],values[i])||values[i]===undefined&&!Object.hasOwn(value,k))return false;
   }
  }
  return true;
 };
}
module.exports={watchQuoteBatch};
