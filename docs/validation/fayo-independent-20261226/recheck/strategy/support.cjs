'use strict';
// Run: node support.cjs /path/to/original /path/to/isolated-patch /empty-dir/support.json
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib'),assert=require('node:assert/strict');
const sources=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(process.env.FAYO_PRIVATE,'support-raw.json.gz'))));
const stocks=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(process.env.FAYO_PRIVATE,'sina-24.json.gz'))));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const orig=path.resolve(process.argv[2]),fix=path.resolve(process.argv[3]);
const bo='V6_BO/src/strategy/a-share-patterns.js',web='V6_WEB/src/vendor/a-share-patterns.js';
const engines=[orig,fix].map(root=>{
 const b=fs.readFileSync(path.join(root,bo));
 assert.ok(b.equals(fs.readFileSync(path.join(root,web))));
 return {sha256:sha(b),detect:require(path.join(root,bo)).detectPatterns};
});
const sina=list=>list.map(r=>({date:r.day,open:+r.open,close:+r.close,low:+r.low,high:+r.high,volume:+r.volume}));
const onlyFields=b=>({date:b.date,open:b.open,close:b.close,low:b.low,high:b.high,volume:b.volume});
const sets=new Map(stocks.map(row=>[row.meta.symbol,sina(JSON.parse(row.raw).result.data)]));
const cross=[],disagreements=[];
for(const [symbol,providers] of Object.entries(sources)){
 const tables={};
 for(const [name,row] of Object.entries(providers)){
  const b=Buffer.from(row.base64,'base64');
  assert.equal(sha(b),row.meta.sha256);assert.equal(b.length,row.meta.bytes);
  const x=JSON.parse(new TextDecoder(name==='sohu'?'gb18030':'utf8').decode(b));
  const table=name==='sina'?sina(x.result.data):name==='tencent'?x.data[(symbol==='600050'?'sh':'sz')+symbol].day.map(q=>({date:q[0],open:+q[1],close:+q[2],high:+q[3],low:+q[4],volume:100*+q[5]})):x[0].hq.map(q=>({date:q[0],open:+q[1],close:+q[2],high:+q[6],low:+q[5],volume:100*+q[7]}));
  tables[name]=new Map(table.map(b=>[b.date,b]));
  assert.equal(tables[name].size,table.length);
 }
 const d={symbol,sina:tables.sina.size,tencent:tables.tencent.size,sohu:tables.sohu.size,ohlcAll3:0,volumeWithin300and1pct:0,allSources:Object.values(providers).map(p=>p.meta)};
 for(const [day,a] of tables.sina){
   const b=tables.tencent.get(day),c=tables.sohu.get(day);
   if(b&&c&&['open','high','low','close'].every(k=>a[k]===b[k]&&a[k]===c[k]))d.ohlcAll3++;
   else disagreements.push({symbol,day});
   if(b&&c){
    const vol=[a.volume,b.volume,c.volume],spread=Math.max(...vol)-Math.min(...vol);
    if(spread<=Math.min(300,.01*Math.min(...vol)))d.volumeWithin300and1pct++;
   }
 }
 cross.push(d);
 if(sets.has(symbol))assert.deepEqual(sets.get(symbol),[...tables.sina.values()]);
 sets.set(symbol,[...tables.sina.values()]);
}
const wb=JSON.parse(fs.readFileSync(path.join(orig,'docs/validation/fayo-wb122-real-market-input-20261225.json')));
for(const s of wb.stocks)sets.set(s.symbol,s.bars.map(onlyFields));
const cents=v=>Math.round(v*100);
function test(symbol,q){
 const last=q.at(-1),prices=q.map(r=>[r.high,r.low,r.close].map(cents));
 const high=Math.max(...prices.slice(-20).map(r=>r[0]));
 let tr=0,gain=0,loss=0;
 for(let j=7;j<21;j++){
   const [h,l,c]=prices[j],pre=prices[j-1][2];
   tr+=Math.max(h-l,Math.abs(h-pre),Math.abs(l-pre));
   gain+=Math.max(0,c-pre);loss+=Math.max(0,pre-c);
 }
 const gap=high-prices.at(-1)[2],priorVolume=q.slice(0,-1).reduce((a,b)=>a+b.volume,0);
 const flags={distance:14*gap>=2*tr,positiveATR:tr>0,
   rsi:gain+loss===0||100*gain>=30*(gain+loss)&&100*gain<=55*(gain+loss),
   volume:200*last.volume<=7*priorVolume,
   low:100*cents(last.low)>=96*Math.min(...prices.slice(-10).map(r=>r[1])),
   positive:last.close>last.open &&last.high>last.low};
 const expected=Object.values(flags).every(Boolean)?'matched':'not_matched';
 const actual=engines.map(e=>e.detect({symbol,bars:q}));
 assert.ok(actual.every(r=>r.usable));
 const [a,b]=actual.map(r=>r.checks.find(c=>c.id==='support_stabilization').status);
 const floatGap=Math.max(...q.slice(-20).map(q=>q.high))-last.close,atr2=2*actual[0].inputs.atr14;
 return {symbol,date:last.date,priorVolumeMean:priorVolume/20,volumeMax:priorVolume*7/200,rsi14:actual[0].inputs.rsi14,highCents:high,distanceCents:gap,sum14Cents:tr,floatGap,atr2,distanceWasAccepted:floatGap>=atr2,flags,expected,actual:a,after:b};
}
let tested=0,matched=0;const distance=[],before=[],after=[],cases=[];
for(const [sym,all] of sets){
 for(let i=20;i<all.length;i++){
  const row=test(sym,all.slice(i-20,i+1));
  tested++; if(row.expected==='matched')matched++;
  if(row.distanceWasAccepted!==row.flags.distance)distance.push([sym,row.date,row.distanceCents,row.sum14Cents]);
  if(row.actual!==row.expected)before.push(row);
  if(row.after!==row.expected)after.push(row);
  if(sym==='600050'&&row.date==='2026-09-01'||sym==='000009'&&row.date==='2026-12-24')cases.push({...row,index0:i});
 }
}
const controls=[];
for(const tick of [-1,0,1]){
 const w=sets.get('000009').slice(-22,-1).map(r=>({...r}));
 w.at(-1).close=(614+tick)/100;
 const r=test('000009',w);
 assert.equal(r.expected,r.after);
 controls.push({artificialTickDelta:tick,status:r.after,expected:r.expected});
}
assert.equal(cases.length,2);
assert.ok(before.some(r=>r.symbol==='000009'&&r.date==='2026-12-24'));
assert.equal(after.length,0);
const result={node:process.version,files:[bo,web],hashes:engines.map(e=>e.sha256),cross,disagreements,tested,series:sets.size,matched,distance,before,after,cases,controls};
fs.writeFileSync(process.argv[4],JSON.stringify(result,null,2)+'\n');
console.log({cross:cross.map(({allSources,...other})=>other),disagreements:disagreements.length,tested,matched,distance:distance.length,before:before.length,after:after.length,controls});
