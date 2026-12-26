'use strict';
// Run inside V6_BO. Original shared governor, one provider per query. No sends or active sessions.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {requestResearchBytes}=require(path.resolve('src/core/research-curl-bytes.js'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const [from,dest,mode]=process.argv.slice(2);
const src=JSON.parse(fs.readFileSync(from));
const last='2026-12-25';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const intraday=mode==='minutes';
const refine=mode==='refine';
const pool=refine?['002088']:intraday?src.comparison.disagreement:src.extremes.map(x=>x.symbol);
const names=[...new Set(pool)];
if(mode==='probe')names.length=1;
(async()=>{
 let started=0;
 for(const code of names){
  assert.match(code,/^00\d{4}$/);
  const symbol='sz'+code;
  const scale=refine?15:intraday?5:30;
  const url='https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?'+new URLSearchParams({symbol,scale:String(scale),ma:'no',datalen:refine?'640':intraday?'48':'480'});
  let file=path.join(dest,code+'-'+scale+'.json'),receipt=file+'.receipt';
  if(fs.existsSync(receipt)){
   const prior=JSON.parse(fs.readFileSync(receipt));
   assert(prior.url===url);
   if(prior.http===503 && !fs.existsSync(file)){
    assert(Date.now()-prior.failedAt>=60000);
    file=path.join(dest,code+'-'+scale+'-retry.json');receipt=file+'.receipt';
   }
  }
  if(fs.existsSync(receipt)){
   const m=JSON.parse(fs.readFileSync(receipt));
   assert(m.url===url&&m.status===200&&sha(fs.readFileSync(file))===m.sha256);
   continue;
  }
  assert(!fs.existsSync(file));
  if(started++)await sleep(12000);
  const meta={code,scale,url,request:Date.now()};
  try{
   const result=await requestResearchBytes(url);
   assert.equal(result.status,200);
   Object.assign(meta,{receivedAt:Date.now(),status:result.status,bytes:result.raw.length,sha256:sha(result.raw)});
   fs.writeFileSync(file,result.raw,{mode:0o600,flag:'wx'});
   const json=JSON.parse(result.raw.toString('utf8')),r=json.result;
   assert.equal(r?.status?.code,0);
   const a=r.data;
   assert(Array.isArray(a)&&a.length&&a.length<=(refine?640:intraday?48:480));
   assert(a.every(x=>/^2026-\d\d-\d\d \d\d:\d\d:00$/.test(x.day)&&x.day.slice(0,10)<=last));
   Object.assign(meta,{startDay:a[0].day,endDay:a.at(-1).day,rows:a.length});
   console.log(code,meta.rows,meta.startDay,meta.endDay);
  }catch(e){meta.failedAt=Date.now();meta.error=e.code||e.name;meta.http=e.status||e.response?.status;throw e;}
  finally{fs.writeFileSync(receipt,JSON.stringify(meta,null,1)+'\n',{mode:0o600,flag:'wx'});}
 }
})().catch(e=>{console.error(e.code||e.name,e?.status??e?.response?.status??null);process.exitCode=1;});
