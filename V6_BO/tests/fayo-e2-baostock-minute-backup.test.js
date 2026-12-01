'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const catalog=require('../config/six-photo-sources.json');
const {buildBank,selectBackup}=require('../src/core/six-photo-backups');
const now=Date.parse('2026-11-06T16:00:00+08:00');
const raw={date:'2026-11-06',time:'20261106093500000',code:'sh.600519',open:'10',high:'12',low:'9',close:'11',volume:'100',amount:'1100',adjustflag:'3'};
function bank(rows,at=now){
 const r={schemaVersion:1,mode:'six-photo-source-backups',scope:catalog.scope,code:'600519',start:'2026-11-02',end:'2026-11-06',generatedAt:at,canTrade:false,verifiedLive:false,paidServicesUsed:false,
  sources:catalog.entries.map(e=>({...e,status:'unavailable',observedAt:at,instrument:{kind:e.kind==='fund-nav'?'fund':'stock',code:e.kind==='fund-nav'?'161725':'600519'},...(e.id==='baostock.minute'?{status:'returned',data:{records:rows,columns:Object.keys(raw),truncated:false}}:{})}))};
 return buildBank(r,at);
}
const pick=b=>selectBackup(b,{kind:'minute',code:'600519',frequency:'5min'});
test('BaoStock native date+time preserves multiple same-day five-minute bars and source identity',()=>{
 const b=bank([raw,{...raw,time:'20261106094000000',amount:''},{...raw,time:'20261106130500000'}]),s=pick(b);
 assert.equal(s.id,'baostock.minute');assert.equal(s.records.length,3);
 assert.deepEqual(s.records.map(x=>x.timestamp),['09:35','09:40','13:05'].map(h=>Date.parse('2026-11-06T'+h+':00+08:00')));
 assert.equal(s.records[1].amount,null);assert.equal(s.canTrade,false);assert.equal(s.verifiedLive,false);
 assert.equal(s.unitStatus,'provider-native-unverified');assert.equal(s.adjustment,'unadjusted-requested');
 assert.equal(selectBackup(b,{kind:'minute',code:'600519',frequency:'1min'}),null);
 assert.equal(selectBackup(b,{kind:'quote',code:'600519'}),null);
 assert.equal(selectBackup(b,{kind:'minute',code:'600519',excludeUpstreams:['baostock']}),null);
});
test('missing, forged, adjusted, off-grid, lunch and malformed times never become five-minute bars',()=>{
 for(const patch of [{time:undefined},{time:'20261105093500000'},{time:'20261106093600000'},{time:'20261106120000000'},
  {time:'20261106093500001'},{time:'20261106096000000'},{time:'20261106150500000'},{time:20261106093500000},
  {date:'2026-11-07'},{code:'sz.000001'},{code:undefined},{adjustflag:'2'},{adjustflag:undefined},
  {volume:'100.5'},{amount:'-1'}]){
  assert.equal(pick(bank([{...raw,...patch}])),null,JSON.stringify(patch));
 }
});
test('future, duplicate and out-of-order original end times cannot be used',()=>{
 assert.equal(pick(bank([raw],Date.parse('2026-11-06T09:34:59+08:00'))),null);
 assert.equal(pick(bank([raw,raw])),null);
 assert.equal(pick(bank([{...raw,time:'20261106094000000'},raw])),null);
 const mixed=pick(bank([raw,{...raw,time:'20261106094000000'}],Date.parse('2026-11-06T09:35:00+08:00')));
 assert.equal(mixed.records.length,1);assert.equal(mixed.records[0].timestamp,Date.parse('2026-11-06T09:35:00+08:00'));
});
