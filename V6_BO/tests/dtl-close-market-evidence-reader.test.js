'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {readCloseMarketResearchEvidence:read}=require('../src/core/factor-daily-research-cycle');
const calendar=['2026-12-01','2026-12-02','2026-12-03'];
const now=Date.parse('2026-12-04T00:00:00+08:00');
function input(){return {schemaVersion:1,mode:'v6-dtl-close-market-research-evidence',researchOnly:true,canTrade:false,calendar,
 snapshots:calendar.map((tradeDate,i)=>({tradeDate,source:'authorized-close-declaration',licenseScope:'research',snapshotScope:'close',receiptHash:'a'.repeat(64),universeBasis:'same-universe',indexId:'index-a',indexChangePct:i?2:-4,knownAt:Date.parse(tradeDate+'T16:00:00+08:00'),recordedAt:Date.parse(tradeDate+'T16:05:00+08:00'),advancers:i?90:10,decliners:i?10:90,flat:0,universeCount:100,limitUp:0,limitDown:0,turnoverAmount:100,turnoverUnit:'CNY',turnoverScope:'same-universe',volume:100+i,volumeUnit:'shares',volumeScope:'same-universe',fundNetFlow:10,fundUnit:'CNY',fundScope:'same-universe',regimeEvidence:{regime:i?'risk_on':'risk_off',knownAt:Date.parse(tradeDate+'T16:01:00+08:00'),source:'declared-original-classifier',definitionFingerprint:'b'.repeat(64)}}))};}
function fixture(t,data=input()){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-private-close-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'market.json'),raw=Buffer.from(JSON.stringify(data));fs.writeFileSync(file,raw,{mode:0o600});return {dir,file,raw};
}
test('original private close reader pins actual bytes, preserves scope and does not create any files',t=>{
 const f=fixture(t),r=read(f.file,{asOf:now});
 assert.equal(r.inputSha256,crypto.createHash('sha256').update(f.raw).digest('hex'));
 assert.equal(r.coverage.denominator,3);assert.equal(r.coverage.completeDays,3);
 assert.equal(r.extreme.labelledSessions,null);assert.equal(r.regimes.transitionCount,1);
 assert.equal(r.sourceAuthenticityVerified,false);assert.equal(r.qsRulingVerified,false);
 assert.deepEqual(fs.readdirSync(f.dir),['market.json']);
});
test('missing market sessions remain unknown and cannot be supplied by another security history',t=>{
 const d=input();d.snapshots.splice(1,1);const r=read(fixture(t,d).file,{asOf:now});
 assert.equal(r.coverage.denominator,3);assert.deepEqual(r.coverage.missingDays,[calendar[1]]);
 assert.equal(r.rebound.classification,'unknown');assert.equal(r.regimes.status,'unknown');
});
for(const field of ['retracted','conflict'])test('private close evidence rejects '+field+' in the existing coverage gate',t=>{
 const d=input();d.snapshots[0][field]=true;const r=read(fixture(t,d).file,{asOf:now});
 assert.equal(r.coverage.days[0].status,'unknown');assert.equal(r.regimes.status,'unknown');
});
test('private close receipt with a future explicit clock is not silently accepted',t=>{
 const d=input();d.snapshots[0].receivedAt=now+1;const r=read(fixture(t,d).file,{asOf:now});
 assert.equal(r.coverage.days[0].status,'unknown');assert.equal(r.coverage.observedDays,2);
});
test('mixed funds units and turnover scope cannot enter comparable recovery dimensions',t=>{
 const d=input();d.snapshots[0].fundUnit='CNY10000';d.snapshots[1].turnoverScope='different-universe';
 const r=read(fixture(t,d).file,{asOf:now});assert.equal(r.units.fundsComparable,false);assert.equal(r.units.turnoverComparable,false);
 assert.equal(r.capital.recoveryDate,null);
});
test('volume recovery uses declared share counts, never turnover amount',t=>{
 const d=input();d.qs={troughDate:calendar[0],recoveryThresholds:{volume:{value:101,direction:'at-or-above'}}};
 const r=read(fixture(t,d).file,{asOf:now});assert.equal(r.recovery.dimensions.volume.recoveredDate,calendar[1]);
 delete d.snapshots[0].volume;const z=read(fixture(t,d).file,{asOf:now});assert.equal(z.units.volumeComparable,false);assert.equal(z.recovery.dimensions.volume.status,'unknown');
});
test('private evidence file symlinks, public locations and loose permissions are rejected',t=>{
 const f=fixture(t),link=path.join(f.dir,'link.json');fs.symlinkSync(f.file,link);assert.throws(()=>read(link,{asOf:now}),/私有/);
 fs.chmodSync(f.file,0o644);assert.throws(()=>read(f.file,{asOf:now}),/私有/);
 assert.throws(()=>read(f.file,{asOf:Infinity}),/时钟/);
});
