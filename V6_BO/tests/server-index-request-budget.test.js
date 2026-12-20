'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createFixture}=require('./helpers/v6-studio-fixture');
const root=path.resolve(__dirname,'..'),em=fs.readFileSync(path.join(root,'em.js'),'utf8'),server=fs.readFileSync(path.join(root,'server.js'),'utf8');
function fn(src,name){const start=src.indexOf('function '+name+'('),end=src.indexOf('\n}',start)+2;assert.ok(start>=0&&end>start);return src.slice(start,end);}

test('the guarded index byte entrypoint rejects alternate hosts and coalesces exact concurrent quote requests',async()=>{
 let calls=0,release;
 const pending=new Promise(resolve=>{release=resolve;});
 const c=vm.createContext({URL,Promise,Buffer,_inflight:new Map(),txGet:async()=>{calls++;await pending;return Buffer.from('fixture');}});
 // Execute the actual counter declaration alongside the extracted production functions.
 const dedupState=em.match(/^const _inflightObserved=.*;$/m)?.[0]||'';
 vm.runInContext(dedupState+'\n'+fn(em,'dedup')+'\n'+fn(em,'requestQuoteBytes'),c);
 for(const url of ['https://72.push2.eastmoney.com/q=sh000001','http://qt.gtimg.cn/q=sh000001',
  'https://user:password@qt.gtimg.cn/q=sh000001','https://qt.gtimg.cn/q=sh000001?other=1','https://qt.gtimg.cn/other'])
  await assert.rejects(c.requestQuoteBytes(url));
 assert.equal(calls,0);
 const one=c.requestQuoteBytes('https://qt.gtimg.cn/q=sh000001'),two=c.requestQuoteBytes('https://qt.gtimg.cn/q=sh000001');
 assert.equal(calls,1);release();await Promise.all([one,two]);
});

test('actual beta consumer uses guarded bytes and preserves the original index averaging calculation',async()=>{
 let calls=0,writes=0;
 const c=vm.createContext({TextDecoder,Buffer,betaWindowOpen:()=>true,
  em:{requestQuoteBytes:async target=>{calls++;assert.match(target,/q=s_sh000001,s_sz399001,s_sz399006$/);return Buffer.from('v_s_sh000001="上证~000001~3000~0~0~1";v_s_sz399001="深证~399001~9000~0~0~-2";');}},
  S:{marketBeta:{}},normDate:value=>value,todayStr:()=> '20261113',atomicWrite:()=>{writes++;},MARKET_FILE:'fixture-only'});
 const start=server.indexOf('async function fetchMarketBeta('),end=server.indexOf('\n}',start)+2;
 vm.runInContext(server.slice(start,end),c);
 const result=await c.fetchMarketBeta();assert.equal(result.avg,-.5);assert.equal(calls,1);assert.equal(writes,1);
 assert.equal(c.S.marketBeta['20261113'],-.5);
});

test('real reference-index HTTP endpoint delegates to the shared quote transport without a separate Node request',async t=>{
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const fields=Array(40).fill('0');fields[3]='100';fields[4]='99';fields[30]='20261116150000';
 const payload=['sh000001','sz399001','sz399006','sh000688'].map(code=>{fields[2]=code.slice(2);return 'v_'+code+'="'+fields.join('~')+'";';}).join('');
 const inject='em.requestQuoteBytes=async()=>Buffer.from('+JSON.stringify(payload)+');\n';
 const fixture=await createFixture({count:1,serverSource:server.replace(anchor,inject+anchor)});t.after(()=>fixture.close());
 const response=await fixture.request('/api/reference-indexes');assert.equal(response.body.ok,true);
 assert.equal(Object.keys(response.body.items).length,4);assert.equal(response.body.items.sh.price,100);
 assert.equal(response.body.items.kc50.previousClose,99);assert.equal(response.body.items.sh.changePct,1.01);
 assert.equal(response.body.items.sh.quoteAt,Date.parse('2026-11-16T15:00:00+08:00'));
 assert.equal(response.body.items.sh.tradeDate,'2026-11-16');
 assert.equal(response.body.items.sh.canTrade,false);assert.equal(response.body.crossValidated,false);
 assert.equal(response.body.asOfKind,'retrieved-at-not-quote-time');
});

test('reference indexes quarantine duplicate disagreements, symbol swaps and invalid clocks',async t=>{
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 function record(code,price,inner=code.slice(2),stamp='20261116150000'){
  const fields=Array(40).fill('0');fields[2]=inner;fields[3]=price;fields[4]='99';fields[30]=stamp;
  return 'v_'+code+'="'+fields.join('~')+'";';
 }
 const batch=[record('sh000001',100),record('sh000001',101),record('sh000001',100),
  record('sz399001',101,'399006'),record('sz399006',102,'399006','20260230100000'),
  record('sh000688',95),record('sh000688',95)].join('');
 const truncated=batch+'v_sh000688="truncated;'+record('sh000688',95);
 const inject='let replies='+JSON.stringify([batch,truncated])+'; em.requestQuoteBytes=async()=>Buffer.from(replies.shift());\n';
 const f=await createFixture({count:0,serverSource:server.replace(anchor,inject+anchor)});t.after(()=>f.close());
 const {body}=await f.request('/api/reference-indexes');
 assert.deepEqual(Object.keys(body.items),['kc50']);assert.deepEqual(body.missing,['sh','sz','cyb']);
 assert.deepEqual(body.rejected,{sh:'conflicting-values',sz:'code-mismatch',cyb:'invalid-clock'});
 assert.equal(body.items.kc50.changePct,-4.04);
 const invalid=await f.request('/api/reference-indexes');
 assert.equal(invalid.body.rejected.kc50,'invalid-record');
 assert.deepEqual(invalid.body.items,{});
});

