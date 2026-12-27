'use strict';
// One authorized manual request pair, low frequency and no paid key. Reuse archived replies offline.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const [repo,dir]=process.argv.slice(2).map(x=>path.resolve(x)),src=repo+'/V6_BO/src/';
process.env.V6_MARKET_REQUEST_STATE_DIR=dir+'/public-state';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const {requestResearchBytes}=require(src+'core/research-curl-bytes.js');
const {openingPrint}=require(src+'research/auction-display.js');
const code=process.argv[5]||'688001',id='sh'+code,day='2026-12-25';
assert(['688001','688002','600000','688981'].includes(code));
const targets=['https://stock.gtimg.cn/data/index.php?appn=detail&action=data&c='+id+'&p=0',
 'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+id];
const action=process.argv[4],base=dir+'/opening-'+code;
(async()=>{
 if(action==='capture'){
  const log=base+'-capture.json';
  assert(!fs.existsSync(log));const replies=[];
  fs.writeFileSync(log,'[]',{flag:'wx',mode:0o600});
  for(const [i,url] of targets.entries()){
   if(i)await new Promise(done=>setTimeout(done,15000));
   const record={url,at:Date.now()};
   try{
    const res=await requestResearchBytes(url,{timeoutMs:4500,processTimeoutMs:5500,maxBytes:256*1024});
    record.receivedAt=Date.now();record.status=res.status;record.bytes=res.raw.length;record.sha256=sha(res.raw);
    fs.writeFileSync(base+'-'+i+'.bin',res.raw,{flag:'wx',mode:0o600});
   }catch(e){
    record.failedAt=Date.now();record.error=e.code??e.name;
    record.status=e.status??e.statusCode??null;record.reason=String(e.message).replace(/https?:\/\/[^\s]+/g,'[endpoint]').slice(0,130);
   }
   replies.push(record);fs.writeFileSync(log,JSON.stringify(replies,null,2));
   if([403,429].includes(record.status))break;
  }
 }
 const attempts=JSON.parse(fs.readFileSync(base+'-capture.json'));
 const result={code,day,attempts,readerSha:sha(fs.readFileSync(src+'research/auction-display.js')),matched:null};
 if(attempts.length===2&&attempts.every(x=>x.sha256)){
  const [text,minute]=attempts.map((x,i)=>{
   const bytes=fs.readFileSync(base+'-'+i+'.bin');assert.equal(sha(bytes),x.sha256);assert.equal(x.url,targets[i]);return bytes.toString('utf8');
  });
  let payload;
  try{payload=JSON.parse(minute)}catch{}
  result.matched=openingPrint(code,day,text,payload,Math.max(...attempts.map(x=>x.receivedAt)));
  result.minuteDay=payload?.data?.[id]?.data?.date??null;
  result.firstTrade=text.match(/^\s*v_detail_data_sh\d{6}=\[0,"(\d+\/[0-9:./+\-]+[A-Z])\|/)?.[1]??null;
 }
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1});
