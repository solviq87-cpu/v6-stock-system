'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
async function scan(t,identity,delay){
 const setup=`
 S.stocksAt=Date.now()-500;
 S.stocksVersion='a'.repeat(64);
 S.ztDay='20261116';S.ztDayProbed=true;
 S.sectors=S.stocks.map((s,i)=>({name:'隔离行业'+i,leaderCode:s.code,pct:1}));
 S.mainline={sourceDay:S.ztDay,items:S.sectors.map(x=>({sector:x.name}))};
 S.stocks[2].name='ST原行情警示';
 exchangeRoster.forDay=day=>({day,codes:new Set(S.stocks.map(s=>s.code)),sha256:'b'.repeat(64),
   identity:{verifiedMembership:${identity}},receivedAt:S.stocksAt+${delay},
   names:new Map([['600000','*ST名册警示'],['600001','XD当日简称'],['600002','正常简称']])});
 for(const [i,q] of S.stocks.entries()){
   const k=S.klines.get(q.code),change=4-i,price=10+change/10;
   Object.assign(q,{quoteAt:Date.now()-16000,receivedAt:S.stocksAt,quoteSource:'tencent',tradeDate:'2026-11-16',
     price,pct:change,preClose:10,priceBasis:'unadjusted',volume:100000,volumeUnit:'lots'});
   const rows=k.rows.map((r,index)=>({...r,pct:index===k.rows.length-1?change:0,close:index===k.rows.length-1?price:10}));
   klineSet(q.code,{...k,rows,adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,src:'tx'});
 }
 `;
 const f=await createOpenFixture({serverSource:source.replace(anchor,anchor+setup),count:3,barEndAtLatestSession:true});
 t.after(()=>f.close());
 const reply=await f.request('/api/quant-picks?board=all&max=50');
 const q=reply.body;
 assert.equal(reply.status,200);
 assert.equal(q.scanCoverage.invalidQuote,0);
 assert.ok(q.items.every(r=>!r.canTrade&&!r.canNotify&&r.quoteUse==='base-research-only'));
 const codes=q.items.map(r=>r.code).sort();
 t.diagnostic(JSON.stringify({identity,delay,sourceAgeMs:16000,codes,excluded:q.scanCoverage.excludedByPolicy}));
 return codes;
}
test('original name policy keeps a warning from either dated identity at the batch cutoff',async t=>{
 assert.deepEqual(await scan(t,true,0),['600001']);
});
test('later or unverified names cannot change a prior rank, and never remove vendor warnings',async t=>{
 assert.deepEqual(await scan(t,true,1),['600000','600001']);
 assert.deepEqual(await scan(t,false,0),['600000','600001']);
});
test('dated name projection does not repair a quote or rewrite original evidence',()=>{
 const {policyNames}=require('../src/server/exchange-roster');
 const ms=Date.parse('2026-11-16T13:00:00+08:00');
 const r={day:'2026-11-16',identity:{verifiedMembership:true},receivedAt:ms,names:new Map([['600000','退市警示'],['600001','XD普通股']])};
 const quote=Object.freeze({code:'600000',name:'旧简称'});
 assert.equal(policyNames(r,ms)(quote),'退市警示');
 assert.equal(policyNames(r,ms-1)(quote),'旧简称');
 assert.equal(policyNames(r,ms+86400000)(quote),'旧简称');
 assert.equal(policyNames({...r,receivedAt:ms-86400000},ms)(quote),'旧简称');
 assert.equal(policyNames(r,ms)({code:'600000',name:''}),'');
 assert.equal(policyNames(r,ms)({code:'600001',name:'*ST报价'}),'*ST报价');
 assert.equal(policyNames(r,ms)({code:'600001',name:'普通股'}),'普通股');
 assert.equal(policyNames(null,ms)(quote),'旧简称');
 assert.equal(quote.name,'旧简称');
});
