import test from 'node:test';
import assert from 'node:assert/strict';
import {arAggregate,arOutcomeBadges} from '../public/nova/auction-review-summary.mjs';

test('Nova separates a flat close and unknown high from actual declines and misses',()=>{
 const flat=arOutcomeBadges({pending:false,closePct:0});
 assert.match(flat,/收·平/);
 assert.match(flat,/高·\?/);
 assert.match(arOutcomeBadges({pending:false,nd_p3:false,closePct:-0.02}),/高·&lt;3%/);
});
test('Nova excludes sub-tier and incomplete next-session observations from the primary denominator',()=>{
 const item=hit=>({reviewScope:'opening',date:'20261015',outcome:{pending:false,nd_limit:false,nd_p3:hit,closePct:0,highPct:hit?0.04:0.01}});
 const aggregate=arAggregate([item(true),item(false),item(true),item(false),{...item(false),tier:'sub'}]);
 assert.match(aggregate,/次强档另列 1 条/);
 assert.match(aggregate,/50\.0%/);
 assert.match(aggregate,/\(2\/4\)/);
 const missing=item(false);missing.outcome.closePct=null;
 assert.match(arAggregate([missing]),/暂无已出次日结果的样本/);
});
test('pre-match and unidentified phases cannot inflate opening hit rates',()=>{
 const item={date:'20261221',outcome:{pending:false,nd_limit:true,nd_p3:true,closePct:0.1,highPct:0.1,sameDayLimit:true}};
 const result=arAggregate([item,{...item,reviewScope:'indicative'},{...item,reviewScope:'unknown'}]);
 assert.match(result,/撮合前指示价 1 条，时点待核 2 条/);
 assert.match(result,/暂无已出次日结果的样本/);
 assert.doesNotMatch(result,/100\.0%/);
});
test('archive classification requires the original matching phase, clock, source and unrevoked evidence',async()=>{
 const {auctionReviewScope}=await import('../src/core/auction-review-read.js');
 const cutoff=Date.parse('2026-12-21T09:25:00+08:00'),now=cutoff+60000;
 const signal={status:'observed-unverified',kind:'provider-opening-field-before-continuous',phase:3,
  quoteAt:cutoff,receivedAt:cutoff+1000,observedAt:cutoff+2000,recordedAt:now,price:10,source:'tencent'};
 const check=(patch={},row={})=>auctionReviewScope({date:'20261221',code:'600000',auctionSignalEvidence:{...signal,...patch},...row},now);
 assert.equal(check(),'opening');
 assert.equal(check({kind:'indicative-reference',phase:2,quoteAt:cutoff-30000,receivedAt:cutoff-2000,
  observedAt:cutoff-1000,source:'eastmoney-auction'}),'indicative');
 for(const invalid of [{phase:2},{source:'sina'},{code:'000001'},{quoteAt:cutoff-1},{receivedAt:now},{recordedAt:now+1},{replay:true},{withdrawn:true}]){
  assert.equal(check(invalid),'unknown');
 }
 assert.equal(check({},{date:'20261220'}),'unknown');
});

import projection from '../src/core/auction-review-read.js';
test('minute replay rejects conflicting buckets without changing the signal',()=>{
 const at=Date.parse('2026-12-21T09:23:13+08:00');
 const e={status:'observed-unverified',phase:2,kind:'indicative-reference',observedAt:at,
  recordedAt:at+5000,quoteAt:at-73000,receivedAt:at-60000,source:'eastmoney-auction',price:12.96};
 const b={t:'09:15',price:11.78,high:11.78,low:11.78};
 const read=(bars,extra={})=>projection.auctionReviewProjection({code:'603069',date:'20261221',
  auctionSignalEvidence:e,ticks:{bars,...extra}},at+5000);
 const valid=read([b,{...b,t:'09:23'}]);
 assert.equal(valid.minuteArchive.gaps,7);
 assert.equal(valid.reviewScope,'indicative');
 for(const patch of [{},{t:'09:24'},{t:'09:14'},...[
  {low:12},{price:NaN},{code:'000001'},{date:'20261218'},{mock:true}
 ].map(item=>({t:'09:16',...item}))]){
  const r=read([b,{...b,...patch}]);
  assert.deepEqual(r,{reviewScope:'indicative',minuteArchive:{status:'invalid'}},JSON.stringify(patch));
 }
 assert.equal(read([b],{tradeDate:'2026-12-18'}).minuteArchive.status,'invalid');
});

test('16.a original opening observations reject early, duplicated and conflicting follow-ups',()=>{
 const t=Date.parse('2026-12-21T09:26:00+08:00'),at=t+300000;
 const row={code:'600000',date:'20261221',auctionSignalEvidence:{
  status:'observed-unverified',phase:3,kind:'provider-opening-field-before-continuous',
  quoteAt:t,receivedAt:t+1000,observedAt:t+2000,recordedAt:t+3000,source:'tencent',price:10}};
 const q={code:row.code,tradeDate:'2026-12-21',quoteSource:'tencent',priceBasis:'unadjusted',
  quoteAt:at-5000,receivedAt:at-3000,price:9.8,open:10,preClose:9.9};
 const run=(stocks,signal=row,now=at)=>projection.auctionFollowups([signal],{stocks,stocksAt:at,stocksVersion:'a'.repeat(64)},now)[0];
 assert.equal(run([q]).fromOpenPct,-2);
 for(const patch of [{day:'2026-12-18'},{date:'20261218'},{sourceAt:t+1001},{knownAt:t+3001},{eastmoneyMarketId:0}]){
  const signal={...row,auctionSignalEvidence:{...row.auctionSignalEvidence,...patch}};
  assert.equal(projection.auctionReviewScope(signal,at),'unknown',JSON.stringify(patch));
 }
 for(const patch of [{day:'2026-12-18'},{sourceAt:q.receivedAt+1},{availableAt:at+1},{eastmoneyMarketId:0}])
  assert.equal(run([{...q,...patch}]).status,'unknown',JSON.stringify(patch));
 assert.equal(run([q,q]).reason,'duplicate');
 assert.equal(run([q],row,at-1).status,'unknown');
 assert.equal(run([q],{...row,auctionSignalEvidence:{...row.auctionSignalEvidence,recordedAt:q.quoteAt}}).reason,'before-record');
 for(const patch of [{mock:true},{quoteSource:'eastmoney'},{tradeDate:'2026-12-18'},{open:10.01},{priceBasis:'qfq'},
   {quoteAt:at-1,receivedAt:at-2},{baseAnalysisAllowed:false},{suspended:true}])
  assert.equal(run([{...q,...patch}]).status,'unknown',JSON.stringify(patch));
});

