'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module');
const root=path.join(__dirname,'..');
const rows=Array.from({length:54},(_,i)=>({
 date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),
 open:10,low:9.9,high:10.1,close:10,volume:10000,pct:0,amount:100000
}));
const code='600000';
function trial(t,name){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-model-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const source=path.join(root,name+'.js'),file=path.join(dir,name+'.json');
 const load=()=>vm.runInNewContext('(function(module,require,__dirname){'+fs.readFileSync(source,'utf8')+';return module.exports})',
  {console,Buffer})({},createRequire(source),dir);
 const api=load(),saved=()=>fs.readFileSync(file);
 const read=()=>api.load({persisted:true});
 return {api,saved,read,load,file};
}
for(const name of ['ztpre','learnall']){
 test(name+' distinguishes missing, persisted zero, replacement, withdrawal, corruption and byte-identical recovery',t=>{
  const {api,saved,read,load,file}=trial(t,name);
  assert.equal(read(),null);
  api.save(api.freshDb?.());
  const zero=saved(),initial=read();assert.equal(initial.n,0);assert.ok(api.isCurrent(initial));
  assert.ok(api.ingestAll({[code]:rows}).added>0);
  const data=saved(),db=read();assert.equal(api.isCurrent(initial),false);
  assert.ok(db.n>0);
  fs.renameSync(file,file+'.withdrawn');assert.ok(!api.isCurrent(db));
  assert.throws(read);assert.throws(()=>api.ingestAll({[code]:rows.concat({...rows.at(-1),date:'2026-03-01'})}));
  assert.ok(!fs.existsSync(file));
  fs.writeFileSync(file,zero);assert.throws(read,/回退/);
  for(const bad of [Buffer.from('{'),Buffer.from(JSON.stringify({...JSON.parse(data),n:-2})),
    Buffer.from(JSON.stringify({...JSON.parse(data),stat:{'S:0:1':[1,2,0]}}))]){
   fs.writeFileSync(file,bad);
   assert.throws(read);
   const reopened=load();
   assert.throws(()=>reopened.ingestAll({[code]:rows}));
   assert.deepEqual(saved(),bad);
  }
  fs.writeFileSync(file,data);
  assert.equal(read().n,db.n);assert.deepEqual(saved(),data);
 });
 test(name+' stops at a gap, keeps the old progress and counts the repaired label only once',t=>{
  const {api,saved,read}=trial(t,name);
  const start=api.ingestAll({[code]:rows.slice(0,50)});assert.ok(start.added>0);
  const before=saved();
  for(const invalid of [{pct:null},{complete:false},{code:'000001'},{tradeDate:'2026-01-05'},
      {quality:{withdrawn:true}},{feed:{status:'halted'}},{revisedAt:Date.parse('2097-01-01')}]){
   const changed=rows.slice();changed[50]={...changed[50],...invalid};
   const result=api.ingestAll({[code]:changed});
   assert.equal(result.added,0);assert.equal(result.ok,false);assert.deepEqual(saved(),before);
  }
  const ok=api.ingestAll({[code]:rows});assert.equal(ok.added,4);
  const after=saved();assert.equal(api.ingestAll({[code]:rows}).added,0);
  assert.deepEqual(saved(),after);
  assert.equal(read().n,JSON.parse(before).n+4);
 });
}
test('cooperative shape training has a private working copy and cannot overwrite an intervening replacement',async t=>{
 const {api,read,saved,file}=trial(t,'ztpre');
 api.ingestAll({[code]:rows.slice(0,50)});
 const first=saved(),before=read();
 api.load();
 const data=Object.fromEntries(Array.from({length:250},(_,i)=>[String(600000+i),rows]));
 const pending=api.ingestCooperatively(data);
 assert.equal(read().n,before.n);
 fs.writeFileSync(file+'.next',first);
 fs.renameSync(file+'.next',file);
 await assert.rejects(pending,/变化/);
 assert.deepEqual(saved(),first);assert.equal(read().n,before.n);
});
test('the original 104-check audit executes unchanged against the exact previous implementation',()=>{
 const revision='03d5be32ceb6c1e100f2806a5c338519a30428a1';
 const get=file=>require('./versioned-source.cjs').git(['show',revision+':V6_BO/'+file]).toString();
 const io={readFileSync:file=>get(path.relative(root,file).split(path.sep).join('/'))};
 let code;
 const lines=[];
 vm.runInNewContext(get('_test_logic_audit.js'),{__dirname:root,
  require:name=>{if(name==='fs')return io;assert.equal(name,'path');return path;},
  console:{log:s=>lines.push(s)},process:{exit:value=>{code=value;}}},{timeout:10000});
 assert.equal(code,0,lines.filter(line=>line.includes('❌')).join('\n'));
 assert.ok(lines.some(s=>s.includes('104 通过 / 0 失败')));
});
for(const name of ['ztpre','learnall']){
 test(name+' validates original dates, complete marginals, provenance, and the source of displayed rules',t=>{
  const {api,load,saved,read,file}=trial(t,name);
  const priced=Array.from({length:100},(_,i)=>{
   const close=i%4===3?11:10;
   return {...rows[0],date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),
    high:close,close,volume:500000,amount:5000000,turnover:1,complete:true,
    pct:(close/(i&&i%4===0?11:10)-1)*100};
  });
  const input=Object.fromEntries(Array.from({length:24},(_,i)=>[String(+code+i),priced]));
  assert.ok(api.ingestAll(input).added>1000);
  const original=saved(),db=read(),shape=name==='ztpre';
  const rules=m=>shape?m.rules:m.rules.up3.single;
  assert.ok(rules(db).length>0);
  const single=Object.keys(db.stat).find(k=>k.startsWith('S:')&&db.stat[k][0]>Math.max(...db.stat[k].slice(1))+1);
  const pair=Object.keys(db.stat).find(k=>k.startsWith('P:'));
  const invalid=[
   m=>{m.withdrawn=true;},m=>{m.quality={revoked:true};},m=>{m.feed={complete:false};},
   m=>{const day=Object.keys(m.days)[0];m.days['2097-01-01']=m.days[day];delete m.days[day];},
   m=>{(shape?m.throughDay:m.prog)[code]='2097-01-01';},
   m=>{m.stat[single][0]--;},m=>{delete m.stat[pair];},
   m=>{m.stat['S:999:1']=m.stat[single];delete m.stat[single];},
   m=>{rules(m)[0].n++;},m=>{rules(m)[0].rate=0;},m=>{rules(m)[0].lift+=0.01;},
   m=>{rules(m).push(rules(m)[0]);},
   m=>{if(shape)rules(m)[0].bin='forged';else m.rules.up3.base=2;},
   m=>{if(shape)rules(m)[0].hitRate=-1;else Object.values(m.buckets)[0].n++;},
  ];
  for(const change of invalid){
   const raw=JSON.parse(original);change(raw);const forged=Buffer.from(JSON.stringify(raw));
   assert.notDeepEqual(forged,original);
   fs.writeFileSync(file,forged);
   assert.throws(read,/统计异常/,String(change));
   assert.throws(()=>load().ingestAll(input),/统计异常/,String(change));
   assert.deepEqual(saved(),forged);
  }
  fs.writeFileSync(file,original);assert.equal(read().n,db.n);assert.deepEqual(saved(),original);
 });
}

