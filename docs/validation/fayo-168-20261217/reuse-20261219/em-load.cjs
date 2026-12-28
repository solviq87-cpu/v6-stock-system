'use strict';
// node em-load.cjs [repository root] [repetitions] > em-load.json
// Offline only. Exercise production em.js with the repository's injected
// HTTPS, deterministic clock and actual market-request-governor.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {createRequire}=require('node:module'), {execFileSync}=require('node:child_process');
const os=require('node:os'), crypto=require('node:crypto');
const repo=path.resolve(process.argv[2]||execFileSync('git',['-C',__dirname,'rev-parse','--show-toplevel'],{encoding:'utf8'}).trim());
const reps=Number(process.argv[3]||9);
assert.ok(Number.isSafeInteger(reps)&&reps>0&&reps<=100);
const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trimEnd();
const base='ac685781c4f1c67c087f2943fe204d590b40b07f';
const file=n=>path.join(repo,'V6_BO',n);
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const intermediate='3c949197cfbdcb76255617f95a01ee3d6e798ddb';
const epochs=['baseline','intermediate','candidate'];
const raw=fs.readFileSync(file('tests/em-request-budget.test.js'),'utf8');
const local=createRequire(file('tests/em-request-budget.test.js'));
const prefix=raw.slice(0,raw.indexOf('const rejected = promise')).replace("const source = fs.readFileSync(require.resolve('../em'), 'utf8');",'');
assert.ok(prefix.includes('function fixture(')&&!prefix.includes("test('"));
const readEm=rev=>execFileSync('git',['-C',repo,'show',rev+':V6_BO/em.js'],{encoding:'utf8'});
const sources={baseline:readEm(base),intermediate:readEm(intermediate),candidate:fs.readFileSync(file('em.js'),'utf8')};
for(const name of ['market-request-governor','kline-source-continuity','a-share-calendar'])
 assert.equal(git('show',base+':V6_BO/src/core/'+name+'.js'),fs.readFileSync(file('src/core/'+name+'.js'),'utf8').trimEnd());
