'use strict';
// SYS44 offline demonstration. All generated data live in a new scratch directory,
// no original secrets, credentials, account data or historical encrypted parts used.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-separate-'));
const req=require('node:module').createRequire(path.resolve('server.js'));
const backup=req('./scripts/disaster-recovery'),secure=req('./scripts/secure-backup');
const paper=req('./src/core/paper-order-lifecycle').createPaperOrderLedger({initialCash:120000});
const SHA=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const s={sha:process.env.AUDIT_SHA,node:process.version,scope:'Three explicitly separated temporary backups using the existing original interfaces. One placeholder identity metadata file with no token or password, one simulated paper ledger, one independent history. No material from a user device, no historical BO/BS data, no actual account or production recovery.',
 software:Object.fromEntries(['scripts/disaster-recovery.js','scripts/secure-backup.js','src/core/paper-order-lifecycle.js'].map(n=>[n,SHA(n)])),domains:[]};
const tmp=(...items)=>path.join(base,...items);
try{
 const day='2026-12-21',next='2026-12-22';
 paper.submit({id:'sample',side:'BUY',code:'600009',quantity:200,limitPrice:25,tradingDay:day});
 paper.fill('sample',{quantity:200,price:25,tradingDay:day});paper.advanceTradingDay(next);
 paper.submit({id:'partial',side:'SELL',code:'600009',quantity:100,limitPrice:25,tradingDay:next});
 paper.fill('partial',{quantity:100,price:25,tradingDay:next});assert.ok(paper.audit().ok);
 const a=paper.snapshot(),{positions,events,orders,fills,...balances}=a;
 assert.equal(positions['600009'].shares,100);assert.equal(fills.length,2);
 const sources={identity:{'access.json':{synthetic:true,devices:{},identityCount:1}},holdings:{'positions.json':{positions,...balances}},history:{'sim-history.json':{orders,events,fills}}};
 const data={};
 for(const [domain,files]of Object.entries(sources)){
  const p=tmp(domain);fs.mkdirSync(p,{mode:0o700});
  const inputs=Object.entries(files).map(([name,value])=>{const file=path.join(p,name);fs.writeFileSync(file,JSON.stringify(value),{mode:0o600,flag:'wx'});return file});
  const packed=tmp(domain+'-packed'),cipher=tmp(domain+'-artifact'),checked=tmp(domain+'-checked'),readback=tmp(domain+'-verified');
  const code=crypto.randomBytes(26).toString('base64url');
  const frozen=backup.backup(inputs,packed);
  assert.deepEqual(frozen.files.map(t=>t.name),Object.keys(files));
  secure.encrypt(packed,cipher,code);assert.equal(fs.statSync(cipher).mode&0o777,0o600);
  const verified=secure.verifyEncrypted(cipher,code);assert.equal(verified.verified,true);
  assert.equal(verified.files,inputs.length);
  assert.equal(secure.decrypt(cipher,checked,code).restored,true);
  const preview=backup.restore(checked,readback);assert.ok(preview.verified&&!preview.restored&&!fs.existsSync(readback));
  const result=backup.restore(checked,readback,{apply:true});assert.ok(result.verified&&result.restored);
  assert.deepEqual(fs.readdirSync(readback).sort(),Object.keys(files).sort());
  for(const file of inputs){
   const location=path.join(readback,path.basename(file));assert.equal(SHA(location),SHA(file));
   data[domain]=JSON.parse(fs.readFileSync(location));assert.deepEqual(data[domain],files[path.basename(file)]);
  }
  assert.throws(()=>backup.restore(checked,readback,{apply:true}));
  s.domains.push({domain,files:inputs.length,encrypted:true,privateMode:true,verified:true,previewSideEffects:0,matchedBytes:true,otherCategoryFiles:0,overwriteRefused:true});
 }
 assert.deepEqual({...data.holdings,...data.history},a);
 assert.deepEqual(data.identity,{synthetic:true,devices:{},identityCount:1});
 s.restored={simulatedFills:a.fills.length,openShares:a.positions['600009'].shares,tradeEvents:a.events.length,combinedLedgerExact:true,retainedIdentityMetadataOnly:true};
 s.originalProduction=false;s.networkCalls=0;
}finally{
 fs.rmSync(base,{recursive:true,force:true});assert.ok(!fs.existsSync(base));s.scratchRemoved=true;
}
console.log(JSON.stringify(s,null,2));