for(const name of ['ztpre','learnall']){
 test(name+' checks daily capacity and cursor damage after restart, including models without a checksum',t=>{
  const {api,saved,load,file}=trial(t,name);
  const input={[code]:rows,'600001':rows};
  api.ingestAll(input);
  const original=saved(),shape=name==='ztpre';
  for(const legacy of [true,false]){
   const clean=JSON.parse(original);
   if(legacy)delete clean.cursorReceipt;
   fs.writeFileSync(file,JSON.stringify(clean));
   assert.equal(load().ingestAll(input).added,0);
   for(const patch of [
    x=>{(shape?x.throughDay:x.prog)[code]=rows[40].date;},
    x=>{const [a,b]=Object.keys(x.days);x.days[a]+=x.days[b];delete x.days[b];},
    x=>{x.sourceReceipt={knownAt:x.updatedAt+1};},
    x=>{x.firstKnownAt=x.updatedAt+1;},x=>{x.status='conflict';},
   ]){
    const model=structuredClone(clean);patch(model);
    const bytes=Buffer.from(JSON.stringify(model));fs.writeFileSync(file,bytes);
    assert.throws(()=>load().ingestAll(input),/统计异常/);
    assert.deepEqual(saved(),bytes);
   }
  }
  fs.writeFileSync(file,original);
  assert.equal(load().ingestAll(input).added,0);assert.deepEqual(saved(),original);
 });
}
