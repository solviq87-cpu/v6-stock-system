'use strict';
const fs=require('fs'),path=require('path'),hash=require('crypto'),assert=require('node:assert/strict');
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const root=path.resolve(process.argv[2]),codeRoot=path.resolve(process.argv[3]||root),core=codeRoot+'/V6_BO/src/core/';
const cleaned=!!process.argv[3],withStock=process.argv[4]==='with302132';
const evidence={};
function load(f,d=root){const b=fs.readFileSync(path.join(d,f));evidence[f]=hash.createHash('sha256').update(b).digest('hex');return b;}
const json=f=>JSON.parse(load(f));
const d='docs/validation/fayo-data-capability-20261211/real-intake-20261212/';
const dec2=json('docs/validation/fayo-product-closure-20261202/roster-comparison.json');
assert.deepEqual(dec2.excluded,[['689009','科创板存托凭证']]);
for(const f of ['scripts/exchange-roster.py','src/core/manual-decision-loop.js','src/core/official-security-observations.js','public/nova/muse-tencent-roster.mjs','src/core/confirmed-position-projection.js','src/core/public-market.js','src/core/public-stock-history.js'])load('V6_BO/'+f,codeRoot);
const {readOfficialObservations}=require(root+'/V6_BO/src/core/official-security-observations');
const {securityOf,projectConfirmedPositions}=require(core+'confirmed-position-projection');
const {isPublicAshareSymbol}=require(core+'public-stock-history');
const {tencentVolumeUnit}=require(core+'public-market');
const {asOf}=json(d+'consumer.json');
const held=readOfficialObservations({directory:path.join(root,d),asOf});
assert(held.visible);
const dr=held.shanghai.rows.filter(r=>r.shareClass==='DR').map(r=>r.symbol);
assert.deepEqual(dr,['689009']);
const cal=json('V6_BO/config/research-calendar-2026.json');
const at=day=>Date.parse(day+'T10:30:00+08:00');
function simulate(symbol,declared){
 const frozenAt=at('2026-12-16'),executedAt=at('2026-12-17');
 const fill={id:'in-memory-only',reference:'not-an-order',side:'buy',quantity:200,priceUnits:100000,amountCents:200000,
   feeCents:0,executedAt};
 const plan={id:'hypothetical',symbol,frozenAt,calendar:cal,security:declared,fills:[fill]};
 const project=asOf=>projectConfirmedPositions([plan],{asOf}).activePositions[0];
 const a=project(executedAt+1),b=project(at('2026-12-18'));
 assert.equal(b.quantity,200);assert(!a.canTrade&&!b.canTrade&&!a.accountWrites&&!b.accountWrites);
 return {type:b.security.type,exchange:b.security.exchange,settlement:b.security.settlement,stockHistoryEligible:isPublicAshareSymbol(symbol),
  hypotheticalLots:1,sameDayAvailable:a.availableToSell,nextDayAvailable:b.availableToSell,sellableDate:b.lots[0].sellableDate};
}
(async()=>{
 const {classifyRosterSegment}=await import(codeRoot+'/V6_BO/public/nova/muse-tencent-roster.mjs');
 const segment=classifyRosterSegment('sh689009');
 assert.equal(segment,'cdr-689');assert.equal(tencentVolumeUnit('689009'),'shares');
 assert(!isPublicAshareSymbol('689009'));
 const controls={};
 for(const s of ['689009','688001','600000','000001','302132','302133','510000'])controls[s]=simulate(s);
 controls.archivedStockDeclaration=simulate('689009',{type:'a-share',exchange:'SSE',settlement:'T+1'});
 controls.declaredDR=simulate('689009',{type:'depositary-receipt',exchange:'SSE'});
 for(const k of ['689009','archivedStockDeclaration']){
  const r=controls[k];assert.equal(r.nextDayAvailable,cleaned?null:200);
  assert.equal(r.type,cleaned?'depositary-receipt':'a-share');
  assert.equal(r.sellableDate,cleaned?null:'2026-12-18');
 }
 assert.equal(controls.declaredDR.nextDayAvailable,null);
 for(const c of ['688001','600000','000001'])assert.equal(controls[c].nextDayAvailable,200);
 for(const c of ['302133','510000'])assert.equal(controls[c].nextDayAvailable,null);
 assert.equal(controls['302132'].nextDayAvailable,withStock?200:null);
 const priorNames=held.shanghai.rows;
 const counts={};
 for(const x of priorNames){
   const bucket=counts[x.shareClass]??={total:0,markedA:0,assumedT1:0};
   const a=securityOf(x.symbol);
   bucket.total++;bucket.markedA+=Number(a.type==='a-share');bucket.assumedT1+=Number(a.settlement==='T+1');
 }
 assert.equal(counts.ordinaryA.markedA,2317);
 assert.equal(counts.B.assumedT1+counts.preferred.assumedT1,0);
 console.log(JSON.stringify({evidence,segment,dr,counts,volumeUnit:tencentVolumeUnit('689009'),controls,scope:'Actual archived symbol; classification based on the roster exclusion and the existing Shanghai name parser. All hypothetical lots and clocks are in-memory controls only. No account, journal, order, fee inference or broker contact. No independent claim on CDR settlement law.'},null,2));
})();
