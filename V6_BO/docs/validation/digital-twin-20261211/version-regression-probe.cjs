'use strict';
// Original DTL72/74. Finite synthetic fixtures; mutations are NONCANDIDATE
// faults in an isolated loaded module, never edits to any original disk file.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),Module=require('node:module'),zlib=require('node:zlib');
const ROOT=path.resolve(__dirname,'../../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const NOW=Date.parse('2026-11-04T15:00:00+08:00'),N=100;
const MODES=['none','scan-range','strategy-loss','notification-omission'];
function replaceOnce(text,from,to){assert.equal(text.split(from).length,2,'fault anchor must occur exactly once');return text.replace(from,to);}
function loaded(relative,fault){
 const file=path.join(ROOT,relative),disk=fs.readFileSync(file,'utf8');let code=disk;
 if(fault==='scan-range')code=replaceOnce(code,'opportunityResearch,barEvidenceAsOf}={}){','opportunityResearch,barEvidenceAsOf}={}){\n stocks=stocks.slice(0,-1); // SYNTHETIC NONCANDIDATE: lose one input before real scanning');
 if(fault==='strategy-loss')code=replaceOnce(code,"hits.length>=c.minHits?'pass':hits.length+unknown.length<c.minHits?'fail':'unknown'","hits.length>=15?'pass':hits.length+unknown.length<15?'fail':'unknown'");
 if(fault==='notification-omission')code=replaceOnce(code,'function send(text, cb, opts) {',"function send(text, cb, opts) {\n if(text==='SIM:DTL74:099')return st.q.length; // SYNTHETIC NONCANDIDATE: omit one send");
 const mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));mod._compile(code,file);
 return {api:mod.exports,identity:{path:relative,diskSha256:sha(disk),loadedSha256:sha(code),syntheticFault:fault,noncandidate:fault!=='none'}};
}
function normal(){
 // Reuse the archived stock object/feed shape. Only this NEW declared normal
 // fixture replaces the concentrated +/-9% last-bar shape; never a real market.
 const {stocksFor}=require('./scan-pressure.cjs'),{stocks}=stocksFor({n:N,direction:'up'});
 for(const stock of stocks){stock.name='明确合成小波动'+stock.symbol;
  stock.bars=stock.bars.map((b,i)=>{const cents=Math.round((10+i*.001)*100),close=cents/100,previous=Math.round((10+(i-1)*.001)*100)/100;return {...b,open:close,close,high:(cents+2)/100,low:(cents-2)/100,volume:1000000,pct:i?(close/previous-1)*100:0};});
  stock.price=stock.close=stock.bars.at(-1).close;stock.pctChange=stock.bars.at(-1).pct;
 }
 return {stocks,now:NOW,maxAgeMs:900000,requireReal:false};
}
function positive(){
 // Same deterministic native-positive-pressure input generator, reduced from
 // 5000 to 100 unique owners. No formal DEFAULTS override or old workload run.
 const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'native-positive-pressure-fixed-plan.json'))),list=[];
 for(let j=0;j<N;j++){
  const code=String(600000+j),rows=[];let previous=10;
  for(let i=0;i<65;i++){
   let close=Math.round((10+i*.1)*100)/100;if(i===40)close=Math.round(previous*1.1*100)/100;if(i===64)close=17.5;
   const volume=i===64?10000000:1000000+i*1000;
   rows.push({date:plan.dates[i],open:previous,high:Math.max(previous,close)+.1,low:Math.min(previous,close)-.1,close,volume,amount:close*volume,amountUnit:'CNY',pct:(close/previous-1)*100});previous=close;
  }
  const preClose=rows.at(-2).close,ticks=[{t:'09:15',price:preClose,volume:500000},{t:'09:20',price:preClose*1.01,volume:700000},{t:'09:25',price:preClose*1.04,volume:2000000}];
  list.push({stock:{code,name:'明确合成压力'+code,price:17.5,floatCap:7e9,amount:rows.at(-1).amount,amountUnit:'CNY',sealAmount:0,limitUpCount:0,breakCount:0,preClose},rows,
   sector:{name:'合成板块',pct:2,ztCount:3},auction:{auctionAmount:ticks.reduce((s,t)=>s+t.price*t.volume,0),auctionPct:4,amountUnit:'CNY'},profitRatio:35,
   lhb:{whale:true,whaleNet:1e7,why:'显式合成压力字段，非真实席位'},aucTicks:{preClose,bars:ticks}});
 }
 return list;
}
function queueCase(api,messages){
 let now=NOW,seq=0,steps=0;const timers=new Map(),attempts=[],receipts=[];
 const later=(fn,ms)=>{assert.ok(Number.isFinite(ms)&&ms>=0);const id=++seq;timers.set(id,{at:now+ms,fn});return id;};
 const queue=api.createQueue((text,done)=>{attempts.push({text,at:now});done(true,'synthetic-memory-sink-not-delivery');},
  {now:()=>now,sleep:(ms,fn)=>later(fn,ms),setTimer:(fn,ms)=>later(fn,ms),clearTimer:id=>timers.delete(id)});
 for(const text of messages)queue.send(text,(ok,info)=>receipts.push({text,ok,info,at:now}),{priority:'P2'});
 const afterBurst=queue.stats();
 while(timers.size){assert.ok(steps++<1000,'bounded queue timer exhausted');const [id,t]=[...timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];timers.delete(id);assert.ok(t.at>=now);now=t.at;t.fn();}
 return {afterBurst,final:queue.stats(),attempts,receipts,timerSteps:steps,elapsedVirtualMs:now-NOW,externalDeliveryConfirmed:false};
}
function observe(caseId,fault='none'){
 assert.ok(MODES.includes(fault));const admissible={normal:['none','scan-range'],strategy:['none','strategy-loss'],notification:['none','notification-omission']};
 assert.ok(admissible[caseId]?.includes(fault),'unrelated fault/case not admissible');
 const fixture=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'version-regression-inputs.json.gz')),{maxOutputLength:5*1024*1024}));
 assert.equal(fixture.classification,'synthetic-fixtures-not-market-observations');assert.equal(fixture.N,N);
 let input=fixture.cases[caseId],output,implementation;const before=sha(JSON.stringify(input));
 if(caseId==='normal'){
  const m=loaded('V6_BO/src/strategy/universe-scanner.js',fault);implementation=m.identity;
  output=require('./scan-pressure.cjs').project(m.api.scanUniverse(input));
 }else if(caseId==='strategy'){
  const m=loaded('V6_BO/myrules.js',fault);implementation=m.identity;assert.equal(m.api.DEFAULTS.minHits,6);
  const r=m.api.scan(input);output={count:r.count,all:r.all.map(x=>({code:x.code,pass:x.pass,verdict:x.verdict,hits:x.hits,known:x.known,unknown:x.unknown,hitList:x.hitList,missList:x.missList})),defaultMinHits:m.api.DEFAULTS.minHits};
 }else{
  const m=loaded('V6_BO/feishuq.js',fault);implementation=m.identity;output=queueCase(m.api,input);
 }
 assert.equal(sha(fs.readFileSync(path.join(ROOT,implementation.path))),implementation.diskSha256,'original disk source changed');
 assert.equal(sha(JSON.stringify(input)),before,'frozen synthetic inputs mutated');
 const report={schemaVersion:1,caseId,classification:'synthetic-isolated-version-regression-noncandidate-fault',fault,
  inputFingerprint:sha(JSON.stringify(input)),originalInputs:N,implementation,output,canTrade:false,canNotify:false,production:false};
 if(process.env.DTL_PROBE_RESULTS){const root=process.env.DTL_PROBE_RESULTS;assert.ok(path.isAbsolute(root));fs.writeFileSync(path.join(root,caseId+'-'+fault+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});}
 return report;
}
module.exports={observe,N};
if(require.main===module){
 assert.deepEqual(process.argv.slice(2),['--prepare-fixtures']);
 const cases={normal:normal(),strategy:positive(),notification:Array.from({length:N},(_,i)=>'SIM:DTL74:'+String(i).padStart(3,'0'))};
 for(const s of cases.normal.stocks)for(let i=0;i<s.bars.length;i++){
  const b=s.bars[i];assert.ok(b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.low>0);
  if(i)assert.ok(Math.abs(b.pct-(b.close/s.bars[i-1].close-1)*100)<1e-12);
 }
 assert.ok(cases.normal.stocks.every(s=>s.bars.every(b=>Math.abs(b.pct)<.2)));
 const body=Buffer.from(JSON.stringify({schemaVersion:1,classification:'synthetic-fixtures-not-market-observations',N,cases})+'\n');
 fs.writeFileSync(path.join(__dirname,'version-regression-inputs.json.gz'),zlib.gzipSync(body,{mtime:0}),{flag:'wx'});
 console.log(JSON.stringify({preparedOnly:true,businessCalls:0,bytes:body.length,rawSha256:sha(body),inputFingerprints:Object.fromEntries(Object.entries(cases).map(([k,v])=>[k,sha(JSON.stringify(v))]))}));
}
