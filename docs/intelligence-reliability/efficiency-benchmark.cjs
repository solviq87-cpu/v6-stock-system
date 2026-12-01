'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2]||'.'),at=Number(process.argv[3]||Date.now()-60000);
const cache=require(path.join(root,'V6_BO/src/strategy/persistent-research-cache'));
const {scanUniverse}=require(path.join(root,'V6_BO/src/strategy/universe-scanner'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'research-cache-bench-'));
const stocks=Array.from({length:16},(_,s)=>({code:String(600000+s),cachedAt:at,origin:'imported',rows:
  Array.from({length:120},(_,i)=>{const price=20+s+i/100;return {date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
    open:price,high:price+1,low:price-1,close:price,volume:1000+i};})}));
const fingerprint=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const samples={};
function time(label,work,count=11){
  const results=[];
  for(let i=0;i<count;i++){
    const cpu=process.cpuUsage(),start=performance.now();
    work(i);
    const delta=process.cpuUsage(cpu);
    results.push({wallMs:performance.now()-start,cpuMs:(delta.user+delta.system)/1000});
  }
  samples[label]=results;
}
function readAll(){return stocks.map(s=>cache.read(temp,s.code,{now:at+500}).stock);}
try{
  for(const stock of stocks)cache.store(temp,stock);
  for(let i=0;i<1500;i++)fs.writeFileSync(path.join(temp,String(610000+i)+'.json'),'{}');
  const coldStart=performance.now(),first=readAll(),coldReadMs=performance.now()-coldStart;
  const scan=()=>scanUniverse({stocks:readAll(),now:at+500,maxAgeMs:86400000});
  const scanHash=fingerprint(scan());
  time('list16',()=>cache.list(temp,{limit:16}));
  time('read16',readAll);
  time('diskScan16',scan);
  const file=path.join(temp,stocks[0].code+'.json');let replacements=0;
  time('replay1',()=>{const ino=fs.statSync(file).ino;cache.store(temp,stocks[0]);replacements+=Number(fs.statSync(file).ino!==ino);});
  time('correct1',i=>cache.store(temp,{...stocks[0],cachedAt:at+i+1,rows:stocks[0].rows.map((bar,j)=>j===100?{...bar,close:bar.close+.01}:bar)}));
  console.log(JSON.stringify({node:process.version,at,stockCount:stocks.length,barsPerStock:120,directoryEntries:1516,
    inputHash:fingerprint(stocks),coldReadMs,adaptedReadHash:fingerprint(first),scanHash,correctedScanHash:fingerprint(scan()),
    replacements,peakRssKiB:process.resourceUsage().maxRSS,samples}));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
