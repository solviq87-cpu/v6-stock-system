'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{gunzipSync}=require('node:zlib');
const {auditPaperAccount}=require('../src/core/paper-audit');
const {createPaperService}=require('../src/core/paper-service');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
function archive(t,name){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'g08-audit-money-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'account.json'),bytes=gunzipSync(fs.readFileSync(path.join(__dirname,'fixtures',name)));fs.writeFileSync(file,bytes);return {file,bytes};}
async function httpAudit(t,file){
 const token='isolated-audit-money-fixture-token',app=createPaperService({accountFile:file,token});
 const address=await app.listen();t.after(()=>new Promise(resolve=>app.server.close(resolve)));const url='http://127.0.0.1:'+address.port+'/api/paper/audit';
 assert.equal((await fetch(url)).status,401);assert.equal((await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token}})).status,405);
 const r=await fetch(url,{headers:{Authorization:'Bearer '+token}});return {status:r.status,body:await r.json()};
}
for(const [fixture,reason] of [['stage4-original-corporate-conflict.json.gz','CORPORATE_SETTLEMENT_AMOUNT_CONFLICT'],['stage4-original-opening-half-cent.json.gz','OPENING_CASH_PRECISION_CONFLICT']])test('paper-audit rejects the protected amount conclusion for '+reason+' through its original CLI and HTTP consumers',async t=>{
 const f=archive(t,fixture),report=auditPaperAccount(f.file,{checkBackup:false});assert.equal(report.reconciliation.status,'restricted');assert.equal(report.reconciliation.internallyConsistent,true,'original structural scope remains independently readable');
 assert.equal(report.ok,false,'a protected monetary contradiction must not produce a successful maintenance audit');assert.match(report.failures.join(' '),/金额|资金/);
 const cli=spawnSync(process.execPath,['scripts/paper-audit.js',f.file],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:10000});assert.equal(cli.status,1,cli.stderr);assert.equal(JSON.parse(cli.stdout).ok,false);
 const http=await httpAudit(t,f.file);assert.equal(http.status,503);assert.equal(http.body.ok,false);assert.equal(http.body.data.reconciliation.reasonCodes.includes(reason),true);assert.deepEqual(fs.readFileSync(f.file),f.bytes);
});
test('paper-audit retains a valid unversioned original account and ordinary fee-coverage restriction without claiming trading permission',async t=>{
 const f=archive(t,'stage4-original-corporate-valid.json.gz'),valid=auditPaperAccount(f.file,{checkBackup:false});assert.equal(valid.ok,true);assert.equal(valid.reconciliation.corporateAmountEvidence.status,'legacy-unversioned-amounts-only');
 const http=await httpAudit(t,f.file);assert.equal(http.status,200);assert.equal(http.body.ok,true);assert.equal(http.body.data.canTrade,false);assert.deepEqual(fs.readFileSync(f.file),f.bytes);
 const file=path.join(path.dirname(f.file),'ordinary.json'),now=Date.parse('2026-11-17T10:00:00+08:00'),app=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:()=>true}});
 app.initialize(100000);app.submit({orderId:'ordinary',symbol:'600000',side:'buy',quantity:100,limitPrice:11,tradeDate:'2026-11-17'});
 app.configure({expectedRevision:app.read().revision,feeSchedules:[{version:'future-fee-evidence',effectiveFrom:'2026-01-01',knownAt:'2027-01-01T00:00:00+08:00',feeBps:3,minFee:5,sellTaxBps:5}]});
 const before=fs.readFileSync(file),ordinary=auditPaperAccount(file,{checkBackup:false});assert.equal(ordinary.reconciliation.status,'restricted');assert.ok(ordinary.reconciliation.reasonCodes.includes('PENDING_BUY_BUDGET_UNKNOWN'));assert.equal(ordinary.ok,true,'ordinary missing fee evidence is not relabelled as a corrupt monetary archive');assert.equal(ordinary.canTrade,false);assert.deepEqual(fs.readFileSync(file),before);
});
