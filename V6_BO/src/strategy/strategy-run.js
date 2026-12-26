'use strict';
// A scan, or its enclosing experiment, owns one immutable default strategy
// configuration. No cross-request cache. Explicit custom packs stay separate.
const {AsyncLocalStorage}=require('node:async_hooks');
const {createHash}=require('node:crypto');
const runs=new AsyncLocalStorage();
const issued=new WeakSet();
function freeze(value){
 if(value&&typeof value==='object'){
  for(const child of Object.values(value))freeze(child);
  Object.freeze(value);
 }
 return value;
}
function snapshot(pack){
 const version=typeof pack.version==='string'&&pack.version.trim()&&pack.version.length<=160?pack.version:null;
 const configHash=createHash('sha256').update(JSON.stringify(pack)).digest('hex');
 // Keep business parameters only. Do not serialize arbitrary configuration
 // keys or change the original pack digest into a projection digest.
 const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)&&
  ['number','boolean','string'].includes(typeof obj[k])).map(k=>[k,obj[k]]));
 const strategies=Array.isArray(pack)?pack:pack.strategies;
 const parameters=Array.isArray(strategies)?strategies.map(s=>({
  ...pick(s,['id','name','family','strategyWeight','minScore']),
  rules:Array.isArray(s.rules)?s.rules.map(r=>pick(r,['id','field','op','value','weight','label'])):[]
 })):[];
 const receipt=freeze({version,configHash,parameters});
 issued.add(receipt);
 return receipt;
}
function defaultPack(load){
 const run=runs.getStore();
 if(!run)return load();
 if(!run.pack){
  const pack=freeze(load());
  run.receipt=snapshot(pack);
  run.pack=pack;
 }
 return run.pack;
}
function bind(operation){
 return function(...args){
  if(runs.getStore())return operation.apply(this,args);
  return runs.run({},()=>operation.apply(this,args));
 };
}
function scan(operation){
 return bind(function(...args){
  const report=operation.apply(this,args);
  const receipt=runs.getStore().receipt;
  if(receipt&&report.items.some(item=>item.strategy)){
   if(report.items.some(({strategy:s})=>s&&(s.version!==receipt.version||s.configHash!==receipt.configHash)))
    throw Error('本次筛选使用了不一致的策略参数，结果未封存');
   report.strategyBinding=receipt;
  }
  return report;
 });
}
// Only a locally emitted snapshot may enter the immutable screening journal.
function screeningBinding(report){
 const receipt=report?.strategyBinding;
 if(!issued.has(receipt))return {};
 const evaluated=report.items.filter(row=>row.strategy);
 if(!evaluated.length||evaluated.some(({strategy:s})=>s.version!==receipt.version||s.configHash!==receipt.configHash))
  throw Error('策略版本与筛选行不匹配');
 return {strategyBinding:receipt};
}
module.exports={defaultPack,bind,scan,screeningBinding};
