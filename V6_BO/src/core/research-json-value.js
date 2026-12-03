'use strict';
// Bounded immutable JSON evidence snapshots, without executable/custom objects.
function snapshot(value){
 const copy=structuredClone(value),ancestors=new WeakSet();let nodes=0;
 function visit(v,depth){
  if(++nodes>4096||depth>16)throw Error('research value budget');
  if(v===null||typeof v==='string'||typeof v==='boolean')return;
  if(typeof v==='number'&&Number.isFinite(v))return;
  if(!v||typeof v!=='object'||!Array.isArray(v)&&![Object.prototype,null].includes(Object.getPrototypeOf(v))||ancestors.has(v))throw Error('non JSON research value');
  ancestors.add(v);for(const x of Object.values(v))visit(x,depth+1);ancestors.delete(v);Object.freeze(v);
 }
 visit(copy,0);if(Buffer.byteLength(JSON.stringify(copy))>65536)throw Error('research value budget');return copy;
}
module.exports={snapshot};
