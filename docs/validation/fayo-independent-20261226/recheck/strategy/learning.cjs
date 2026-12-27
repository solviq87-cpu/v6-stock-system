'use strict';
// Run against fresh localhost owner sandbox. Uses native HTTP handlers and previously received source bytes only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),z=require('node:zlib'),http=require('node:http'),net=require('node:net'),os=require('node:os'),{spawn}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-learning-'));
const source=process.cwd(),out=process.argv[2];
const req=require('node:module').createRequire(path.join(source,'server.js'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const raw=fs.readFileSync(path.join(process.env.FAYO_PRIVATE,'exchange.json.gz'));
const data=JSON.parse(z.gunzipSync(raw)),dates=data.series.map(r=>r.date);
const result={exchangeSHA256:sha(raw),coverage:{},raw:{},breadth:req('./src/core/market-regime').projectIndexBreadthDivergence(data.series)};
const owner=crypto.randomBytes(32).toString('hex');
let server,port,log='';
const request=(name,api='/api/learn-status',body)=>new Promise((resolve,reject)=>{
 const q=body===undefined?'':JSON.stringify(body);
 const request=http.request({hostname:'127.0.0.1',port,path:api,method:body?'POST':'GET',headers:{Authorization:'Bearer '+owner,...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(q)}:{})},timeout:25000},res=>{
   let all='';res.on('data',b=>all+=b);res.on('end',()=>{try{
    assert(!all.includes(owner));
    const r={api,method:body?'POST':'GET',requestSha256:sha(q),status:res.statusCode,cache:res.headers['cache-control'],responseSha256:sha(all),response:JSON.parse(all)};
    if(name)result.raw[name]=r;resolve(r);
   }catch(e){reject(e);}});
 });
 request.on('error',reject);request.on('timeout',()=>request.destroy(new Error('Local HTTP timeout')));request.end(q);
});
const stop=async()=>{if(server&&server.exitCode===null&&server.signalCode===null){const done=new Promise(r=>server.once('exit',r));server.kill('SIGKILL');await done;}};
async function start(){
 port=await freePort();server=spawn(process.execPath,['--require',path.join(tmp,'offline.cjs'),'server.js'],{cwd:tmp,env:{PORT:String(port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',HOME:tmp,TZ:'Asia/Shanghai',PATH:process.env.PATH,LANG:'C.UTF-8',TMPDIR:tmp},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<200;i++){
  if(server.exitCode!==null)throw Error('isolated sandbox exited');
  try{if((await request(null)).response.ok)return;}catch{}await pause(40);
 }
 throw Error('Owner sandbox failed to start');
}
const save=(f,obj)=>fs.writeFileSync(path.join(tmp,f),JSON.stringify(obj));
const rowsFor=code=>data.rows.filter(r=>r[0]===code).map(([code,date,name,pre,open,high,low,close,pct,volume,amount,knownAt])=>({code,date,name,prevClose:pre/100,open:open/100,high:high/100,low:low/100,close:close/100,pct:pct/100,volume,amount,knownAt,firstObservedAt:knownAt,complete:true,priceBasis:'unadjusted'}));
const snapshot=()=>{const b=fs.readFileSync(path.join(tmp,'stats.json'));return {sha256:sha(b),rows:JSON.parse(b).signals};};
(async()=>{
 try{
  for(const p of ['src','scripts','strategies','public','config','package.json'])fs.cpSync(path.join(source,p),path.join(tmp,p),{recursive:true});
  for(const f of fs.readdirSync(source))if(f.endsWith('.js'))fs.copyFileSync(path.join(source,f),path.join(tmp,f));
  const salt=crypto.randomBytes(16).toString('hex');
  save('access.json',{salt,hash:crypto.scryptSync(crypto.randomBytes(24),salt,32).toString('hex'),devices:{[sha(owner)]:{role:'edit',ts:Date.now()}}});
  fs.writeFileSync(path.join(tmp,'offline.cjs'),`const deny=()=>{require('node:fs').appendFileSync('denied','blocked\\n');throw Error('network disabled')};
for(const n of ['node:http','node:https'])require(n).get=require(n).request=deny;
global.fetch=deny;require('node:net').Socket.prototype.connect=deny;require('node:dgram').createSocket=deny;`);
  fs.mkdirSync(path.join(tmp,'.kline_cache'));const usable=[];
  for(const code of data.learnCodes){
   const rows=rowsFor(code);
   const gap=rows.length!==60||rows.some((r,i)=>r.date!==dates[i]);
   const invalid=rows.filter(r=>!(r.volume>0&&r.low>0&&r.prevClose>0&&r.low<=Math.min(r.open,r.close)&&r.high>=Math.max(r.open,r.close))||/ST|退/i.test(r.name)).map(r=>r.date);
   const event=rows.filter((r,i)=>i>0&&r.prevClose!==rows[i-1].close).map(r=>r.date);
   const include=!gap&&!invalid.length&&!event.length;
   result.coverage[code]={gap,invalid,event,include};
   if(include){
    const k={code,name:rows.at(-1).name,src:'SZSE',adjust:'unadjusted',receivedAt:Math.max(...rows.map(r=>r.knownAt)),rows};
    save('.kline_cache/'+code+'.json',k);usable.push(k);
   }
  }
  assert(usable.length>=50);
  await start();await request('empty');
  const first=await request('seed',undefined,{seed:true});assert(first.response.seeded.added>0);
  const a=snapshot();
  const second=await request('repeat',undefined,{seed:true});assert.equal(second.response.seeded.added,0);
  await request('read');const b=snapshot();assert.deepEqual(b,a);
  const stocks=usable.filter(k=>data.learnCodes.slice(0,24).includes(k.code)).map(k=>({symbol:k.code,name:k.name,bars:k.rows,feed:{source:'imported',timestamp:k.receivedAt},priceBasis:'unadjusted'}));
  const payload={stocks,priceBasis:'unadjusted',tradingDates:dates};
  for(const name of ['scan','ledger'])await request(name,'/api/research/'+name,payload);
  await request('strict','/api/research/ledger',{...payload,strictHistoricalStatus:true,strictLedgerEvidence:true});
  await request('factors','/api/research/public-factors',{schemaVersion:1,asOf:dates.at(-1),observedAt:Math.max(...stocks.map(s=>s.feed.timestamp)),tradingDates:dates,stocks:stocks.map(s=>({...s,factorMetadata:{source:'SZSE',datasetVersion:'2026-12-26',priceAdjustment:'unadjusted',volumeAdjustment:'unadjusted',volumeUnit:'shares',amountUnit:'CNY'}}))});
  await request('probe','/api/research/learning-runtime',{probeModel:true});
  await request('attribution','/api/reference-strategy-stats');
  await stop();await start();await request('restarted');const c=snapshot();
  result.stored={seedSHA:a.sha256,repeatSHA:b.sha256,restartSHA:c.sha256,rows:a.rows};
  assert.deepEqual(c.rows,a.rows);
  result.deniedAttempts=fs.existsSync(path.join(tmp,'denied'))?fs.readFileSync(path.join(tmp,'denied'),'utf8').trim().split('\n').length:0;
  console.log('usable',usable.length,'seed',a.rows.length,'blocked',result.deniedAttempts);
  for(const [name,r] of Object.entries(result.raw))console.log(name,r.status,r.response.ok,r.response.error||'',r.response.status?.counts?.backtest);
  fs.writeFileSync(out,z.gzipSync(JSON.stringify(result)));
 } finally {await stop();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
