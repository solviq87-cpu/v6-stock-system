'use strict';
// Bounded immutable JSON evidence snapshots, without executable/custom objects.
const {isProxy}=require('node:util').types;
function snapshot(value){
 const ancestors=new WeakSet();let nodes=0;
 function visit(v,depth){
  if(++nodes>4096||depth>16)throw Error('research value budget');
  if(v===null||typeof v==='string'||typeof v==='boolean')return;
  if(typeof v==='number'&&Number.isFinite(v))return;
  if(!v||typeof v!=='object'||isProxy(v)||!Array.isArray(v)&&![Object.prototype,null].includes(Object.getPrototypeOf(v))||ancestors.has(v))throw Error('non JSON research value');
  if(Object.getOwnPropertySymbols(v).length)throw Error('non JSON research value');
  const fields=Object.getOwnPropertyDescriptors(v),array=Array.isArray(v);
  if(array&&(v.length>4096||Array.from({length:v.length},(_,i)=>!Object.hasOwn(fields,String(i))).some(Boolean)))throw Error('sparse research value');
  ancestors.add(v);
  for(const [key,field] of Object.entries(fields)){
   if(array&&key==='length')continue;
   if(!Object.hasOwn(field,'value')||!field.enumerable||array&&!/^(0|[1-9]\d*)$/.test(key))throw Error('non JSON research value');
   visit(field.value,depth+1);
  }
  ancestors.delete(v);
 }
 visit(value,0);if(Buffer.byteLength(JSON.stringify(value))>65536)throw Error('research value budget');
 const copy=structuredClone(value);
 function freeze(v){if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}}
 freeze(copy);return copy;
}
const crypto=require('node:crypto');
function canonical(value,depth=0){
 if(depth>32)throw Error('研究记录嵌套超限');
 if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number'&&Number.isFinite(value))return value;
 if(Array.isArray(value)){if(value.length>10000)throw Error('研究记录数组超限');return value.map(v=>canonical(v,depth+1));}
 if(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value))){
  const out={};for(const k of Object.keys(value).sort()){
   if(['__proto__','prototype','constructor'].includes(k))throw Error('研究字段无效');
   if(value[k]!==undefined)out[k]=canonical(value[k],depth+1);
  }return out;
 }throw Error('研究记录必须为有限JSON数据');
}
const digestCanonical=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest=value=>digestCanonical(canonical(value));
module.exports={snapshot,canonical,digest,digestCanonical};
