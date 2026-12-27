'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const C=require('../src/core/total-taskbook-closure-runtime.cjs');
const V=require('../src/core/taskbook-real-verification-runtime.cjs');
const I=require('../src/core/fayo-integration-runtime.cjs');
const E=require('../src/core/wb129-research-evidence.cjs');
const root=path.resolve(__dirname,'../..');
const business=C.businessLoop(root);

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
