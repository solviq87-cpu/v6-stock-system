'use strict';
// Offline pure handler, no policy changes, default weight, price fetch or account I/O.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const n='public/nova/',hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const files=['muse-p1b-handler-complete.mjs','muse-integration-hub.mjs','takeover-04.mjs','risk-position-evidence.mjs'];
const {dispatchP1bSimple}=require(path.resolve(n+files[0])),{dispatchIntegrated}=require(path.resolve(n+files[1]));
const input=fs.readFileSync(path.resolve(__dirname,'../head-522f/news.json')),held=JSON.parse(input).cases.find(x=>x.test==='on');
assert.equal(held.value,1860);assert.equal(held.linked,2);assert.equal(held.weightApproved,false);
const stock={code:'603228',qty:held.quantity,price:held.value/held.quantity};
const sample={positions:[stock],netAssets:held.equity},matched={code:stock.code,level:'unknown'},other={...matched,code:'600884'};
const good={hedgeWeightPct:0,announcementRisks:[matched]};
const out={sha:process.env.AUDIT_SHA,node:process.version,sources:Object.fromEntries(files.map(f=>[n+f,hash(fs.readFileSync(n+f))])),
 scope:'Isolated title handler and dispatch hub only. Fixture stock, quantity, mark and denominator from the prior linked-news controls. Synthetic notice links, no real weight, approval, trade, configuration, external call or notification.',
 sourceInput:hash(input),cases:[]};
for(const [name,change]of Object.entries({
 'absent':{},'null-weight':{...good,hedgeWeightPct:null},'zero':good,'upper':{...good,hedgeWeightPct:100},
 'weight-over':{...good,hedgeWeightPct:101},'weight-under':{...good,hedgeWeightPct:-1},
 'unknown-label':{...good,hedgeWeightPct:'unknown'},'numeric-string':{...good,hedgeWeightPct:'20'},'boolean':{...good,hedgeWeightPct:false},
 'other':{...good,announcementRisks:[other]},'mixed':{...good,announcementRisks:[matched,other]},
 'sold':{...good,positions:[stock,{code:other.code,qty:0,price:12}],announcementRisks:[other]},
 'both-held':{...good,positions:[stock,{code:other.code,qty:100,price:12}],announcementRisks:[matched,other]},
 'missing-price':{...good,positions:[{...stock,price:null}]},'non-list':{...good,announcementRisks:'unknown'},
 'invalid-code':{...good,announcementRisks:[{...matched,code:'6032'}]},'empty':{...good,announcementRisks:[]}
})){
 const payload={...sample,...change},before=JSON.stringify(payload),r=dispatchP1bSimple('SYS41',payload),hub=dispatchIntegrated('SYS41',payload);
 assert.equal(before,JSON.stringify(payload));assert.equal(r.state,hub.state);assert.equal(hub.acceptance,'not-formally-accepted');
 assert.equal(hub.route,'p1b-handler169');
 out.cases.push({name,held:payload.positions.filter(p=>p.qty>0).map(p=>p.code),weight:payload.hedgeWeightPct??null,
  linkCodes:Array.isArray(payload.announcementRisks)?payload.announcementRisks.map(x=>x.code):null,
  state:r.state,dispatch:hub.state,acceptance:hub.acceptance,reportedWeight:r.evidence?.hedgeWeightPct,reportedCount:r.evidence?.announcementRisks,
  missing:r.missing,concentration:r.evidence?.concentration?.maxSingle?.pct??null});
}
console.log(JSON.stringify(out,null,2));
