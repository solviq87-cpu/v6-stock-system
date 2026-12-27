'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const {optionalResearchView}=require('../src/core/optional-research-view');
const at=Date.parse('2026-11-06T15:52:51+08:00');
function read(t,mutate){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'flow-input-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'input.json');
 const latest={'股票代码':'600519','日期':'2026-11-06','主力净流入':0};
 const source={provider:'efinance',status:'observed',data:{upstream:'eastmoney',
  flows:{status:'observed',records:[{...latest,'日期':'2026-11-05'},latest]}}};
 const record={mode:'optional-research-sources',schemaVersion:1,observedAt:at,canTrade:false,
  verifiedLive:false,code:'600519',sources:[source]};
 mutate(source,latest);
 fs.writeFileSync(file,JSON.stringify(record));
 const v=optionalResearchView(file,at);
 assert.equal(v.canTrade,false);assert.equal(v.verifiedLive,false);
 return v.sources[0].flow;
}
test('optional flow keeps zero and stock identity independently from the risk refresh',t=>{
 for (const n of [0,-23,11]){
  const row=read(t,(s,v)=>{v['主力净流入']=n;});
  assert.equal(row.code,'600519');assert.equal(row.observedAt,at);
  assert.equal(row.netNative,n);
 }
});
test('stale, failed or contradictory optional records cannot keep a displayed amount',t=>{
 for(const edit of [s=>s.status='timeout',s=>s.status='unavailable',s=>s.data.flows.status='unavailable',
  s=>s.data.upstream='other',(_,r)=>r['日期']='2026-10-32',(_,r)=>r.sourceConflict=true,
  (_,r)=>r.withdrawn=true,s=>s.data.flows.records.reverse(),
  s=>s.data.flows.records[0]['日期']='2026-11-06'])
  assert.equal(read(t,edit),null);
});
test('optional net rejects wrong symbols and metadata learned after the report',t=>{
 for(const edit of [(_,r)=>r['股票代码']='000001',(_,r)=>r.receivedAt=at+1,
  s=>s.data.flows.knownAt=at+1,s=>s.observedAt=at+1])
  assert.equal(read(t,edit),null);
 assert.equal(read(t,(_,r)=>r.receivedAt=at).netNative,0);
});
