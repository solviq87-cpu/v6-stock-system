'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const C=require('../src/core/total-taskbook-closure-runtime.cjs');
const V=require('../src/core/taskbook-real-verification-runtime.cjs');
const I=require('../src/core/fayo-integration-runtime.cjs');
const E=require('../src/core/wb129-research-evidence.cjs');
const root=path.resolve(__dirname,'../..');
const business=C.businessLoop(root);
let readFixture;
const readTaskbook=()=>readFixture??=C.buildClosure(root);

test('fixed horizon is visible on the existing business section, without rewriting the archived ledger',()=>{
  const uri=new URL(C.ROUTE+'?section=business','http://localhost');
  const reply=role=>I.replyFor(root,C.ROUTE,uri,role,{taskbook:{business}});
  const body=reply('edit').body.data;
  assert.equal(reply('view').status,403);
  assert.equal(body.candidate.totalFills,267);
  assert.equal(body.candidate.closedTradeDetails.filter(x=>x.holdDays<3).length,4);
  const corrected=body[body.preferredReview];
  assert.equal(corrected.canTrade,false);
  for(const leg of [corrected.candidate,corrected.baseline]){
    assert.ok(leg.auditOk&&leg.closedTrades>0);
    assert.ok(leg.closedTradeDetails.every(t=>t.holdDays>=3));
    assert.equal(leg.buyFills,leg.closedTrades+leg.openAtEnd.length);
    assert.ok(leg.openAtEnd.every(t=>t.realizedPnl===null));
    assert.equal(Math.round(leg.realizedPnl*100),leg.closedTradeDetails.reduce((n,t)=>n+Math.round(t.netPnl*100),0));
  }
  assert.equal(corrected.candidate.totalFills,261);
  assert.equal(corrected.candidate.closedTrades,128);
  assert.equal(corrected.candidate.openPositionsAtEnd,5);
  const summary=corrected.nextSessionReview;
  const windows=summary.horizonDetail.flatMap(r=>Object.values(r.windows));
  const raw=windows.filter(r=>Number.isFinite(r.rawChangePct));
  assert.ok(raw.length>500);
  assert.ok(raw.every(r=>r.status==='corporate-action-unknown'&&r.changePct===null&&r.arithmeticConsistent));
  assert.equal(summary.observed,0);
});

test('a late or incomplete bar never enters the factor prefix; dated declarations remain distinguishable',()=>{
  const input=E.loadEvidenceArchives(root).wb122, dates=input.tradeDates;
  const stock=input.stocks[0],sym=stock.symbol,i=input.splitDay;
  const bySym=new Map([[sym,new Map(stock.bars.map(b=>[b.date,{...b}]))]]);
  const values=()=>V.factorPanel(bySym,dates,[sym],i).rows[0].values;
  assert.ok(values());
  const bar=bySym.get(sym).get(dates[i-3]),orig=bar.observedAt;
  bar.observedAt=dates[i]+'T15:00:00+08:00';
  assert.equal(values(),null);
  bar.observedAt=orig;
  bar.closed=false;
  assert.equal(values(),null);
  const next=bySym.get(sym).get(dates[i+1]);
  const purchase={side:'BUY',code:sym,tradingDay:dates[i],price:bySym.get(sym).get(dates[i]).close,id:'control'};
  const read=()=>V.nextSessionReview(root,{candidate:{fillsDetail:[purchase],reviewCount:0}},
    dates,bySym,[sym],{requireActionEvidence:true}).detail[0];
  assert.equal(read().status,'corporate-action-unknown');
  next.corporateAction=false;
  next.corporateActionKnownAt=Date.parse(next.observedAt)+1;
  assert.equal(read().status,'corporate-action-unknown');
  next.corporateActionKnownAt=Date.parse(next.observedAt);
  assert.equal(read().status,'observed');
  next.corporateAction=true;
  assert.throws(read,/公司行为缺少/);
  next.corporateAction={type:'cash-and-shares',source:'controlled',netCashPerShare:0.2,
    shareMultiplier:1,referenceClose:10,publishedAt:next.date+'T08:00:00+08:00',
    cashDate:next.date,sharesAvailableDate:next.date};
  assert.equal(read().changePct,null);
});

