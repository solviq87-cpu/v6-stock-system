'use strict';
// Evaluate actual WB122 adjusted-for-schema inputs with the prior, unmodified multi-horizon arithmetic. Keep provider names separate.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process'),os=require('node:os');
const root=path.resolve(process.argv[2]),raw=n=>fs.readFileSync(path.join(root,n)),H=b=>crypto.createHash('sha256').update(b).digest('hex');
const sources={},read=n=>{const b=raw(n);sources[n]=H(b);return b};
const doc=n=>JSON.parse(read('docs/validation/fayo-'+n+'.json'));
const pin='aa526144453b477752f72deb06c00f3418e3e3d7';assert.equal(process.env.AUDIT_SHA,pin);
const wb=doc('wb122-real-market-input-20261225'),w=doc('1149-review-price-windows'),arch=doc('wb122-original-archive-restoration-20261225').priceWindowCrossCheck;
const script='V6_BO/scripts/verify-review-price-windows.cjs';
for(const file of [script,'V6_BO/src/core/daily-pick-review.js','V6_BO/src/core/research-calendar-source.js','V6_BO/src/core/pick-review-horizons.js','V6_BO/src/core/research-workspace-store.js']){
 const b=read(file);assert.deepEqual(b,fs.readFileSync(file.slice('V6_BO/'.length)));
}
assert.equal(w.inputHash,arch.inputHash);assert.equal(w.provider,arch.provider);assert.equal(w.attributedReturns,0);
const writtenAt=Date.now(),stocks=arch.symbols.map(symbol=>{
 const stock=wb.stocks.find(s=>s.symbol===symbol),bars=stock.bars.filter(b=>b.date>='2026-01-12'&&b.date<='2026-05-29');
 assert.equal(bars.length,90);
 assert.equal(stock.provider,wb.stocks[0].provider);
 return {symbol,bars:bars.map(({open,high,low,close,volume,date,priceBasis,closed,knownAt,observedAt})=>{
  assert.equal(priceBasis,'unadjusted');assert.ok(closed&&Date.parse(knownAt)<=Date.parse(observedAt)&&Date.parse(observedAt)<writtenAt);
  return {date,open,high,low,close,volume,priceBasis,closed};
 })};
});
assert.deepEqual(stocks.map(s=>s.symbol),w.samples.map(s=>s.symbol));
const provider=wb.stocks[0].provider;assert.ok(provider&&provider!==w.provider);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'prior-returns-'));
try {
 const input=path.join(tmp,'study.json'),output=path.join(tmp,'result.json');
 fs.writeFileSync(input,JSON.stringify({history:{source:'imported',provider,stocks}}));
 cp.execFileSync(process.execPath,['--require',path.resolve(__dirname,'../head-522f/offline.cjs'),script.slice(6),input,output]);
 const replay=JSON.parse(fs.readFileSync(output));
 assert.equal(replay.provider,provider);assert.equal(replay.attributedReturns,0);assert.ok(replay.receivedAt>=writtenAt);
 const out={sha:pin,node:process.version,sources,scope:'Post-hoc daily arithmetic only. Reuse WB122 OHLCV and the unmodified prior review script, with its new local ingestion time in the temporary journal. No new provider calls, assumed affiliation of a frozen pick, corporate-action certification or live collection.',
  replayReceivedAt:replay.receivedAt,provider,distinctRawInputs:replay.inputHash!==w.inputHash,derivedInput:replay.inputHash,
  symbols:stocks.length,bars:stocks.reduce((s,x)=>s+x.bars.length,0),from:stocks[0].bars[0].date,to:stocks[0].bars.at(-1).date,checkGroups:0,matchingGroupDigests:0,matchingTerminalRows:0,rows:0,flat:0,terminalZero:0,horizons:{},mismatches:[],attributed:0};
 for(const s of replay.samples){
  const old=w.samples.find(z=>z.symbol===s.symbol);
  assert.ok(old&&old.bars===s.bars&&old.from===s.from&&old.to===s.to);
  for(const k of arch.horizons){
   const a=s.samplesByDays[k],b=old.samplesByDays[k],n=out.horizons[k]??={groups:0,rows:0,flat:0,digestMatch:0};
   assert.equal(a.rows,90-k);
   const digestMatch=a.digest===b.digest,terminal=JSON.stringify(a.last)===JSON.stringify(b.last);
   n.rows+=a.rows;n.flat+=a.flat;n.digestMatch+=Number(digestMatch);n.groups++;
   out.checkGroups++;out.rows+=a.rows;out.flat+=a.flat;
   out.matchingGroupDigests+=Number(digestMatch);out.matchingTerminalRows+=Number(terminal);out.terminalZero+=Number(a.last[4]===0);
   if(!digestMatch||!terminal||a.rows!==b.rows||a.flat!==b.flat)out.mismatches.push({symbol:s.symbol,k,digestMatch,terminal,rowsDifference:a.rows-b.rows,flatDifference:a.flat-b.flat});
  }
 }
 assert.equal(out.rows,arch.rowsTotal);assert.equal(out.checkGroups,arch.periodGroups);
 console.log(JSON.stringify(out,null,2));
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
