import{test}from'node:test';import assert from'node:assert/strict';
import{parseSinaKline,sinaKlineUrl,multiTimeframeEvidence,
 backtestFromSignal,planKlineFetch,cardEvidenceRows,fetchMultiTimeframeKline}
 from'../public/nova/muse-multitimeframe-kline.mjs';
const rows=(n,base=10)=>Array.from({length:n},(_,i)=>({
 day:`2026-12-${String(i+1).padStart(2,'0')} 10:00:00`,
 open:String(base),high:String(base+0.2),low:String(base-0.2),
 close:String(base+0.1),volume:'1000000'}));
test('五档URL与未验证周期拒绝',()=>{
 assert.ok(sinaKlineUrl('sz000001',5).includes('scale=5'));
 assert.ok(sinaKlineUrl('sz000001',15).includes('scale=15'));
 assert.equal(sinaKlineUrl('sz000001',1),null);
 assert.equal(sinaKlineUrl('sz000001',120),null);});
test('解析量单位股转手未完成标记',()=>{
 const r=parseSinaKline(rows(3),'sz000001',30,{now:'2026-12-03 09:00:00'});
 assert.equal(r.status,'ok');assert.equal(r.bars[0].volumeHands,10000);
 assert.equal(r.incompleteLast,true);assert.equal(r.adjust,'sina-unverified');});
test('未来日K与串股时段拒绝',()=>{
 assert.equal(parseSinaKline([{day:'2026-12-20',open:'1',high:'1',low:'1',
  close:'1',volume:'1'}],'sh600000',240,{now:'2026-12-19 15:00:00'}).status,'invalid');
 const bad=rows(1);bad[0].day='2026-12-18 12:00:00';
 assert.equal(parseSinaKline(bad,'sz000001',30).status,'invalid');});
test('多周期防未来同族一票',()=>{
 const mk=s=>parseSinaKline(rows(30,10+s/100),'sz000001',s,
  {now:'2026-12-31 15:00:00'}).bars;
 const ev=multiTimeframeEvidence({5:mk(5),30:mk(30),60:mk(60),240:[]},
  '000001','2026-12-20 15:00:00');
 assert.equal(ev.status,'ok');assert.ok(ev.structureVotes<=1);
 assert.ok(cardEvidenceRows(ev).length>=1);});
test('回测从信号价起算',()=>{
 const r=backtestFromSignal([{code:'000001',signalAt:'t',signalPrice:10,
  prices:{T1:11}}]);assert.equal(r.rows[0].returns.T1,10);});
test('缓存计划重点优先全市场只日K',()=>{
 const p=planKlineFetch(['000001','600000'],{focus:new Set(['000001']),
  now:'2026-12-19 10:00:00'});
 assert.equal(p[0].code,'000001');
 assert.equal(p.filter(x=>x.code==='600000').length,1);});
test('missing档串行重试一次invalid不重试',async()=>{
 const counts={};
 const fetchImpl=async url=>{
  const scale=+new URL(url).searchParams.get('scale');
  counts[scale]=(counts[scale]??0)+1;
  if(scale===5&&counts[scale]===1)throw new Error('timeout');
  const body=scale===15?'[{"day":"bad"}]':JSON.stringify(rows(3));
  return{ok:true,status:200,text:async()=>body};};
 const r=await fetchMultiTimeframeKline('sz000001',
  {fetchImpl,now:'2026-12-19 15:00:00',scales:[5,15,30]});
 assert.equal(counts[5],2);assert.equal(counts[15],1);
 assert.deepEqual(r.okScales,[5,30]);assert.deepEqual(r.failedScales,[15]);});