test('Top K is selected from frozen features, not the rows that retained future labels',()=>{
  const archives=E.loadEvidenceArchives(root),defs=E.factorFormulaRegistry(archives);
  const frame=E.buildFrozenPanels(archives,defs),ids=defs.definitions.map(d=>d.id);
  const daily=E.dailyCrossSectionRankIC(frame,ids);
  const fit=E.fitTrainingOnly(daily,ids,1,frame.split,archives.files.wb122.sha256);
  const available=ids.filter(id=>daily.byFactor[id][1].evaluatedDays>0);
  const p=frame.panels[frame.split];
  const s=E.syntheticScores(p.rows,available,fit.orientation,fit.weights);
  const ranked=s.rows.map((r,i)=>[r,s.scores[i]]).sort((a,b)=>b[1]-a[1]);
  const run=()=>E.ablationNetGain(frame,fit,available,1,business.fixedHorizon).variants.withCandidateFactor;
  const seek=()=>run().days.find(r=>r.day===p.day);
  const initial=seek();
  assert.equal(run().evaluatedDays,108);
  assert.ok(run().days.every(d=>d.day>=p.day));
  assert.ok(Number.isFinite(initial.grossReturnPct));
  ranked.at(-1)[0].labels[1]=null;
  assert.deepEqual(seek(),initial);
  ranked[0][0].labels[1]=null;
  assert.equal(seek(),undefined);
  assert.ok(run().missingSelectedLabelDays.includes(p.day));
  for(const panel of frame.panels)for(const r of panel.rows)r.labels[1]=null;
  const empty=run();
  assert.equal(empty.evaluatedDays,0);
  assert.equal(empty.cumulativeNetReturnPct,null);
});

test('both default taskbook readers and the original-ID result advertise the same full-term paper ledger',()=>{
  const book=readTaskbook();
  const read=(s,role='edit',taskbook=book)=>{
    const u=new URL(s,'http://localhost');
    return I.replyFor(root,u.pathname,u,role,{taskbook});
  };
  const routes=[C.ROUTE,I.VERIFY_ROUTE,'/api/fayo/lineage-acceptance?id=SYS46'];
  const unwrap=r=>r.body.liveBusinessVerification??r.body;
  const current=business.fixedHorizon;
  for(const route of routes){
    assert.equal(read(route,'view').status,403);
    const response=read(route);
    assert.equal(response.status,200);
    const body=unwrap(response);
    assert.equal(body.preferredReview,'fixedHorizon');
    assert.match(body.legacyWarning,/提前平仓/);
    const summary=body[body.preferredReview];
    assert.equal(summary.canTrade,false);
    assert.equal(summary.performanceCertified,false);
    assert.equal(summary.candidate.closedTrades,128);
    assert.equal(summary.candidate.openPositionsAtEnd,5);
    assert.equal(summary.candidate.totalFills,261);
    assert.equal(summary.baseline.closedTrades,current.baseline.closedTrades);
    assert.equal(summary.nextSessionReview.observed,0);
    assert.equal(summary.nextSessionReview.simulatedFillsReviewed,133);
    assert.equal(summary.nextSessionReview.unavailable,133);
    assert.deepEqual(summary.nextSessionReview.unavailableByReason,
      {'corporate-action-unknown':132,'no-next-session':1});
    assert.deepEqual(summary.nextSessionReview.horizonStats,current.nextSessionReview.horizonStats);
    assert.ok(!JSON.stringify(summary).includes('fillsDetail'));
    assert.deepEqual(summary,unwrap(read(C.ROUTE+'?section=business')).fixedHorizon);
  }
  const unavailable={...book,business:{...book.business,fixedHorizon:null}};
  for(const route of [C.ROUTE,I.VERIFY_ROUTE]){
    const old=read(route,'edit',unavailable).body;
    assert.equal(old.preferredReview,null);
    assert.equal(old.fixedHorizon,null);
    assert.match(old.legacyWarning,/不可用/);
  }
});

