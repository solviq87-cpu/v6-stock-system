'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {inherit}=require('../scripts/inherit-daily-cache');
const {cacheDirectory}=require('../src/core/kline-directory');

function tmp(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'kline-directory-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
}
test('default path survives restart, explicit directory never falls back inside an app',t=>{
  const app=tmp(t),privateDir=tmp(t),local=cacheDirectory(app);
  assert.equal(local,path.join(app,'.kline_cache'));
  assert.equal(cacheDirectory(app),local);
  assert.equal(cacheDirectory(app,privateDir),fs.realpathSync(privateDir));
  for(const bad of ['','relative',app,local,path.dirname(app),path.join(privateDir,'missing')])
    assert.throws(()=>cacheDirectory(app,bad));
});
test('import checks original receipt and preserves conflicting, damaged and future files',t=>{
  const src=tmp(t),dest=tmp(t);
  const sample=code=>JSON.stringify({src:'tx',code,adjust:'qfq',receivedAt:Date.parse('2025-09-04T10:00:00Z'),
    rows:[{date:'2025-09-03',open:9,high:11,low:8,close:10,volume:0}]});
  const file=(base,code)=>path.join(base,code+'.json');
  for(const code of ['600000','600001','600002','600003','600004'])fs.writeFileSync(file(src,code),sample(code));
  fs.writeFileSync(file(dest,'600001'),'previous');
  fs.writeFileSync(file(src,'600002'),sample('600003'));
  fs.writeFileSync(file(src,'600003'),'{');
  fs.writeFileSync(file(src,'600004'),JSON.stringify({...JSON.parse(sample('600004')),receivedAt:Date.now()+86400000}));
  assert.equal(inherit(src,dest).missing,1);
  assert.deepEqual(fs.readdirSync(dest),['600001.json']);
  const result=inherit(src,dest,true);
  assert.deepEqual(result.rejected,['600002','600003','600004']);
  assert.deepEqual(result.conflicts,['600001']);
  assert.equal(result.copied,1);
  assert.equal(fs.readFileSync(file(dest,'600001'),'utf8'),'previous');
  assert.equal(fs.readFileSync(file(dest,'600000'),'utf8'),sample('600000'));
  assert.equal(inherit(src,dest,true).identical,1);
});
