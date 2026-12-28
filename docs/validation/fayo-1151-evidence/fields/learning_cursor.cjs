'use strict';
// Original #168 EV09. Run from V6_BO with Node 22. The two engines use
// different cursor dates. Preserve the legacy shape offset quarantine.
// Only generated temporary records are read or changed.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'cursor-'));
const rows=[];
for(let date=Date.UTC(2026,6,1);rows.length<55;date+=86400000){
 const d=new Date(date); if([0,6].includes(d.getUTCDay()))continue;
 rows.push({date:d.toISOString().slice(0,10),open:10,close:10,low:9.8,high:10.2,pct:0,volume:500000,amount:5000000,turnover:1,complete:true});
}
Object.assign(rows.at(-1),{pct:10,high:11,close:11,amount:5300000});
const code='600000';

const second='600001',future=Date.UTC(2097,0,1);
function trial(name,patch,scope){
 const dir=fs.mkdtempSync(path.join(root,'trial-'));
 for(const file of [name+'.js','analysis.js'])fs.copyFileSync(path.resolve(file),path.join(dir,file));
 fs.symlinkSync(path.resolve('src'),path.join(dir,'src'),'dir');
 const reload=()=>{const entry=path.join(dir,name+'.js');delete require.cache[entry];return require(entry);};
 const shape=name==='ztpre';
 const packet=r=>shape?r:{rows:r,limitPct:10,name:'isolated'};
 const input={[code]:packet(rows)};
 if(scope==='two')input[second]=packet(rows);
 if(scope==='short')input[second]=packet(rows.slice(0,-4));
 const apply=()=>reload().ingestAll(input);
 const file=path.join(dir,name+'.json'),read=()=>JSON.parse(fs.readFileSync(file));
 apply();
 const model=read(),n=model.n;
 assert.ok(n>0);
 assert.equal((shape?model.throughDay:model.prog)[code],rows.at(shape?-1:-2).date);
 assert.equal(model.days[rows.at(-2).date],scope==='two'?2:1);
 patch(model,shape);
 const bytes=Buffer.from(JSON.stringify(model));fs.writeFileSync(file,bytes);
 let accepted=false,blocked=false,legacy=false;
 try{accepted=reload().load()?.n===n;}
 catch(error){assert.ok(error instanceof Error);}
 try{const result=apply();legacy=result?.pending?.[code]==='legacy-index';}
 catch(error){assert.ok(error instanceof Error);blocked=true;}
 const delta=read().n-n,unchanged=fs.readFileSync(file).equals(bytes);
 return {accepted,blocked,legacy,delta,unchanged};
}
const failures=[],controls=[],adverse=[];
function check(name,id,patch,scope='one'){
 const result=trial(name,patch,scope);
 adverse.push(id);
 if(result.accepted||!result.unchanged||result.delta!==0)failures.push({name,id,...result});
}
try{
 for(const name of ['ztpre','learnall']){
  for(const scope of ['one','two','short']){
   const valid=trial(name,()=>{},scope);
   assert.deepEqual(valid,{accepted:true,blocked:false,legacy:false,delta:0,unchanged:true});
   controls.push(scope);
  }
  if(name==='ztpre'){
   const legacy=trial(name,m=>{delete m.throughDay;},'one');
   assert.ok(legacy.legacy&&legacy.delta===0&&legacy.unchanged);
   controls.push('legacy-index');
  }
  const rollback=(m,shape)=>{(shape?m.throughDay:m.prog)[code]=rows[40].date;};
  check(name,'one-cursor',rollback);
  check(name,'one-of-two-cursors',rollback,'two');
  check(name,'duplicate-day',m=>{
   const a=rows[35].date,b=rows[36].date;m.days[a]+=m.days[b];delete m.days[b];
  });
  check(name,'future-model',m=>{m.firstKnownAt=future;});
  check(name,'future-receipt',m=>{m.sourceReceipt={knownAt:future};});
  check(name,'conflict',m=>{m.status='conflict';});
  check(name,'revoked',m=>{m.feed={revoked:true};});
 }
 console.log(JSON.stringify({controls:controls.length,negative:adverse.length,failures}));
 assert.equal(failures.length,0);
}finally{fs.rmSync(root,{recursive:true,force:true});}
