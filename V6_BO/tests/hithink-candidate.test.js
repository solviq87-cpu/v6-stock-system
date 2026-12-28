'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');
const {createHithinkCandidate,parseCandidate,missingCodes}=require('../src/core/hithink-candidate');
const at=Date.parse('2026-12-28T10:56:17.841+08:00'),codes=['600519','000001'];
function rows(){
 return codes.map((ticker,i)=>({ticker,thscode:ticker+(i?'.SZ':'.SH'),last_price:10+i,volume:1000,turnover:10000,
  auction_price:10+i,auction_volume:200,auction_amount:20000*(10+i)}));
}
function fixture(options={}){
 let t=at,leader=true,stocks=[];
 const calls=[],checks=[],charges=[];
 const clock=()=>t;
 const session=now=>({day:'20261228',openDay:true,trading:true,minute:Math.floor((now+28800000)/60000)%1440});
 const env={FAYO_HITHINK_BUDGET_FILE:'/private/fayo.json',FAYO_HITHINK_CODES:codes.join(',')};
 const runtime=createHithinkCandidate({session,env,clock,primary:()=>leader,stocks:()=>stocks,
  keyFor:()=> 'fixture-private-value',stop:()=>true,reserve:(...args)=>{charges.push(args);return true;},
  governor:{run:(_,work)=>work(),checkResponse:(_,status)=>checks.push(status)},
  cadence:createMarketSourceCadence(clock),transport:async(url,o)=>{
   assert.equal(o.redirect,'manual');assert.equal(o.headers['X-api-key'],'fixture-private-value');
   assert.equal(new URL(url).origin,'https://fuyao.aicubes.cn');
   calls.push(url);
   const item=rows().filter(x=>url.includes(x.thscode));
   return Response.json({code:0,data:{timestamp:t-1,auction_phase:'closed',data_status:'final',item}});
  },...options});
 return {...runtime,calls,checks,charges,setTime:n=>t=n,leader:b=>leader=b,stocks:s=>stocks=s};
}
test('one existing cadence slot, only missing symbols, no batch clock as per-symbol age',async()=>{
 const f=fixture();
 f.stocks([{code:codes[0],price:1,quoteAt:at-15000},{code:codes[1],price:2,quoteAt:at-15001}]);
 await Promise.all([f.tick(),f.tick()]); await f.tick();
 assert.equal(f.calls.length,1);assert.ok(f.calls[0].endsWith('thscodes=000001.SZ'));
 assert.deepEqual(f.charges[0].slice(2),['prices',['000001']]);
 const s=f.snapshot(),r=s.observations.prices;
 assert.equal(r.status,'observation-only');assert.equal(r.rows[0].volumeUnit,'shares');
 assert.equal(r.ageMs,null);assert.equal(r.sourceAt,null);assert.equal(r.rows[0].eligible15s,false);
 assert.equal(s.verifiedLive||s.canTrade||s.canNotify||s.canTrain,false);
 assert(!JSON.stringify(s).includes('fixture-private-value'));
 f.setTime(at+60001);f.stocks(codes.map(code=>({code,price:1,quoteAt:at+60000})));
 await f.tick();assert.equal(f.calls.length,1);assert.equal(f.snapshot().observations.prices.status,'primary-covered');
 assert.deepEqual(missingCodes(codes,[{code:codes[0],price:1,quoteAt:at+1}],at),codes);
});
test('auction final after 09:25 only, once, does not certify day or share units',async()=>{
 const f=fixture(),open=Date.parse('2026-12-28T09:25:00+08:00');
 f.setTime(open-1);await f.tick();assert.equal(f.calls.length,0);
 f.setTime(open);await f.tick();f.setTime(open+90000);await f.tick();
 assert.equal(f.calls.length,1);assert.match(f.calls[0],/auction.*stage=final/);
 const r=f.snapshot().observations.auction;
 assert.equal(r.phase,'closed');assert.equal(r.dataStatus,'final');
 assert.equal(r.rows[0].rawVolume,200);assert.equal(r.rows[0].amountPriceVolumeRatio,100);
 assert.equal(r.rows[0].volumeUnit,'unconfirmed');assert.equal(r.sourceAt,null);
 for(const [phase,status,expected] of [['final','ready',true],['live','ready',false],['closed','not_ready',false]]){
  const data={timestamp:at,auction_phase:phase,data_status:status,item:rows()};
  const result=parseCandidate(data,{scope:'auction',stage:'final',codes,at});
  assert.equal(result.rows.length,expected?2:0);
 }
});
test('missing key, malformed targets, missing grants, replica and uncovered sessions stay offline',async()=>{
 for(const opts of [{keyFor:()=>''},{reserve:()=>false},{env:{}},{session:()=>({openDay:false})},
 {env:{FAYO_HITHINK_BUDGET_FILE:'/tmp/b',FAYO_HITHINK_CODES:'600519,600519'}},{primary:()=>false}]){
  const f=fixture(opts);await f.tick();assert.equal(f.calls.length,0);
 }
 const f=fixture();f.setTime(Date.parse('2026-12-28T11:30:00+08:00'));await f.tick();assert.equal(f.calls.length,0);
});
test('abort on authority loss or primary recovery between reservation queue and dispatch',async()=>{
 for(const scenario of ['replica','quotes']){
  const f=fixture({governor:{run:(_,work)=>{
   if(scenario==='replica')f.leader(false);else f.stocks([{code:codes[0],price:1,quoteAt:at}]);
   return work();
  }}});
  await f.tick();assert.equal(f.calls.length+f.charges.length,0);
 }
});
test('bad response fields, duplicates and future batch timestamps cannot certify a quote',()=>{
 for(const edit of [d=>d.timestamp++,d=>d.timestamp-=86400000,d=>d.item.pop(),d=>d.item[0]=d.item[1],
  d=>d.item[1].volume=null,d=>d.item[0].last_price=0,d=>d.item[0].thscode='600519.SZ',d=>d.simulated=true,d=>d.item[1].provider='other',
  d=>d.item[0].stale=true,d=>d.item[1].tradeDate='2026-12-25',d=>d.item[0].volumeUnit='lots',
  d=>d.item[1].sourceAt=at+1,d=>d.item[0].currency='USD']){
  const data={timestamp:at,item:rows()};edit(data);
  assert.equal(parseCandidate(data,{scope:'prices',codes,at}).rows.length,0);
 }
});
test('rate limit, redirect or denial stops source; no automatic retry or secrets in report',async()=>{
 for(const [http,code] of [[429,0],[401,0],[403,0],[302,0],[200,2004],[200,4001],[402,2004],[400,4001],[400,1001],[200,3004]]){
  let n=0;
  const f=fixture({transport:async()=>{n++;return Response.json({code,message:'fixture-private-value'},{status:http});}});
  await f.tick();f.setTime(at+120000);await f.tick();
  assert.equal(n,1);assert.equal(f.snapshot().halted,true);
  assert(!JSON.stringify(f.snapshot()).includes('fixture-private-value'));
  if(http!==302&&code!==1001&&code!==3004)assert.deepEqual(f.checks,[http===429||code===4001?429:403]);
 }
});
test('on-disk exclusive allowance survives restart; no quota credit after transport failure',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ths-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'grant.json');
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,zeroCostOnly:true,validFrom:at-1,validUntil:at+900000,
  codes,scopes:['prices'],maxRequests:1,remainingRequests:1,last:{}}),{mode:0o600});
 let sent=0;
 const options={reserve:require('../src/core/hithink-free-budget').reserveHithink,transport:async()=>{sent++;throw Error('fixture-private-value');},
  env:{FAYO_HITHINK_CODES:codes.join(','),FAYO_HITHINK_BUDGET_FILE:file}};
 const first=fixture(options);await first.tick();
 assert.equal(first.snapshot().observations.prices.status,'transport-error');
 const second=fixture(options);second.setTime(at+70000);await second.tick();
 assert.equal(sent,1);assert.equal(JSON.parse(fs.readFileSync(file)).remainingRequests,0);
});
test('delayed queue, revoked key and delayed reserve never cross authority or lunch boundary',async()=>{
 for(const event of ['queued','key','leader','time']){
  let key='fixture-private-value';
  const f=fixture({keyFor:()=>key,governor:{run:(_,work)=>{if(event==='queued')key='';return work();}},
   reserve:()=>{if(event==='key')key='';if(event==='leader')f.leader(false);if(event==='time')f.setTime(Date.parse('2026-12-28T11:30:00+08:00'));return true;}});
  await f.tick();assert.equal(f.calls.length,0);
 }
});
test('an authorization denial permanently retires that grant even after restart',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ths-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'grant.json');
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,zeroCostOnly:true,validFrom:at-1,validUntil:at+900000,
  codes,scopes:['prices'],maxRequests:2,remainingRequests:2,last:{}}),{mode:0o600});
 let sent=0;
 const grant=require('../src/core/hithink-free-budget');
 const opts={reserve:grant.reserveHithink,stop:grant.stopHithink,transport:async()=>{sent++;return Response.json({code:2004},{status:400});},
  env:{FAYO_HITHINK_CODES:codes.join(','),FAYO_HITHINK_BUDGET_FILE:file}};
 const first=fixture(opts);await first.tick();assert.equal(first.snapshot().halted,true);
 const second=fixture(opts);second.setTime(at+70000);await second.tick();
 assert.equal(sent,1);assert.equal(JSON.parse(fs.readFileSync(file)).remainingRequests,1);
});

test('snapshot and auction rows with a conflicting identity or receipt are not observations',()=>{
 for(const scope of ['prices','auction']){
  const read=data=>parseCandidate(data,{scope,codes,at,stage:'final'});
  const make=()=>({timestamp:at,item:rows(),auction_phase:'closed',data_status:'final'});
  assert.equal(read(make()).rows.length,2);
  for(const change of [{symbol:'600519'},{exchange:'SSE'},{priceBasis:'qfq'},{firstKnownAt:at+1},
     {feed:{source:'sina'}},{quality:{withdrawn:true}},{amountUnit:'thousands'}]){
   const packet=make();Object.assign(packet.item[1],change);
   assert.deepEqual(read(packet).rows,[],JSON.stringify(change));
  }
 }
});
