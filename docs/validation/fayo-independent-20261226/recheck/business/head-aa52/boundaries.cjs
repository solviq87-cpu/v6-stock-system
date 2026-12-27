'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js')),H=b=>crypto.createHash('sha256').update(b).digest('hex');
const C=req('./src/core/total-taskbook-closure-runtime.cjs'),V=req('./src/core/taskbook-real-verification-runtime.cjs');
const {barOwnersMatch}=req('./src/strategy/kline-bar-validation');
const root=path.resolve(process.argv[2]),file='docs/validation/fayo-wb122-real-market-input-20261225.json',engine='V6_BO/src/core/daily-pick-review.js';
const raw=fs.readFileSync(path.join(root,file)),original=JSON.parse(raw),dates=original.tradeDates;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'separate-paper-'));
const pin='aa526144453b477752f72deb06c00f3418e3e3d7';assert.equal(process.env.AUDIT_SHA,pin);
const out={sha:pin,node:process.version,input:H(raw),module:H(fs.readFileSync('src/core/total-taskbook-closure-runtime.cjs')),
 scope:'Ordinary local paper research snapshots. The first case is the original archive. All other rows vary a copied row of the archive only, as non-production controls, not historical market evidence. No formal signatures, ledger or communication.',
 cases:[]};
for(const f of [file,engine])fs.mkdirSync(path.dirname(path.join(tmp,f)),{recursive:true});
fs.copyFileSync(path.join(root,engine),path.join(tmp,engine));
try{
 const originalArm=C.businessLoop(root).fixedHorizon;
 const trade=originalArm.candidate.closedTradeDetails[0],code=trade.code,buy=trade.buyDay,sale=trade.sellDay,next=dates[dates.indexOf(buy)+1];
 assert.equal(code,'688981');assert.equal(sale,'2026-07-23');assert.equal(trade.shares,600);
 out.leg={code,buy,next,sale,shares:trade.shares};
 const summarize=(tag,strict)=>{
  const cand=strict.candidate;
  const t=cand.closedTradeDetails.find(t=>t.buyTradeId===trade.buyTradeId),b=cand.fillsDetail.find(f=>f.tradeId===trade.buyTradeId);
  const obs=b?strict.nextSessionReview.horizonDetail.find(r=>r.fillId===b.id):null;
  const nextR=obs?.windows['1'],third=obs?.windows['3'];
  const row={tag,purchased:!!b,sold:t?.sellDay??null,charges:t?Math.round(100*(t.sellFee+t.buyFee))/100:null,
   closedNet:t?.netPnl??null,nextValued:cand.equityCurve.find(r=>r.day===next).equity!==null,
   originalSaleValued:cand.equityCurve.find(r=>r.day===sale).equity!==null,drawdownAvailable:Number.isFinite(cand.maxDrawdownPct),
   first:nextR?.status??null,firstRaw:nextR?.rawChangePct??null,third:third?.status??null,thirdRaw:third?.rawChangePct??null,
   deferred:cand.constraints.filter(r=>r.side==='SELL'&&r.code===code&&r.day>=sale&&r.day<=dates[dates.indexOf(sale)+3]).map(r=>[r.day,r.reason])};
  assert.ok(cand.auditOk&&cand.earlyExitCount===0);
  assert.equal(cand.fillsDetail.length,cand.buyFills+cand.sellFills);
  assert.equal(Math.round(cand.realizedPnl*100),cand.closedTradeDetails.reduce((n,t)=>n+Math.round(t.netPnl*100),0));
  assert.equal(Math.round(cand.feeTotal*100),cand.fillsDetail.reduce((n,t)=>n+Math.round(t.fee*100),0));
  assert.ok(!strict.canTrade&&!strict.performanceCertified&&!strict.productionWeightsChanged);
  out.cases.push(row);return row;
 };
 summarize('archived',originalArm);
 const controls=[
  ['suspended',sale,{suspended:true}],['low-volume',sale,{volume:599}],['zero-volume',sale,{volume:0}],['exact-volume',sale,{volume:600}],
  ['halted-entry',buy,{halt:true}],['late-window',next,{observedAt:'2026-12-25T07:00:00.000Z'}],
  ['foreign-window',next,{symbol:'600519'}],['duplicate-window',next,null]
 ];
 for(const [tag,d,fields]of controls){
  if(process.argv[3]==='projection'&&!['foreign-window','duplicate-window','late-window'].includes(tag))continue;
  const x=JSON.parse(raw),stock=x.stocks.find(a=>a.symbol===code),bar=stock.bars.find(b=>b.date===d);
  if(tag==='foreign-window'){
   const other=x.stocks.find(s=>s.symbol==='600519').bars.find(b=>b.date===d);Object.assign(bar,other,fields);
   assert.equal(barOwnersMatch(stock,[bar]),false);assert.equal(V.replayBarUsable(bar,d),true);
  }else if(tag==='duplicate-window')stock.bars.push({...bar});
  else Object.assign(bar,fields);
  fs.writeFileSync(path.join(tmp,file),JSON.stringify(x));
  const strict=C.businessLoop(tmp).fixedHorizon;
  const r=summarize(tag,strict);
  if(tag==='halted-entry')assert.equal(r.purchased,false);
  if(tag==='exact-volume')assert.equal(r.sold,sale);
  if(['suspended','low-volume','zero-volume'].includes(tag))assert.ok(r.sold>sale&&r.deferred.length>=1);
 }
 console.log(JSON.stringify(out,null,2));
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
