'use strict';
// #168 FD187/205. Launch from V6_BO inside an isolated loopback-only
// namespace. This seeds the existing studio fixture, never a production
// store. No endpoint or scoring function is replaced.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
assert.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo']);
const {createOpenFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const now=Date.parse('2026-11-16T14:00:00+08:00'),day='2026-11-16';
const sha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const original=fs.readFileSync('server.js','utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
assert.equal(original.split(anchor).length,2);
const out=process.argv[2]?path.resolve(process.argv[2]):fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fayo-pool-arrays-'));
fs.mkdirSync(out,{recursive:true,mode:0o700});
assert.equal(fs.readdirSync(out).length,0,'output directory must be empty');
console.log('output',out);
const hash=body=>crypto.createHash('sha256').update(body).digest('hex');
async function run(key){
 const quant=key==='quant',endpoint=quant?'quant-picks':'auction-resonance';
 const input=Array.from({length:62},(_,i)=>{
  const code=String(600000+i),pct=4-(i%3),price=10+pct/10;
  const stock={code,name:'隔离测试'+i,profitRatio:0.8,price,pct,preClose:10,tradeDate:day,quoteAt:now-1000,receivedAt:now-500,
    volume:100000,volumeUnit:'lots',quoteSource:'tencent',priceBasis:'unadjusted',turnover:6,
    floatCap:40e8,mktcap:[49,200,500][i%3]*1e8};
  if(quant||i>=16)return {stock};
  const quoteAt=Date.parse(day+'T09:28:41+08:00')+i*100;
  const receivedAt=Date.parse(day+'T09:28:54+08:00');
  const opening={code,price:10.2+i/100,pct:2+i/10,amount:4.5e6+i*10000,
    quoteSource:'tencent',quoteAt,receivedAt,tradeDate:day,priceBasis:'unadjusted'};
  return {stock,auction:{code,auctionEvidenceKind:'provider-opening-field-before-continuous',
    price:opening.price,auctionPct:opening.pct,auctionAmount:opening.amount,quoteAt,receivedAt,
    quoteSource:'tencent',score:33-i,fourteenAuctionEvidence:opening}};
 });
 const published=hash(JSON.stringify(input.map(row=>row.stock)));
 const serverSource=original.replace(anchor,anchor+`
 S.stocksAt=Date.now()-500;S.stocksVersion='${published}';
 S.ztDay='20261116';S.ztDayProbed=true;
 S.sectors=${quant}?S.stocks.map((s,i)=>({name:'隔离行业'+i,leaderCode:s.code,pct:1})):[];
 S.mainline={sourceDay:S.ztDay,items:S.sectors.map(x=>({sector:x.name}))};
 exchangeRoster.forDay=day=>({day,codes:new Set(S.stocks.map(s=>s.code)),sha256:'b'.repeat(64),receivedAt:S.stocksAt});
 {
  const originalInputs=${JSON.stringify(input)};
  for(const [i,q] of S.stocks.entries()){
   Object.assign(q,originalInputs[i].stock);
   const k=S.klines.get(q.code);
   const rows=k.rows.map((r,j)=>({...r,pct:j===k.rows.length-1?q.pct:0,close:j===k.rows.length-1?q.price:10}));
   klineSet(q.code,{...k,rows,adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,src:'tx'});
  }
  if(!${quant})S.auction={date:'20261116',phase:3,time:'09:28:54',signalObservedAt:Date.parse('2026-11-16T09:28:54+08:00'),
    publishedAt:Date.parse('2026-11-16T09:30:48+08:00'),coverageScope:'same-session-provider-opening-fields',
    strong:originalInputs.slice(0,16).map(row=>row.auction)};
 }
 `);
 let f;
 try{
  f=await createOpenFixture({count:input.length,serverSource,barEndAtLatestSession:true});
  const route='/api/'+endpoint+'?board=all&max=50';
  const denied=await f.request(route,'POST',{},f.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body?.items,undefined);
  const first=await f.request(route,'POST',{}),d=first.body;
  console.log(key,first.status,d.status,d.count,d.items?.length,d.items?.[0]?.code,d.note?.slice(0,100));
  assert.equal(first.status,200);assert.equal(d.stockSnapshotVersion,published);
  const codes=new Set(d.items.map(row=>row.code));assert.equal(codes.size,d.items.length);
  for(const row of d.items){
   const q=input.find(t=>t.stock.code===row.code);
   for(const field of ['price','pct','quoteAt','receivedAt','quoteSource'])assert.equal(row[field],q.stock[field],row.code+' '+field);
   if(quant)assert.ok(row.hitIds?.length);
   else {
    const r=q.auction.fourteenAuctionEvidence;
    assert.deepEqual(row.openingEvidence,{code:r.code,price:r.price,amount:r.amount,source:r.quoteSource,quoteAt:r.quoteAt,receivedAt:r.receivedAt});
   }
  }
  const payload={sha,now,key,endpoint,fixture:true,sourceHash:hash(original),input,
   api:d,retiredRoleHTTP:denied.status};
  assert.ok(!JSON.stringify(payload).includes(f.token)&&!JSON.stringify(payload).includes(f.viewerToken));
  fs.writeFileSync(path.join(out,key+'-input.json'),JSON.stringify(payload,null,1)+'\n');
  assert.equal(d.items.length,quant?50:16);
  const status=cp.spawnSync('python3',[path.join(__dirname,'pool_arrays.py'),out,key],{
    input:JSON.stringify({base:'http://127.0.0.1:'+f.port,owner:f.token}),stdio:['pipe','inherit','inherit'],timeout:130000});
  assert.equal(status.status,0,status.error?.message);
 }finally{await f?.close()}
}
(async()=>{for(const key of ['auction','quant'])await run(key)})().catch(e=>{console.error(e.message);process.exitCode=1;});
