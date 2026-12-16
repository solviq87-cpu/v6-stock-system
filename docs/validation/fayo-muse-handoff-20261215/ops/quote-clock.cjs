// Existing redacted observations only. Do not promote receipt time to quote time.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd()+'/V6_BO/src/core/';
const {buildQuoteSsotDiagnostic}=require(root+'quote-ssot-diagnostic');
const [header,...data]=fs.readFileSync(path.join(__dirname,'prod-prices.tsv'),'utf8').trim().split(/\r?\n/);
const columns=header.split('\t');
const rows=data.map(r=>Object.fromEntries(r.split('\t').map((v,i)=>[columns[i],v])));
const keys=['strategyPrice','statePrice','closeWatchPrice'];
const views=keys.map(view=>({view,rows:rows.map(r=>({code:r.code,price:Number(r[view]),quoteAt:null}))}));
const report=buildQuoteSsotDiagnostic(views);
assert.equal(report.summary.codes,5);assert.equal(report.summary.unknown,5);
assert.equal(report.alert.level,'none');
console.log(JSON.stringify({...report,restriction:'Only prices and receipt time available. No authoritative per-view quote instants. No inference of consistency or conflict.'},null,2));