test('overfitting intervals follow the candidate column and never substitute zero for missing evidence',()=>{
  const a=E.loadEvidenceArchives(root),frame=E.buildFrozenPanels(a,E.factorFormulaRegistry(a));
  const dates=frame.dates.slice(frame.split);
  const days=dates.slice(0,-1).map((day,i)=>({day,grossReturnPct:(i%5)-2}));
  const variant={days,costRatePerRebalance:0.0021};
  const ablation={variants:{withCandidateFactor:variant,withoutCandidateFactor:variant},marginal:{changedFactorCount:0}};
  const read=()=>E.overfittingStudyLocal(frame,ablation,business,{},[],1);
  const normal=read(),curve=business.fixedHorizon.candidate.equityCurve;
  const independent=Array.from({length:32},(_,i)=>curve[3*i+3].equity/curve[3*i].equity-1);
  const m=independent.reduce((s,n)=>s+n,0)/independent.length;
  const sd=Math.sqrt(independent.reduce((s,n)=>s+(n-m)**2,0)/(independent.length-1));
  assert.ok(Math.abs(normal.trialSharpes[0]-m/sd)<1e-10);
  assert.equal(normal.rows,32);
  assert.equal(normal.overfittingCertified,false);
  assert.equal(normal.independenceVerified,false);
  days.splice(1,1);
  const missing=read();
  assert.equal(missing.rows,31);
  assert.notEqual(missing.pbo.status,'evaluated');
  assert.notEqual(missing.dsr.status,'evaluated');
  assert.equal(missing.invalidIntervals[0].from,dates[0]);
  days.length=0;
  assert.equal(read().rows,0);
  assert.equal(read().trialSharpes.length,0);
});

