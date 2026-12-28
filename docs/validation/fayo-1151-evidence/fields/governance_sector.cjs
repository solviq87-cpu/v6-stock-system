#!/usr/bin/env node
'use strict';
// #168 STATE01 SYS06. Original module quotas and cooldowns in isolated
// publication branches. No transport. pushAll is a capture-only stub.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const fields=path.resolve('../docs/validation/fayo-1151-evidence/fields');
const fixture=fs.readFileSync(path.join(fields,'governance_recovery.cjs'),'utf8');
const end=fixture.indexOf('async function main(){');assert.ok(end>0);
const using=Function('require',fixture.slice(fixture.indexOf('\n'),end)+'\nreturn using')(require);
const src=fs.readFileSync(path.resolve('server.js'),'utf8');
function section(first,last){
 const i=src.indexOf(first),j=src.indexOf(last,i);
 assert.ok(i>=0&&j>i,first);return src.slice(i,j);
}
async function main(){
 const results=[];
 for(const size of [1,2,5])for(let failAt=0;failAt<=Math.min(size,3);failAt++)await using(false,async h=>{
  const {c,source,now}=h,errors=[],tickets=[],save=c.saveLearn;let writes=0;
  const group='受控板块';
  const rows=Array.from({length:size},(_,i)=>({...source,code:String(600001+i),name:'隔离样本',pct:4,amount:4e8}));
  Object.assign(c,{fundsNumber:v=>v,_prevSectorFlow:new Map([[group,0]]),_sectorAlertMap:new Map(),
   prevSnapUsable:()=>true,prevSnapMark(){},isTradingTime:()=>true,themeOfSec:()=>group,calibratedProb:value=>value,
   em:{fetchSinaSectorStocks:async()=>structuredClone(rows),fetchBatchSnapshot:async()=>structuredClone(rows)},
   A:{nextDayLimitProb:()=>80},probTag:()=>'',signTxt:v=>v>0?'+':'',pushLog(){},
   saveLearn:()=>++writes===failAt?false:save(),console:{log(){},error:(...args)=>errors.push(args.join(' '))},
   pushAll(text,force,options){
    const saved=fs.existsSync(h.stats)?h.learn():[];
    assert.match(text,new RegExp('仅前'+Math.min(size,3)+'只尝试登记，学习状态以实际记录为准'));
    tickets.push({count:options.undo?.length??0,claim:text.includes('已进入自学习样本'),saved:saved.length});
    return true;
   }});
  c.S.sectors=[{name:group,mainInflow:4e7,pct:3}];
  c.S.extCache={sectors:[{name:group,node:'synthetic'}]};c.S.ztBySector={[group]:[{},{}]};
  vm.runInContext(section('function pickNotableSectors(','\n}\n')+'\n}\n'+section('async function sectorSurgeScan()', '\n}\n')+'\n}',c);
  const attempts=[];
  for(let i=0;i<3;i++){
   await c.sectorSurgeScan();await new Promise(setImmediate);
   assert.equal(c.sectorSurgeScan.pending?.size??0,0);
   const samples=fs.existsSync(h.stats)?h.learn():[];
   assert.deepEqual(samples,JSON.parse(JSON.stringify(c.S.learn.signals)));
   assert.ok(errors.every(e=>/信号样本保存失败/.test(e)),errors[0]);
   attempts.push({samples:samples.length,prepared:tickets.reduce((n,v)=>n+v.count,0),batches:tickets.length,
     reserved:c.PUSH_GOV.total,used:c.modDayStat().used.sector??0,marked:c._sectorAlertMap.get(group)===now});
  }
  const [first,retry,last]=attempts;
  assert.equal(last.samples,Math.min(size,3)-(failAt?1:0),'one failed write must not suppress later eligible observations');
  assert.equal(writes,Math.min(size,3));
  const released=first.prepared===first.reserved&&first.batches===first.used&&first.marked===!!first.batches;
  const stable=JSON.stringify(retry)===JSON.stringify(last);
  const falseClaim=tickets.some(t=>t.claim&&t.saved<t.count);
  const restored=!falseClaim&&last.prepared===size&&last.reserved===size&&last.batches===last.used&&last.batches===1;
  results.push({type:'sector'+size,failedWrite:failAt,first,last,tickets,falseClaim,restored,released,stable});
 });
 console.log(JSON.stringify({controlled:true,dispatch:false,results}));
 assert.ok(results.every(x=>x.restored&&x.released&&x.stable),'a prepared text claims learning before persistence, or unreleased sector markers');
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,140),e.stack?.split('\n').filter(s=>s.includes(__filename)));process.exitCode=1;});