const noSockets=()=>{throw Error('network disabled');};
globalThis.fetch=require('node:net').Socket.prototype.connect=noSockets;
const loaders=Object.fromEntries(epochs.map(key=>[key,new Function('source','require',prefix+'\nreturn {fixture,epoch};')(sources[key],local)]));
const dates=['05','06','09','10','11','12'].map(d=>'2026-11-'+d);
const code=i=>String(i+1).padStart(6,'0');
const price=s=>Number((10+Number(s)/100).toFixed(2));
const providers={em:'https://push2his.eastmoney.com',tx:'https://web.ifzq.gtimg.cn',ths:'https://d.10jqka.com.cn'};
const provider=u=>Object.keys(providers).find(k=>u.startsWith(providers[k]));
function payload(url,mode){
 const type=provider(url),p=new URL(url).searchParams;
 assert.ok(type,url);
 if(mode==='blocked')return {status:429,headers:{'retry-after':'120'}};
 if(type==='em'){
  const stock=p.get('secid').slice(2),close=price(stock);
  const bars=dates.map(d=>[d,10,close,13,9,100,100000,2,0,0,1].join(','));
  const klines=mode==='broken'||mode==='third'||mode==='none'?[]:mode==='old'?bars.slice(0,-1):bars;
  return {body:JSON.stringify({data:{code:mode==='wrong'?'999999':mode==='legacy'?undefined:stock,klines}})};
 }
 if(mode==='none')return {body:'{}'};
 if(type==='tx'){
  const key=p.get('param').split(',')[0],stock=key.slice(2),close=price(stock);
  const qfqday=dates.map(d=>[d,'10',String(close),'13','9','100']);
  if(mode==='third')qfqday.pop();
  return {body:JSON.stringify({data:{[key]:{qfqday}}})};
 }
 const stock=url.match(/hs_(\d{6})/)[1],close=price(stock);
 const series=dates.map(d=>[d.replaceAll('-',''),10,13,9,close,10000,100000,1].join(',')).join(';');
 return {body:'quotebridge_v6_line_hs_'+stock+'_01_last('+JSON.stringify({data:series})+')'};
}
const elapsedMs=begin=>Number((Number(process.hrtime.bigint()-begin)/1e6).toFixed(4));
const cpuMs=start=>{const u=process.cpuUsage(start);return (u.user+u.system)/1000;};
const quant=(list,p)=>[...list].sort((a,b)=>a-b)[Math.ceil(list.length*p)-1]??null;
const dist=a=>({min:Math.min(...a),p50:quant(a,0.5),p95:quant(a,0.95),max:Math.max(...a)});
const counts=starts=>Object.fromEntries(Object.keys(providers).map(k=>[k,starts.filter(r=>provider(r.url)===k).length]));
async function trip(h){
 for(let i=0;i<3;i++){
  const job=h.api.fetchKline(code(i),6);await h.advance(1100);
  assert.equal((await job).src,'tx');
 }
 assert.equal(h.api.emKlineDown(),true);
 const n=h.starts.length;
 assert.equal(n,6);
 await h.advance(300000);
 assert.equal(h.starts.length,n);
 assert.equal(h.api.emKlineDown(),false);
}
async function run(key,{mode,n,shape='burst',half=true}){
 let phase=half?'broken':mode;
 const h=loaders[key].fixture({respond:url=>payload(url,phase)});
 if(half)await trip(h);
 phase=mode;
 const starts=h.starts.length,at=h.now(),ends=[],symbols=Array.from({length:n},(_,i)=>code(shape==='same'?0:i));
 const before=Object.fromEntries(Object.entries(providers).map(([k,u])=>[k,h.governor.measure(u).queueRejected]));
 const begin=process.hrtime.bigint(),cpu=process.cpuUsage();
 let rows,completed=false;
 const gate=shape==='pool20'?h.api.pool(symbols,async s=>{
   const r=await h.api.fetchKline(s,6);ends.push(h.now()-at);return r;
 },20):shape==='bulk10'?h.api.fetchKlineBulk(symbols,6,10).then(b=>{
   ends.push(h.now()-at);return symbols.map(s=>b.map.get(s));
 }):Promise.all(symbols.map(s=>h.api.fetchKline(s,6).then(r=>{ends.push(h.now()-at);return r;},e=>{
   ends.push(h.now()-at);return {issue:e.code||'unknown'};
 })));
 gate.then(()=>{completed=true;},()=>{completed=true;});
 const probing=!!h.api.backoffStats().emKlineProbing;
 // End on the actual completion event, not on the end of the advance budget.
 for(let i=0;i<300&&!completed;i++)await h.advance(i?1000:0);
 assert.equal(completed,true,'unsettled');
 rows=await gate;
 const runtime={wallMs:elapsedMs(begin),cpuMs:cpuMs(cpu)};
 const requests=h.starts.slice(starts);
 const result={em:0,tx:0,ths:0,missing:0,legacy:0,incorrect:0,restricted:0};
 for(const [i,r] of rows.entries()){
  if(r?.issue==='MARKET_RESTRICTED'){result.restricted++;continue;}
  if(!r){result.missing++;continue;}
  if(r.src==='em'&&r.code===undefined&&mode==='legacy'){result.legacy++;continue;}
  const valid=r.code===symbols[i]&&r.coverage?.complete===true&&r.frequency==='1d'&&r.rows.length===6&&
   r.rows.every((bar,j)=>bar.date===dates[j]&&bar.close===price(symbols[i]))&&
   (r.src==='em'? !r.fallback : r.fallback===true)&&
   r.amountMethod===(r.src==='tx'?'close-times-volume-estimate':'reported');
  if(valid)result[r.src]++;else result.incorrect++;
 }
 assert.equal(result.incorrect,0,JSON.stringify({key,n,mode,shape,result,example:rows[0]}));
 if(shape==='same'){assert.equal(rows.every(r=>r===rows[0]),true);assert.equal(requests.length,2);}
 assert.equal(h.api.inflightSize(),0);
 assert.ok(!h.api.backoffStats().emKlineProbing);
 const queueRejected=Object.fromEntries(Object.entries(providers).map(([k,u])=>[k,h.governor.measure(u).queueRejected-before[k]]));
 for(const k of Object.keys(providers)){
  const a=requests.filter(r=>provider(r.url)===k);
  assert.ok(a.every((r,i)=>!i||r.at-a[i-1].at>=1000));
 }
 return {runtime,observed:{physical:counts(requests),total:requests.length,queueRejected,logical:n,unique:new Set(symbols).size,result,
   virtualFinishMs:dist(ends),initialProbe:probing,breakerDown:h.api.emKlineDown(),downLeftMs:h.api.backoffStats().emKlineDownLeft}};
}
async function age(key,delay){
 const {fixture,epoch}=loaders[key];
 const h=fixture();
 let pages=0,primary;
 const denied=Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});
 h.inject(async()=>{
  if(++pages===1)return {data:{total:2,diff:[{f12:'000001',f2:10,f3:0,f124:epoch/1000}]}};
  h.stall(delay);throw denied;
 });
 const result=await h.marketRound(async()=>[],{onPrimary:rows=>{primary=rows}});
 const row=result[0];
 assert.equal(pages,2);assert.equal(row.quoteAt,epoch);assert.equal(primary[0].receivedAt,epoch);
 if(delay>15000){assert.equal(row.canNotify,false);assert.equal(row.canTrade,false);}
 return {delay,quoteAt:row.quoteAt,receivedAt:row.receivedAt,status:row.quoteFreshness,
   canNotify:row.canNotify??null,canTrade:row.canTrade??null};
}
async function sweep(key){
 const machine=loaders[key];
 const h=machine.fixture({respond:url=>{
  const page=Number(new URL(url).searchParams.get('pn'));
  return {body:JSON.stringify({rc:0,data:{total:6000,diff:Array.from({length:100},(_,j)=>({
    f12:code((page-1)*100+j),f13:0,f14:'offline',f2:10,f3:0,f5:100,f6:100000,f124:h.now()/1000
  }))}})};
 }});
 const begin=process.hrtime.bigint(),cpu=process.cpuUsage();
 let end=0;
 const job=h.api.fetchAllStocksEM().then(rows=>{end=h.now();return rows;});
 await h.advance(65000);const rows=await job;
 const runtime={wallMs:elapsedMs(begin),cpuMs:cpuMs(cpu)};
 const observed={calls:h.starts.length,total:rows.length,unique:new Set(rows.map(r=>r.code)).size,
  virtualElapsedMs:end-machine.epoch,ageMs:dist(rows.map(r=>end-r.quoteAt)),
  fresh:rows.filter(r=>r.quoteFreshness==='recent-unverified').length,
  stale:rows.filter(r=>r.quoteFreshness==='stale').length,
  stalePermitted:rows.filter(r=>end-r.quoteAt>15000&&(r.canTrade||r.canNotify)).length};
 assert.equal(observed.unique,6000);assert.equal(observed.calls,60);
 assert.equal(observed.stalePermitted,0);
 assert.ok(rows.every(r=>r.quoteAt===r.receivedAt));
 return {runtime,observed};
}
const cases=[];
for(const n of [1,8,32,128]){
 for(const mode of ['broken','healthy'])cases.push({mode,n});
 cases.push({mode:'broken',shape:'same',n});
}
for(const mode of ['broken','healthy'])cases.push({mode,n:128,shape:'bulk10'});
cases.push({mode:'broken',n:128,shape:'pool20'});
for(const mode of ['third','wrong','old','legacy','blocked','none'])cases.push({mode,n:8});
cases.push({mode:'healthy',n:128,half:false});
cases.push({mode:'healthy',shape:'sweep',n:6000,half:false});
async function localRejection(key,pressure){
 let phase='broken';
 const h=loaders[key].fixture({respond:url=>payload(url,phase)});
 await trip(h);phase='healthy';
 const target=providers.em+'/same-family';
 const old=h.starts.length;
 const busy=Promise.allSettled(Array.from({length:pressure},()=>h.governor.run(target,async()=>{})));
 const requests=Array.from({length:8},(_,i)=>h.api.fetchKline(code(i),6));
 await h.advance(pressure>100?1:30001);
 const rejectedAt=h.governor.measure(target).queueRejected;
 const downAtReject=h.api.backoffStats().emKlineDownLeft;
 assert.equal(counts(h.starts.slice(old)).em,0);
 await h.advance(42000);await busy;
 const rows=await Promise.all(requests);
 const next=h.api.fetchKline('000009',6);
 await h.advance(1100);
 const final=await next;
 const requestsAfterTrip=counts(h.starts.slice(old));
 if(key==='candidate'){
  assert.equal(downAtReject,0);
  assert.equal(final.src,'em');assert.equal(final.code,'000009');
  assert.equal(requestsAfterTrip.em,1);
 }
 assert.ok(rows.every((r,i)=>r?.src==='tx'&&r.code===code(i)&&r.coverage.complete));
 assert.equal(h.api.inflightSize(),0);
 return {pressure,rejectedAt,downAtReject,txComplete:rows.length,next:final.src,requestsAfterTrip};
}
(async()=>{
 const output={scope:'offline simulated provider responses, no network, no trading or notification receipt',
  base,intermediate,head:git('rev-parse','HEAD'),emSHA256:Object.fromEntries(epochs.map(k=>[k,hash(sources[k])])),
  quoteHelperSHA256:hash(fs.readFileSync(file('src/core/quote-observation-view.js'))),
  fixtureSHA256:hash(raw),node:process.version,platform:process.platform,arch:process.arch,cpus:os.availableParallelism(),
  reps,clock:'virtual ms, epoch 2026-11-13 10:00:00 +08:00',cases:[],publication:{},localRejection:{}};
 for(const k of epochs)output.publication[k]=await Promise.all([14999,15000,15001,30000].map(d=>age(k,d)));
 for(const k of epochs)output.localRejection[k]=await Promise.all([30,101].map(p=>localRejection(k,p)));
 for(const c of cases){
  const record={...c,shape:c.shape||'burst',half:c.half!==false};
  for(let i=-1;i<reps;i++)for(let j=0;j<epochs.length;j++){
   const key=epochs[(i+j+epochs.length)%epochs.length];
   const {runtime,observed}=c.shape==='sweep'?await sweep(key):await run(key,c);
   if(i<0){record[key]={...observed,measurements:[]};continue;}
   const {measurements,...prior}=record[key];
   assert.deepEqual(observed,prior);
   measurements.push(runtime);
  }
  for(const key of epochs)for(const f of ['wallMs','cpuMs'])record[key][f]=dist(record[key].measurements.map(m=>m[f]));
  output.cases.push(record);
  process.stderr.write(c.mode+' '+record.shape+' '+record.n+' done\n');
 }
 process.stdout.write(JSON.stringify(output,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
