'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const at=time=>Date.parse('2026-12-01T'+time+':00+08:00');
async function fixture(t,{time='10:30',receivedAt=at('10:30'),disk=false}={}){
 const bars=Array.from({length:60},(_,i)=>({date:new Date(Date.parse('2026-12-01T00:00:00Z')-(59-i)*86400000).toISOString().slice(0,10),open:10,high:i===59?11:10.2,low:9.8,close:i===59?10.8:10,volume:100000,amount:1000000,pct:i===59?8:0,turnover:4}));
 const snapshot={code:'600000',rows:bars,...(receivedAt!==null?{receivedAt}:{})};
 const seed=disk?`S.klines.clear();`:`S.klines.clear();klineSet('600000',${JSON.stringify(snapshot)});`;
 const f=await createFixture({count:1,clockOffsetMs:at(time)-Date.now(),serverSource:source.replace(anchor,anchor+seed)});t.after(()=>f.close());
 if(disk){const dir=path.join(f.tmp,'.kline_cache');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'600000.json'),JSON.stringify(snapshot));}
 return f;
}
async function run(f){
 assert.equal((await f.request('/api/backtest','POST',{})).body.pending,true);
 for(let n=0;n<40;n++){const result=(await f.request('/api/backtest/result')).body;if(result.pending===false)return result;await new Promise(r=>setTimeout(r,25));}
 throw Error('isolated one-stock backtest did not finish');
}
const hits=result=>Object.values(result.分数段命中率).reduce((n,b)=>n+b.事件数,0);
test('117/backtest original HTTP excludes unfinished current daily outcomes from memory',async t=>{
 const f=await fixture(t),result=await run(f);assert.equal(hits(result),0,'an intraday +8% observation is not a mature close outcome');
 assert.equal(result.executionSimulated,false);assert.equal(result.calibrationCertified,false);
});
test('117/backtest closing later does not finalize the original intraday cache receipt',async t=>{
 const f=await fixture(t,{time:'16:00'});assert.equal(hits(await run(f)),0);
});
test('117/backtest original disk fallback applies the same finality rule without using file mtime',async t=>{
 const f=await fixture(t,{time:'16:00',disk:true});assert.equal(hits(await run(f)),0);
});
test('117/backtest a completed after-close observation remains included in original research',async t=>{
 const f=await fixture(t,{time:'16:00',receivedAt:at('15:30')});assert.equal(hits(await run(f)),1);
});