test('an untradeable daily bar cannot fill a paper order or erase an open position',t=>{
  const fs=require('node:fs'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'paper-day-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data='docs/validation/fayo-wb122-real-market-input-20261225.json';
  const engine='V6_BO/src/core/daily-pick-review.js';
  for (const file of [data,engine]) fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
  fs.copyFileSync(path.resolve(root,engine),path.join(dir,engine));
  const trade=business.fixedHorizon.candidate.closedTradeDetails[0];
  const read=(day,override)=>{
    const input=JSON.parse(fs.readFileSync(path.resolve(root,data)));
    const row=input.stocks.find(s=>s.symbol===trade.code).bars.find(b=>b.date===day);
    Object.assign(row,override);
    fs.writeFileSync(path.join(dir,data),JSON.stringify(input));
    return C.businessLoop(dir).fixedHorizon.candidate;
  };
  for(const v of [{volume:0},{suspended:true},{volume:trade.shares-1}]){
    const out=read(trade.sellDay,v);
    assert.ok(out.auditOk);
    assert.ok(!out.fillsDetail.some(f=>f.tradeId===trade.sellTradeId));
    assert.ok(out.constraints.some(r=>r.side==='SELL'&&r.day===trade.sellDay&&r.code===trade.code));
    assert.ok(out.closedTradeDetails.some(r=>r.buyTradeId===trade.buyTradeId&&r.sellDay>trade.sellDay));
    if(v.suspended||v.volume===0){
      assert.equal(out.equityCurve.find(d=>d.day===trade.sellDay).equity,null);
      assert.equal(out.maxDrawdownPct,null);
    }
  }
  assert.ok(!read(trade.buyDay,{halt:true}).fillsDetail.some(f=>f.tradeId===trade.buyTradeId));
});

test('paper stress keeps unpriced positions unknown without erasing later valid marks',()=>{
  const fixed=business.fixedHorizon;
  const compare=curve=>E.costStressAndDrawdown({...fixed,candidate:{...fixed.candidate,equityCurve:curve}}).stressed;
  const normal=compare(fixed.candidate.equityCurve);
  const curve=structuredClone(fixed.candidate.equityCurve);
  curve[3].equity=null;
  for(const [i,v] of compare(curve).entries()){
    assert.equal(v.curve[3].equity,null);
    assert.equal(v.maxDrawdownPct,null);
    assert.equal(v.finalEquity,normal[i].finalEquity);
    assert.equal(v.netPnl,normal[i].netPnl);
  }
  curve.at(-1).equity=null;
  assert.ok(compare(curve).every(v=>v.finalEquity===null && v.maxDrawdownPct===null));
  assert.ok(compare([]).every(v=>v.finalEquity===null && v.maxDrawdownPct===null));
});

test('paper stress reprices both closed legs and keeps open buy fees out of realized P&L',()=>{
  const fixed=business.fixedHorizon;
  const book=fixed.candidate;
  const cents=x=>Math.round(x*100);
  assert.ok(book.openPositionsAtEnd>0);
  for(const v of E.costStressAndDrawdown(fixed).stressed){
    let expected=0;
    for(const t of book.closedTradeDetails){
      const buy=cents(t.buyPrice)*t.shares,sell=cents(t.sellPrice)*t.shares;
      const tax=Math.round(sell*v.multiple*book.sellTaxBps/10000);
      const fee=n=>Math.round(n*v.multiple*book.feeBps/10000);
      expected+=sell-buy-fee(buy)-fee(sell)-tax;
    }
    assert.equal(cents(v.netPnl),expected);
    assert.equal(cents(v.finalEquity),cents(book.finalEquity)-cents(v.feeDelta));
  }
  const onlyBuys={...book,closedTradeDetails:[],closedTrades:0,sellFills:0,realizedPnl:0,
    fillsDetail:book.fillsDetail.filter(f=>f.side==='BUY')};
  for(const fillsDetail of [onlyBuys.fillsDetail,[]]){
    const z=E.costStressAndDrawdown({...fixed,candidate:{...onlyBuys,fillsDetail}});
    assert.ok(z.stressed.every(v=>v.netPnl===null));
  }
  const missing={...book,closedTradeDetails:book.closedTradeDetails.slice(1)};
  assert.ok(E.costStressAndDrawdown({...fixed,candidate:missing}).stressed.every(v=>v.netPnl===null));
});

test('fixed horizon uses the ledger bar identity for every later window, including duplicate dates',t=>{
  const fs=require('node:fs'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'paper-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data='docs/validation/fayo-wb122-real-market-input-20261225.json',engine='V6_BO/src/core/daily-pick-review.js';
  for(const file of [data,engine])fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
  fs.copyFileSync(path.resolve(root,engine),path.join(dir,engine));
  const original=business.fixedHorizon,first=original.nextSessionReview.horizonDetail[0];
  assert.equal(first.code,'688981');
  assert.equal(first.windows[1].rawChangePct,10.344828);
  for(const mode of ['duplicate','foreign']){
    const input=JSON.parse(fs.readFileSync(path.resolve(root,data)));
    const target=first.windows[1].targetDay;
    const rows=input.stocks.find(s=>s.symbol===first.code).bars,bar=rows.find(r=>r.date===target);
    if(mode==='duplicate')rows.push({...bar});
    else Object.assign(bar,input.stocks.find(s=>s.symbol==='600519').bars.find(r=>r.date===target),{symbol:'600519'});
    fs.writeFileSync(path.join(dir,data),JSON.stringify(input));
    const book=C.businessLoop(dir),ledger=book.fixedHorizon;
    const row=ledger.nextSessionReview.horizonDetail.find(r=>r.fillId===first.fillId);
    assert.equal(ledger.candidate.equityCurve.find(r=>r.day===target).equity,null);
    for(const h of [1,3,5,10,20]){
      const w=row.windows[h];
      assert.equal(w.status,'unavailable-archive-window',mode+' day '+h);
      assert.equal(w.firstMissingOrInvalidDay,target);
      assert.equal(w.targetClose,null);
      assert.equal(w.rawChangePct??null,null);
    }
    assert.ok(C.paperReviewSummary(book).fixedHorizon.nextSessionReview.unavailableByReason['unavailable-archive-window']>0);
  }
});

test('paper summary refuses incomplete, duplicated or mismatched details on the existing read routes',()=>{
  const mutations=[
    f=>{delete f.mode;},
    f=>{f.candidate.realizedPnl++;},
    f=>{f.candidate.feeTotal++;},
    f=>{f.baseline.closedTradeDetails[0].netPnl++;},
    f=>{f.candidate.fillsDetail[0].amount++;},
    f=>{f.baseline.useSignal=true;},
    ({nextSessionReview:r})=>{
      const w=r.horizonDetail[0].windows[3];
      w.targetClose++;
      w.rawChangePct=w.recomputedChangePct=+((w.targetClose/w.buyPrice-1)*100).toFixed(6);
    },
    ({nextSessionReview:r})=>{
      const w=r.horizonDetail[0].windows[3];
      Object.assign(w,{status:'observed',changePct:w.rawChangePct,corporateActionEvidence:'declared-no-action',
        windowEvidenceVersion:'complete-original-window-v1'});
      r.horizonStats[1].observed++; r.horizonStats[1].unavailable--;
    },
    ({candidate:t})=>{t.holdDays=null;},
    ({baseline:t})=>{t.closedTradeDetails[0].holdDays++;},
    ({baseline:t})=>{t.openAtEnd[0].sessionsHeld++;},
    ({nextSessionReview:r})=>{r.detail[0].buyPrice=r.detail[1].buyPrice;},
    ({nextSessionReview:r})=>{r.detail[0].targetDay=r.horizonDetail[0].windows[3].targetDay;},
    ({nextSessionReview:r})=>{r.detail[0].rawChangePct=null;},
    ({nextSessionReview:r})=>{r.horizonDetail[0].windows[3]=r.horizonDetail[1].windows[3];},
    ({nextSessionReview:r})=>{r.horizonDetail[0].windows[3].rawChangePct=0;},
    ({nextSessionReview:r})=>{r.horizonDetail[0].windows[5].targetDay=r.horizonDetail[0].windows[10].targetDay;},
    ({nextSessionReview:r})=>{
      const row=r.horizonDetail[0];
      const legacy=business.nextSessionReview.horizonDetail.find(x=>x.fillId===row.fillId);
      assert.equal(legacy.windows[3].changePct,0.062069);
      row.windows[3]=legacy.windows[3];
      r.horizonStats[1].observed++; r.horizonStats[1].unavailable--;
    },
    ({candidate:t})=>t.fillsDetail.pop(),
    ({baseline:t})=>t.closedTradeDetails.pop(),
    ({baseline:t})=>t.openAtEnd.pop(),
    ({candidate:t})=>{t.sellFills--;t.totalFills--;},
    ({candidate:t})=>{t.fillsDetail[1]=t.fillsDetail[0];},
    ({candidate:t})=>{t.closedTradeDetails[0].buyTradeId=t.closedTradeDetails[1].buyTradeId;},
    ({nextSessionReview:r})=>{delete r.horizonDetail[0].windows[3];},
    ({nextSessionReview:r})=>{r.horizonDetail[0].code='600519';},
    ({nextSessionReview:r})=>{r.horizonStats[1].unavailable--;},
    ({nextSessionReview:r})=>{r.detail[0]=null;},
    ({nextSessionReview:r})=>{r.detail[0].status='observed';},
    ({nextSessionReview:r})=>{r.detail[1]=r.detail[0];r.horizonDetail[1]=r.horizonDetail[0];}
  ];
  const taskbook=readTaskbook();
  for(const mutate of mutations){
    const fixedHorizon=structuredClone(business.fixedHorizon);
    mutate(fixedHorizon);
    const altered={...business,fixedHorizon};
    for(const route of [C.ROUTE,I.VERIFY_ROUTE]){
      const reply=I.replyFor(root,route,new URL(route,'http://localhost'),'edit',{taskbook:{...taskbook,business:altered}});
      assert.equal(reply.status,200);
      assert.equal(reply.body.preferredReview,null,String(mutate));
      assert.equal(reply.body.fixedHorizon,null);
    }
  }
  assert.equal(C.paperReviewSummary(business).preferredReview,'fixedHorizon');
});

test('FN093 requires reported CNY for every return, without erasing other factors',()=>{
  const archives=E.loadEvidenceArchives(root),input=archives.wb122;
  // Controlled amounts on the archived OHLCV series. Never published as source turnover.
  input.tradeDates=input.tradeDates.slice(0,21);
  input.stocks=input.stocks.slice(0,2);
  for(const stock of input.stocks)stock.bars=stock.bars.slice(0,21);
  input.stocks[0].bars[0].amount=null;
  const bars=input.stocks[1].bars,id='amihud_illiq20_rmb';
  const read=()=>{
    const defs=E.factorFormulaRegistry(archives),frame=E.buildFrozenPanels(archives,defs);
    const gate=E.admissionGate(archives,defs,frame,[id],{stressed:[]},business);
    return {available:defs.realAmountUnitAvailable,row:frame.panels.at(-1).rows[1],
      rejection:gate.rejectedFactors.find(r=>r.id===id)?.reason};
  };
  assert.equal(read().available,false);
  assert.equal(read().rejection,'ACTUAL_CNY_AMOUNT_REQUIRED');
  const sample=(b,i)=>({amount:1000000+i,amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',
    amountKnownAt:b.observedAt,amountMethod:'reported'});
  Object.assign(bars[1],sample(bars[1],1));
  assert.equal(read().rejection,'NO_FINITE_FORMULA_OUTPUT');
  const positive=bars.slice(1).map((b,i)=>Object.assign(b,sample(b,i+1)));
  const expected=positive.reduce((sum,b,i)=>sum+Math.abs(b.close/bars[i].close-1)/b.amount,0)/20;
  const direct=()=>{
    const symbol=input.stocks[1].symbol;
    const bySym=new Map([[symbol,new Map(bars.map(b=>[b.date,b]))]]);
    return V.factorPanel(bySym,input.tradeDates,[symbol],20).rows[0].values[id];
  };
  const normal=read();
  assert.equal(direct(),normal.row.values[id]);
  assert.equal(normal.available,true);
  assert.equal(normal.rejection,undefined);
  assert.ok(Math.abs(normal.row.values[id]-expected)<1e-20);
  const bar=bars[5];
  for(const fields of [{amount:null},{amount:0},{amountUnit:'万元'},{amountMethod:'estimated'},
    {amountKnownAt:null},{amountKnownAt:bar.date+'T15:00:00.001+08:00'}]){
    bars[5]={...bar,...fields};
    const bad=read();
    assert.equal(bad.row.values[id],null);
    assert.equal(direct(),null);
    assert.equal(bad.row.values.qlib_sumd20,normal.row.values.qlib_sumd20);
    assert.equal(bad.rejection,'NO_FINITE_FORMULA_OUTPUT');
  }
  bars[5]={...bar,symbol:input.stocks[0].symbol};
  assert.equal(read().row.values,null);
  bars[5]=bar;
  bars.push({...bar});
  assert.equal(read().row.values,null);
});
