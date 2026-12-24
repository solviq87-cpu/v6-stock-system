'use strict';
// MD14. Feed already decoded Tencent observations into the paging algorithm.
// Only the transport windows are controlled, never a wire or live certification.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),{createRequire}=require('node:module');
const assert=require('node:assert/strict');
const {createMarketSnapshotRuntime}=require('../src/server/market-snapshot-runtime');
const {buildCloseScan}=require('../src/core/close-market-scan');
const hash=v=>createHash('sha256').update(v).digest('hex');

async function verify(dir){
 const day='2026-12-21',file=day+'.json';
 const raw=fs.readFileSync(path.join(process.env.FAYO_DATA_ROOT,'fayo-history',file));
 const archive=JSON.parse(raw),stocks=archive.snapshot.stocks;
 const byCode=new Map(stocks.map(s=>[s.code,s]));
 assert.equal(byCode.size,5574);
 assert.ok(stocks.every(s=>s.quoteSource==='tencent'&&s.quoteAt<=s.receivedAt&&!s.canNotify&&!s.canTrade));
 // Classify freshness at the original publication. Recovery later must
 // still label the snapshot historical and cannot grant trading authority.
 const at=Math.max(...stocks.map(r=>r.receivedAt));
 class ReplayClock extends Date {static now(){return at;}}
 const requests=[],attempts=new Map(),receipts=[];
 function read(url){
  const page=Number(new URL(url).searchParams.get('pn'));
  const n=(attempts.get(page)||0)+1;
  attempts.set(page,n);requests.push(page);
  const start=(page-1)*100;
  let rows=stocks.slice(start,start+100);
  if(page===7)rows=n===1?rows.slice(0,99):stocks.slice(start+1,start+101);
  if(page===24&&n===1)rows=[];
  if(page===44&&n===1)rows=stocks.slice(start-100,start);
  return {data:{total:stocks.length,diff:rows.map(s=>({f12:s.code}))}};
 }
 const entry=require.resolve('../em'),source=fs.readFileSync(entry,'utf8');
 const pager=new Function('require','module','__dirname','read','byCode','Date',source+`
 getPaged=read;
 normalizeStock=row=>({...byCode.get(row.f12)});
 return fetchAllStocksEM;
 `)(createRequire(entry),{exports:{}},dir,read,byCode,ReplayClock);
 const snapshot=path.join(dir,'stocks_snapshot.json');
 let publications=0;
 const options={file:snapshot,publish(){publications++;},fetchRows:()=>pager({
  probeFirst:true,scope:new Set(byCode.keys()),onBatch:(rows,meta)=>receipts.push([meta.page,meta.outcome,rows.length])
 })};
 const runtime=createMarketSnapshotRuntime({...options,now:()=>at});
 const [rows,shared]=await Promise.all([runtime.refresh(),runtime.refresh()]);
 assert.equal(rows,shared);assert.equal(publications,1);
 const repeated=[...attempts].filter(([,n])=>n>1).map(([p])=>p).sort((a,b)=>a-b);
 assert.deepEqual(repeated,[7,24,44]);
 assert.equal(requests.length,59);
 const disk=JSON.parse(fs.readFileSync(snapshot));
 const restarted=createMarketSnapshotRuntime(options);
 assert.equal(restarted.observeRecovery(disk),disk.snapshotVersion);
 assert.equal(restarted.status().status,'historical-snapshot');
 const recovered=new Map(disk.rows.map(s=>[s.code,s]));
 assert.equal(disk.rows.length,stocks.length);assert.equal(recovered.size,stocks.length);
 // Reassemble in the original roster order, never substitute an absent row.
 archive.snapshot.stocks=stocks.map(s=>recovered.get(s.code));
 assert.deepEqual(archive.snapshot.stocks,stocks);
 fs.writeFileSync(path.join(dir,file),JSON.stringify(archive),{mode:0o600});
 const scan=buildCloseScan(dir,process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter),day,Date.now(),null,'2026-12-18');
 console.log(JSON.stringify({day,at,source:'tencent',inputHash:hash(raw),live:false,
  controls:'7 short then shifted, 24 empty, 44 duplicate of 43; offline normalized inputs',
  pages:attempts.size,requests:requests.length,repeated,publications,recovered:recovered.size,
  affected:receipts.filter(([p])=>repeated.includes(p)),state:restarted.status().status,
  snapshot:scan.snapshotId,counts:scan.counts},null,2));
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-page-repair-'));
verify(dir).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
