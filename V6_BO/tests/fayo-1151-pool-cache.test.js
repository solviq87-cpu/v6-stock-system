'use strict';
// Reuse the accepted scanner fixtures and real readers. Do not patch their
// original clocks, sources, assertions, eligibility rules or permissions.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {createRequire}=require('node:module');
function helpers(name,keys){
 const file=require.resolve('./'+name+'.test.js'),text=fs.readFileSync(file,'utf8');
 const stop=text.indexOf("\ntest('");assert.ok(stop>0);
 return Function('require','__dirname',text.slice(0,stop)+'\nreturn {'+keys+'};')(createRequire(file),path.dirname(file));
}
const momentum=helpers('fayo-1151-momentum-receipt','tick,join,scanner,now,publishedAt');
const auction=helpers('fayo-1151-auction-inputs','setup,now');
const wash=helpers('fayo-1151-wash-receipt','setup,stock,second,initialTime');
const codes=result=>Array.from(result.items,x=>x.code);
const risks=[{isST:true},{suspended:true},{tradeStatus:'halted'},{tradeStatus:'suspended'},{halt:true},
 {tradable:false},{quoteScreeningVeto:true},{revoked:true},{blacklisted:true},{riskBlocked:true}];

test('POOL04 a cached hit, zero or unjudged row cannot survive a change of the original input',async()=>{
 const {tick,join,scanner,now,publishedAt}=momentum;
 const x=tick('600001',{pct:1}),y=tick('600002',{pct:1});
 const read=scanner([x,y]);
 assert.equal((await read()).count,0);
 y.pct=3;
 assert.deepEqual(codes(await read()),['600002']);
 x.pct=4;
 assert.equal((await read()).count,2);
 x.validUntil=now-1;
 assert.deepEqual(codes(await read()),['600002']);
 y.quality={firstKnownAt:publishedAt+1};
 assert.equal((await read()).count,null);
 const supplemental=join(),scan=scanner([supplemental,tick('600002')]);
 const until=now+20;
 supplemental.speedEvidence.feed={validUntil:until};
 assert.equal((await scan()).momentumScope.validUntil,until);
 supplemental.speedEvidence.feed.validUntil=now-1;
 assert.deepEqual(codes(await scan()),['600002']);
 assert.equal((await scan()).momentumScope.missingSpeed,1);
});

test('POOL04 a changed non-hit during enrichment cannot publish the old denominator',async()=>{
 const {tick,scanner}=momentum;
 const omitted=tick('600002',{pct:1});
 const scan=scanner([tick('600001'),omitted],()=>{omitted.pct=4;});
 const held=await scan();
 assert.equal(held.status,'computing');assert.equal(held.count,null);
 assert.equal((await scan()).count,2);
});

test('FD205 auction inputs and original stock deadlines constrain results, not just on-screen candidates',async()=>{
 const {setup,now}=auction;
 for(const leg of ['stock','opening','original']){
  const {S,events,scan}=setup(),row=S.auction.strong[0];
  const target=leg==='stock'?S.stocks[0]:leg==='opening'?row:row.fourteenAuctionEvidence;
  target.quality={expiresAt:now+5};
  assert.equal((await scan()).count,2);events.elapsed=5;
  assert.equal((await scan()).count,2);
  events.elapsed=6;
  const read=await scan();
  if(leg==='stock')assert.deepEqual(codes(read),['000002']);
  else assert.equal(read.items.find(r=>r.code==='000001').openingEvidence,null);
  assert.equal(events.logged+events.pushed,0);
 }
 const {S,events,scan}=setup();
 events.onRead=()=>{S.stocks[0].expiresAt=now-1;};
 const r=await scan({force:true,internal:true});
 assert.equal(r.status,'computing');assert.equal(r.count,null);
 assert.equal(events.smoothWrites+events.pushed+events.logged,0);
});

test('POOL20 earlier deadlines hold at the millisecond and are checked after asynchronous flow reads',async()=>{
 const {stock,second,initialTime:at,setup}=wash;
 for(const patch of [{validUntil:at+5},{expiresAt:at+5},{quality:{expiresAt:at+5}},
   {feed:{validUntil:at+5}},{validUntil:at+100,quality:{expiresAt:at+5}}]){
  const x=setup({stocks:[stock(patch),second()]});
  const read=()=>x.context.washTrendScan({board:'all',interactive:true});
  assert.equal((await read()).baseResearchUntil,at+5);
  x.advance(5);assert.equal((await read()).count,2);
  x.advance(1);assert.deepEqual(codes(await read()),['600002']);
  const y=setup({stocks:[stock(patch),second()]}),flow=y.context.klineFlowOf;
  y.context.klineFlowOf=async code=>{if(y.now()===at)y.advance(6);return flow(code);};
  const late=await y.scan();
  assert.equal(late.status,'computing');assert.equal(late.count,null);
  assert.equal(y.calls.push.length,0);
 }
});

test('FD205 FD225 FD243 explicit source risk excludes only the affected symbol and cannot be reintroduced by cache',async()=>{
 for(const change of risks){
  const a=auction.setup();
  assert.equal((await a.scan()).count,2);
  Object.assign(a.S.stocks[0],change);
  assert.deepEqual(codes(await a.scan()),['000002'],'auction '+JSON.stringify(change));
  const row=momentum.join(),m=momentum.scanner([row,momentum.tick('600002')]);
  assert.equal((await m()).count,2);
  Object.assign(row,change);
  assert.deepEqual(codes(await m()),['600002'],'momentum '+JSON.stringify(change));
  const x=wash.setup({stocks:[wash.stock(),wash.second()]});
  assert.equal((await x.scan()).count,2);
  Object.assign(x.state.stocks[0],change);
  assert.deepEqual(codes(await x.context.washTrendScan({board:'all',interactive:true})),['600002'],'wash '+JSON.stringify(change));
  assert.equal(x.calls.push.length+a.events.pushed+a.events.logged,0);
 }
});
