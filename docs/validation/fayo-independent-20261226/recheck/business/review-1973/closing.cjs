'use strict';
// Never call collect. Pair with the 66 already displayed quotes in memory, marking the replay time.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const root=path.resolve(process.argv[2]),web=path.resolve(process.argv[3]),pin='aa526144453b477752f72deb06c00f3418e3e3d7';
const H=b=>crypto.createHash('sha256').update(b).digest('hex'),sources={};
const load=n=>{const b=fs.readFileSync(path.join(root,n));sources[n]=H(b);return b};
const doc=n=>JSON.parse(load('docs/validation/fayo-'+n+'.json'));
const local=n=>JSON.parse(fs.readFileSync(path.join(web,n)));
assert.equal(process.env.AUDIT_SHA,pin);
for(const f of ['src/core/closing-pool-archive.js','src/core/shortline-structure.js','src/research/shortline-market-backfill.js','src/core/close-review-evidence.js','src/core/a-share-price-limit.js','public/nova/review-pool-contract.mjs','public/nova/market.js']){
 assert.deepEqual(load('V6_BO/'+f),fs.readFileSync(f));
}
const {exactLimitPrices}=require(path.resolve('src/core/a-share-price-limit.js'));
const {createClosingPoolArchive,closingPoolDetails}=require(path.resolve('src/core/closing-pool-archive.js'));
const {emUrl}=require(path.resolve('src/research/shortline-market-backfill.js'));
const {sealTime}=require(path.resolve('src/core/shortline-structure.js'));
const a=doc('1149-closing-continuation').supplement.down,b=doc('1149-down-archive'),p=doc('1151-browser/review-79330c88/relay/down');
const meta=local('emlimit.json.json'),file=fs.readFileSync(path.join(web,'emlimit.json')),j=JSON.parse(file),day=p.day;
assert.equal(meta.status,200);assert.equal(meta.sha256,H(file));
assert.ok(meta.url===emUrl(day,'down'));assert.equal(day,'2026-12-25');
const packet={url:meta.url,knownAt:Date.parse(meta.receivedAt),j};
assert.ok(packet.knownAt>p.down.knownAt);
const replayAt=Date.now(),pair={day,knownAt:replayAt,items:[]},quotes=[];
assert.deepEqual(p.paths[0].rows,p.paths[1].rows);
for(const row of j.data.pool){
 const s=p.paths[0].rows[row.c];
 const pattern=/^([0-9]{6}) (.+?)\n\n(.*?) · 连续跌停 (\d+) 天 · 开板 (\d+) 次 · 末封 (\d\d:\d\d:\d\d)\n\n腾讯收盘 (\d+\.\d+) 元 · (-\d+\.\d+)% · 2026\/12\/25 (\d\d:\d\d:\d\d)$/;
 const m=pattern.exec(s);
 assert.ok(m,'display format');
 assert.deepEqual([m[1],m[2],m[3],+m[4],+m[5],m[6],+m[7]],[row.c,row.n,row.hybk,row.days,row.oc,sealTime(row.lbt),row.p/1000]);
 assert.ok(Math.abs(+m[8]-row.zdp)<=.011);
 quotes.push({code:m[1],name:m[2],price:+m[7],pct:+m[8],tradeDate:day,quoteSource:'tencent',quoteAt:Date.parse(day+'T'+m[9]+'+08:00'),receivedAt:replayAt,canTrade:false,canNotify:false});
}
assert.equal(quotes.length,66);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'review-day-')),options={canPersist:()=>true,request:()=>{throw Error('offline')}};
const deep=structuredClone;
(async()=>{
 try{
  const {checkedSupplement}=await import(pathToFileURL(path.resolve('public/nova/review-pool-contract.mjs')));
  const archive=createClosingPoolArchive(tmp,options),fresh=()=>createClosingPoolArchive(tmp,options);
  assert.equal(archive.load(day,'down'),null);
  assert.deepEqual(archive.store(day,'down',packet),packet);assert.deepEqual(fresh().load(day,'down'),packet);
  assert.deepEqual(fresh().store(day,'down',{...packet,knownAt:replayAt}),packet);
  const storeRejects=[];
  for(const [label,change]of Object.entries({
   wrongDay:x=>x.j.data.qdate=20261224,reportedCount:x=>x.j.data.tc--,duplicate:x=>x.j.data.pool[1]=x.j.data.pool[0],
   beforeClose:x=>x.knownAt=Date.parse(day+'T14:59:59+08:00'),nonpositiveDays:x=>x.j.data.pool[0].days=0,
   negativeBreak:x=>x.j.data.pool[0].oc=-1,missingSeal:x=>delete x.j.data.pool[0].lbt,invalidStatus:x=>x.j.rc=1
  })){
   const x=deep(packet);change(x);
   assert.throws(()=>fresh().store(day,'down',x),/专题池的日期、来源、条数或原始字段无效/);
   assert.deepEqual(fresh().load(day,'down'),packet);storeRejects.push(label);
  }
  const run=(q=quotes,report={down:66},parent=pair)=>closingPoolDetails(fresh(),report,{observations:()=>q},'2026-12-24',parent);
  const supplement=run(),down=supplement.down;
  assert.equal(down.status,'matched');assert.equal(down.count,66);assert.equal(supplement.yesterday.status,'missing');
  assert.equal(down.historicalOnly,true);assert.equal(down.canNotify,false);assert.equal(down.canTrade,false);
  assert.equal(down.receivedAt,packet.knownAt);assert.notEqual(down.packetHash,p.down.digest);
  assert.equal(checkedSupplement({...pair,supplement},'down'),down);
  const serverRejects=[];
  for(const [label,change]of Object.entries({
   missing:q=>q.pop(),differentName:q=>q[0].name=q.at(-1).name,cent:q=>q[0].price+=.01,percent:q=>q[0].pct+=.05,
   permission:q=>q[0].canNotify=true,wrongDate:q=>q[0].tradeDate='2026-12-24',future:q=>q[0].receivedAt=replayAt+1,
   count:(q,r)=>r.down--,sealed:(q,r,d)=>d.items.push({limitUp:true,code:q[0].code})
  })){
   const q=deep(quotes),r={down:66},d=deep(pair);change(q,r,d);assert.equal(run(q,r,d).down.status,'unverified');serverRejects.push(label);
  }
  const pageRejects=[];
  for(const [label,change]of Object.entries({
   nonHistorical:x=>x.historicalOnly=false,permitted:x=>x.canTrade=true,missingCount:x=>delete x.total,
   differentRowDay:x=>x.items[0].day='2026-12-24',lateQuote:x=>x.items[0].quoteAt=Date.parse('2026-12-26T00:00:00+08:00'),
   rowReceivedAfterPair:x=>x.items[0].receivedAt=pair.knownAt+1,notDown:x=>x.items[0].limitDown=false
  })){
   const x=deep(down);change(x);assert.ok(checkedSupplement({...pair,supplement:{down:x}},'down').issue);pageRejects.push(label);
  }
  assert.equal(checkedSupplement({day:a.day,knownAt:Math.max(...a.items.map(x=>x.receivedAt)),items:[],supplement:{down:a}},'down'),a);
  assert.equal(b.reasonVerified,false);assert.equal(b.source,'eastmoney');
  const projected=b.rows.map(({source:r,independent:q})=>{
   assert.ok(q.tradeDate===b.day&&q.quoteSource==='tencent'&&q.code===r.c&&q.price===r.p/1000&&q.quoteAt<=q.receivedAt&&q.receivedAt<=b.knownAt);
   assert.ok(q.quoteAt>=Date.parse(b.day+'T15:00:00+08:00')&&q.quoteAt<Date.parse('2026-12-22T00:00:00+08:00'));
   return {...q,reportedPct:r.zdp,days:r.days,opened:r.oc,lastSealTime:sealTime(r.lbt)};
  });
  const stats=[],daily=new Map();
  for(const [asOf,rows]of [[a.day,a.items],[b.day,projected],[day,down.items]]){
   assert.equal(rows.length,new Set(rows.map(r=>r.code)).size);
   const values=new Map();let n=0,maxDeviation=0;
   for(const r of rows){
    assert.ok(r.lastSealTime&&r.days>0&&r.opened>=0&&Math.abs(r.pct-r.reportedPct)<=.011);
    const implied=r.price*100/(1+r.reportedPct/100),reference=Math.round(implied),delta=Math.abs(implied-reference);
    assert.ok(delta<.001);maxDeviation=Math.max(maxDeviation,delta);
    const t=exactLimitPrices({code:r.code,asOf,preClose:reference/100});
    assert.equal(t.status,'ok');assert.equal(t.limitDownCents,Math.round(r.price*100));n++;
    values.set(r.code,{reference,close:t.limitDownCents,days:r.days});
   }
   stats.push({asOf,rows:rows.length,priceAndPercentAgree:n,impliedLimitTicksAgree:n,maxDeviationCents:+maxDeviation.toFixed(7),
    openedSymbols:rows.filter(r=>r.opened>0).length,breaks:rows.reduce((s,q)=>s+q.opened,0),
    hasSealTime:rows.filter(r=>r.lastSealTime).length,reasonVerified:0});daily.set(asOf,values);
  }
  const repeat=[...daily.get(b.day)].filter(([code])=>daily.get(a.day).has(code));
  assert.equal(repeat.length,5);
  for(const [code,r]of repeat){const before=daily.get(a.day).get(code);assert.equal(r.reference,before.close);assert.equal(r.days,before.days+1)}
  assert.ok(repeat.some(([code])=>code==='600606'));
  const out={sha:pin,node:process.version,sources,scope:'No acquisition. Re-read original down-only evidence, not any paired market feed or attribution. Only the Eastmoney packet uses its later retained receipt. The UI supplied displayed Tencent times and prices, not receipt times. Local replay marks those displayed quotes as re-read now. The missing sealed comparison is a deliberately empty fixture. No reconstruction of an original closing pair hash or day-specific cause.',
   retainedPacket:{sha256:meta.sha256,receivedAt:packet.knownAt,packetHash:down.packetHash,priorReceiptDifferent:true,retainedFields:Object.keys(j.data.pool[0]).length},replayAt,
   prior18SupplementOnly:{rows:a.items.length,checked:true,pairClockLowerBound:true},prior21ProjectionOnly:{rows:b.rows.length,matched:true},
   archive25:{originalScreenPaths:p.paths.length,displayedQuotes:quotes.length,matched:down.count,canTrade:down.canTrade,canNotify:down.canNotify,missingYesterday:supplement.yesterday.status==='missing',firstReceiptPreserved:true,afterRestart:true,storeRejects,serverRejects,pageRejects},
   impliedOnly:'The extra price reference is derived from the same source percentage and rounded to cents. It is not independent venue evidence, cause or confirmation of a prior close.',stats,
   adjacent18to21:{repeat:repeat.length,impliedPreEqualsPriorClose:repeat.length,daysAdvanceByOne:repeat.length,includes600606:true}};
  console.log(JSON.stringify(out,null,2));
 }finally{fs.rmSync(tmp,{force:true,recursive:true})}
})().catch(e=>{console.error(e.message,e.stack.split('\n').find(x=>/closing.cjs/.test(x)));process.exitCode=1});
