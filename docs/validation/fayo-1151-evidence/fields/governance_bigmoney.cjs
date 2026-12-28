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
function fn(name){
 const srcName='function '+name+'(';
 const body=section(srcName,'\n}\n')+'\n}';
 return name==='scanBigMoneyPush'?'async '+body:body;
}
async function main(){
 const results=[];
 for(const group of ['normal','hot','mixed'])for(const failedWrite of [0,1,2])await using(false,async h=>{
  const {c,row,now,day}=h,old=now-10800000;
  const codes=['600000','000001'];
  const rows=()=>codes.map((code,i)=>({
   ...row,code,prob:80,sector:'观察行业',startSignal:true,launchReady:group==='normal'||group==='mixed'&&i===1,
   mainPct:7,mainInflow:1e7,ctx:{flowKind:'趋势中加仓'},quoteSource:'eastmoney',
   fundsProof:{code,tradeDate:day,source:'eastmoney',mode:'vendor-order-size-estimate',unit:'CNY',
    analysisEligible:true,analysisValue:1e7,quoteAt:row.quoteAt,receivedAt:row.receivedAt},
   path:group==='mixed'?(i?'normal':'hot'):group}));
  c.S.bigMoneyPushed=new Map(codes.map(code=>[code,old]));
  const save=c.saveLearn,tickets=[];let writes=0;
  Object.assign(c,{saveLearn:()=>++writes===failedWrite?false:save(),
   pushAll(_text,_force,options){tickets.push(options);return true;},pushLog(){},sseSend(){},
   scanBigMoney:async()=>rows(),_bmPublished:{},bigMoneyBatchCurrent:()=>true,
   pushIntensityOf:()=>1,bmEmpBuckets:()=>({one:{rate:85}}),bmBucket:()=>'one',
   bmHotFactors:r=>r.path==='hot'?3:0,BM_HOT_FACTOR_MIN:2,BM_PUSH_END_MIN:870,
   BIGMONEY_GAP_HOT:300000,BIGMONEY_GAP_NORMAL:900000,BIGMONEY_CARD_PER_ROUND:2,
   bigMoneyLastPush:{normal:old,hot:old},FLOW_WIN:'测试',probDef:()=>'',probTag:()=>'',bmHist:()=>''});
  vm.runInContext([fn('govUndoOf'),fn('scanBigMoneyPush')].join('\n'),c);
  const attempts=[];
  for(let n=0;n<3;n++){
   let error=false;
   try{await c.scanBigMoneyPush();}
   catch(e){if(!/信号样本保存失败/.test(e.message))throw e;error=true;}
   const samples=fs.existsSync(h.stats)?h.learn():[];
   assert.deepEqual(samples,JSON.parse(JSON.stringify(c.S.learn.signals)));
   const prepared=tickets.flatMap(t=>t.undo??[]),used=new Set(prepared.map(u=>u.code));
   const marks=codes.filter(code=>c.S.bigMoneyPushed.get(code)===now);
   const intervals=['normal','hot'].filter(key=>c.bigMoneyLastPush[key]===now);
   attempts.push({error,samples:samples.length,prepared:prepared.length,unique:used.size,
    used:c.modDayStat().used.bigmoney??0,marks:marks.length,reserved:c.PUSH_GOV.total,batches:tickets.length,
    isolated:codes.every(code=>c.S.bigMoneyPushed.get(code)===(used.has(code)?now:old))&&
      intervals.every(key=>rows().some(r=>r.path===key&&used.has(r.code)))});
  }
  const [first,retry,last]=attempts;
  const restored=last.samples===2&&last.prepared===2&&last.unique===2&&last.isolated&&
    last.marks===2&&last.reserved===2&&last.batches===last.used;
  const released=first.isolated&&first.prepared===first.reserved&&first.marks===first.prepared&&first.batches===first.used;
  const stable=JSON.stringify(retry)===JSON.stringify(last);
  results.push({type:group,failedWrite,first,last,restored,released,stable});
 });
 console.log(JSON.stringify({controlled:true,dispatch:false,results}));
 assert.ok(results.every(x=>x.restored&&x.released&&x.stable),'an unprepared card retained its reservation');
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,120),e.stack?.split('\n').filter(s=>s.includes(__filename)));process.exitCode=1;});