import {arFollowup} from '../public/nova/auction-review-summary.mjs';
import {readFileSync} from 'node:fs';
test('C04 compares real retained minute and print receipts by security, clock and price',t=>{
 const load=name=>JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-'+name+'.json',import.meta.url),'utf8'));
 const archive=load('auction199'),{batches}=load('followup201');
 t.mock.method(Date,'now',()=>Math.max(...batches.map(b=>b.at))+86400000);
 const render=(row,point)=>arFollowup((tag,attrs,...children)=>({tag,attrs,text:children.filter(Boolean).map(x=>x.text??x).join(' ')}),row,point,String,true);
 let observations=0,below=0;
 for(const b of batches){
  assert.equal(b.hashes['auction_log.json'],archive.archiveHash);
  for(const row of archive.rows){
   const point=b.points[row.code];if(!point)continue;
   assert.equal(point.snapshotVersion,b.version);
   const result=render(row,point);
   assert.equal(result.attrs['data-auction-followup'],row.code);
   assert.match(result.text,/距09:30已过/);
   if(point.price<point.preClose&&point.open>point.preClose){
    assert.match(result.text,/高开后低于昨收/);below++;
   }
   observations++;
   for(const patch of [{code:'000000'},{direction:'wrong'},{fromOpenPct:null},{openingGapPct:99},{price:1},{receivedAt:point.quoteAt-1}]){
    assert.match(render(row,{...point,...patch}).text,/不符/);
   }
  }
 }
 assert.equal(observations,29);assert.equal(below,4);
});

test('frozen C04 uses verified next-close fractions only and never substitutes legacy price aliases',async()=>{
 const {auctionCardRow}=await import('../public/nova/auction-review-summary.mjs');
 const s={code:'603069',date:'20261221',auctionPct:0,reviewScope:'indicative',
  auctionSignalEvidence:{price:12.96,status:'observed-unverified'},price:6,close:8,nextPct:12};
 const o={date:'20261222',pending:false,sigClose:10,close:10,closePct:0};
 const row=auctionCardRow({...s,outcome:o});
 assert.deepEqual([row.aucPrice,row.aucPct,row.close,row.nextPct],[12.96,0,10,0]);
 assert.equal(auctionCardRow(s,'indicative',{...o,close:22,closePct:1.2}).nextPct,120);
 for(const change of [{pending:true},{date:s.date},{closePct:2},{signalDay:{date:s.date,close:9}}]){
  const result=auctionCardRow(s,'indicative',{...o,...change});
  assert.equal(result.nextPct,null);assert.equal(result.close,null);
 }
 assert.equal(auctionCardRow(s,'unknown',o).aucPrice,null);
 assert.equal(auctionCardRow({...s,date:'20260230'}),null);
});

test('Opening followup preserves precise STAR volume and rejects mismatched volume fields',async t=>{
 const fs=await import('node:fs'),path=await import('node:path'),os=await import('node:os');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'star-auction-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const code='688002',day='2026-12-21',at=Date.parse(day+'T09:34:00+08:00');
 const when=Date.parse(day+'T09:21:00+08:00');
 const signal={code,date:'20261221',auctionSignalEvidence:{status:'observed-unverified',phase:2,
   kind:'indicative-reference',source:'tencent-auction',price:121.9,quoteAt:when,receivedAt:when+1000,
   observedAt:when+2000,recordedAt:when+3000}};
 const q={code,tradeDate:day,quoteSource:'tencent',priceBasis:'unadjusted',
   quoteAt:at-5000,receivedAt:at-3000,price:122,open:121.9,preClose:122.86};
 const p={code,day,quoteAt:Date.parse(day+'T09:25:00+08:00'),knownAt:at-60000,price:q.open,
   source:'腾讯逐笔成交与当日分时',amountYuan:2403259,lots:197,volumeShares:19715,
   openPct:Math.round((q.open/q.preClose-1)*10000)/100};
 const read=entry=>{
  fs.writeFileSync(path.join(dir,day+'.json'),JSON.stringify([entry]));
  return projection.auctionFollowups([signal],{stocks:[q],stocksAt:at,stocksVersion:'a'.repeat(64)},at,dir)[0];
 };
 const result=read(p);
 assert.equal(result.status,'historical-observation');
 assert.equal(result.matchedPrint.volumeShares,19715);
 const render=point=>arFollowup((tag,attrs,...children)=>({text:children.filter(Boolean).map(x=>x.text??x).join(' ')}),signal,point,String,true);
 assert.match(render(result).text,/19715 股（197.15 手/);
 for(const volumeShares of [undefined,19700,19714,19715.1]){
  assert.equal(read({...p,volumeShares}).reason,'print-conflict');
  assert.match(render({...result,matchedPrint:{...result.matchedPrint,volumeShares}}).text,/不符/);
 }
});