test('reference index transport failures expose no private URL or provider text',async t=>{
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const inject="em.requestQuoteBytes=async()=>{throw Error('sensitive-diagnostic-url')};\n";
 const f=await createFixture({count:0,serverSource:server.replace(anchor,inject+anchor)});t.after(()=>f.close());
 const r=await f.request('/api/reference-indexes');
 assert.equal(r.body.ok,false);assert.doesNotMatch(r.raw,/sensitive-diagnostic-url/);
 assert.equal(r.body.missing.length,4);assert.match(r.headers['cache-control'],/no-store/);
});

test('closed-session index evidence preserves original timers and rejects partial, conflicting or unsafe observations',async t=>{
 const {projectReferenceIndexes}=await import('../public/nova/reference-index-read.mjs');
 const {payloadRejection}=await import('../public/nova/muse-wiring-state.mjs');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const times=['20261218161427','20261218161406','20261218161421','20261218161409'];
 const values=[['sh000001','3619.74','3616.04'],['sz399001','10722.55','10813.23'],
   ['sz399006','2338.39','2366.47'],['sh000688','1343.90','1340.12']];
 const bytes=values.map(([code,price,previous],i)=>{
   const fields=Array(40).fill('0');
   fields[2]=code.slice(2);fields[3]=price;fields[4]=previous;fields[30]=times[i];
   return 'v_'+code+'="'+fields.join('~')+'";';
 }).join('');
 const day='2026-12-18',receivedAt=Date.parse('2026-12-19T11:00:00+08:00');
 const inject="em.requestQuoteBytes=async(url,opts)=>{if(!opts?.withReceipt)throw Error('receipt-required');return {bytes:Buffer.from("+
   JSON.stringify(bytes)+"),receivedAt:"+receivedAt+"}};\n";
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'index-receipt-'));
 const clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(receivedAt+18000));
 const fixture=await createFixture({count:0,clockFile,serverSource:server.replace(anchor,inject+anchor)});
 t.after(async()=>{await fixture.close();fs.rmSync(dir,{recursive:true,force:true});});
 const {body}=await fixture.request('/api/reference-indexes');
 assert.equal(body.closeDay,day);
 assert.equal(body.items.sh.receivedAt,receivedAt);
 assert.equal(payloadRejection(body),'stale');
 const read=p=>projectReferenceIndexes(p,day,receivedAt+18000);
 const {indexReceiptRows}=await import('../public/nova/reference-index-read.mjs');
 const validRows=p=>Object.keys(indexReceiptRows(p,receivedAt+18000));
 assert.deepEqual(validRows(body),['sh','sz','cyb','kc50']);
 const duplicate=structuredClone(body);
 duplicate.items.other={...duplicate.items.sh,price:123};
 assert.deepEqual(validRows(duplicate),['sz','cyb','kc50']);
 assert.equal(read(duplicate),duplicate);
 assert.deepEqual(validRows({...body,rejected:{sh:'conflicting-values'}}),['sz','cyb','kc50']);
 assert.deepEqual(validRows({...body,missing:['sh']}),['sz','cyb','kc50']);
 const review=read(body);
 assert.equal(review.historicalOnly,true);
 assert.equal(review.canTrade,false);
 assert.equal(review.canNotify,false);
 assert.equal(review.verifiedLive,false);
 assert.equal(review.items.sh.originalTiming.statusAtReceipt,'stale');
 assert.equal(review.items.sh.quoteAt,Date.parse(day+'T16:14:27+08:00'));
 assert.equal(body.items.sh.quoteStatus,'stale');
 assert.ok(!payloadRejection(review),payloadRejection(review));
 for(const patch of [{missing:['cyb']},{status:'denied'},{mock:true},{closeDay:null},{canTrade:true}]){
   const raw={...body,...patch};assert.equal(read(raw),raw);
 }
 for(const patch of [{code:'sz000001'},{tradeDate:'2026-12-17'},{changePct:0},{price:0},
    {sourceConflict:true},{canNotify:true},{verifiedLive:true},{quoteAt:receivedAt+1},
    {quoteAgeMs:5},{retracted:true},{status:'mock'},{freshness:'fresh'}]){
   const raw=structuredClone(body);Object.assign(raw.items.sh,patch);assert.equal(read(raw),raw);
 }
});
