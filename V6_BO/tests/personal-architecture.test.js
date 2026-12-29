'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {analyze}=require('../scripts/personal-architecture.cjs');
test('personal boundary rejects cycles, reverse dependencies, duplicate code, direct transport and oversized files',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-layer-')),server=path.join(dir,'src/server');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(server,{recursive:true});
 const write=(f,code)=>fs.writeFileSync(path.join(server,'personal-'+f+'.js'),code);
 const run=()=>analyze(['src/server/personal-daily.js'],dir).errors;
 write('daily',"const data=require('./personal-daily-store');");
 write('daily-store','module.exports={};');
 assert.deepEqual(run(),[]);
 const body='(){return "'+'x'.repeat(300)+'";}';
 write('daily-store',"require('./personal-daily');require('https');function a"+body+' function b'+body+'\n'.repeat(451));
 const found=run().map(e=>e.split(' ')[0]);
 for(const e of ['cycle','layer','duplicate','transport','size'])assert.ok(found.includes(e),e);
});
test('notification and presentation cannot import evaluation, risk internals, or the retired simulator',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-boundary-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const sub of ['src/server','src/strategy','src/core','public'])fs.mkdirSync(path.join(root,sub),{recursive:true});
 const entry='src/server/personal-delivery.js';
 fs.writeFileSync(path.join(root,entry),[
  "require('../strategy/risk-filter');","require('../strategy/scan-with-rationale');",
  "require('../core/paper-fill-evidence');","setInterval(()=>{},100);"
 ].join('\n'));
 fs.writeFileSync(path.join(root,'public/app.js'),"import '../src/server/personal-delivery.js';");
 for(const file of ['core/paper-fill-evidence','strategy/risk-filter','strategy/scan-with-rationale'])
  fs.writeFileSync(path.join(root,'src',file+'.js'),'module.exports={};');
 const errors=analyze([entry,'public/app.js'],root).errors;
 for(const label of ['evaluation','risk','retired','side effect','boundary'])
  assert.ok(errors.some(x=>x.startsWith(label+' ')),label);
});
