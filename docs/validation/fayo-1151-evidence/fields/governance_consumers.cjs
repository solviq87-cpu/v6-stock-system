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
function body(type){
 switch(type){
  case 'similar':return "const now=Date.now();"+section("    if (!modDayTake('similar'))","\n  } catch (e) {\n    taskSet('similar'");
  case 'pre':return "const top=list,isEarlyPush=false,ztPThr=30;"+section("    if (!modDayTake('pre'))","\n  } catch (e) { console.error('[pre]'");
  case 'buzhang':return 'const picks=list,now=Date.now();'+section("      if (!modDayTake('buzhang'))","\n    }\n  } catch {}");
 }
 throw Error('unsupported branch');
}
const marks={pre:'prePushed',similar:'simPushed',buzhang:'bzPushed'};
async function main(){
 const results=[];
 for(const type of Object.keys(marks))for(const failedWrite of [0,1,2])await using(false,async h=>{
  const {c,row,now}=h;
  Object.assign(c.S,{prePushed:new Map(),simPushed:new Map(),bzPushed:new Map(),bzLastPush:0});
  const tickets=[],save=c.saveLearn;
  let writes=0;
  Object.assign(c,{pushAll(_text,_force,options){tickets.push(options);return true;},pushLog(){},
   saveLearn:()=>++writes===failedWrite?false:save(),similarStats:()=>({n:0}),probDef:()=>'复核',typeHist:()=>''});
  const run=vm.runInContext('(function(list){\n'+body(type)+'\n})',c);
  const attempts=[];
  for(let n=0;n<3;n++){
   const list=[row.code,'000001'].map(code=>({...row,code,prob:85,sim:82,ref:'独立样板',refPct:1,
      reason:'日内复核',why:'复核原活动',sector:'观察名单',secZT:3,ztP:65,leaderName:'样本',leaderLb:2}));
   let error=false;
   try{await run(list);}
   catch(e){if(!/信号样本保存失败/.test(e.message))throw e;error=true;}
   const samples=fs.existsSync(h.stats)?h.learn():[];
   assert.deepEqual(samples,JSON.parse(JSON.stringify(c.S.learn.signals)));
   const prepared=tickets.flatMap(t=>t.undo??[]),codes=prepared.map(u=>u.code);
   attempts.push({error,samples:samples.length,prepared:prepared.length,
    unique:new Set(codes).size,used:c.modDayStat().used[type]??0,
    marks:c.S[marks[type]].size,reserved:c.PUSH_GOV.total,batches:tickets.length});
  }
  const [first,retry,last]=attempts;
  const restored=last.samples===2&&last.prepared===2&&last.unique===2&&
    last.marks===2&&last.reserved===2&&last.batches===last.used;
  const released=first.prepared===first.reserved&&first.marks===first.prepared&&first.batches===first.used;
  const stable=JSON.stringify(retry)===JSON.stringify(last);
  results.push({type,failedWrite,first,last,restored,released,stable});
 });
 console.log(JSON.stringify({controlled:true,dispatch:false,results}));
 assert.ok(results.every(x=>x.restored&&x.released&&x.stable),'an unprepared module retained its reservation');
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,120),e.stack?.split('\n').filter(s=>s.includes(__filename)));process.exitCode=1;});
