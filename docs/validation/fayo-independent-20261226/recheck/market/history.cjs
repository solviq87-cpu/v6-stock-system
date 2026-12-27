'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO'), dir=path.resolve(process.argv[3]);
process.env.V6_MARKET_REQUEST_STATE_DIR=path.resolve(dir,'public-state');
const {fetchPublicStockHistory}=require(root+'/src/core/public-stock-history.js');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
(async()=>{
 const rows=[];
 for(const symbol of ['002771','603324','603030']){
  const name=dir+'/frozen-'+symbol+'.json';
  if(!fs.existsSync(name)){
   if(rows.length)await new Promise(done=>setTimeout(done,18000));
   const data=await fetchPublicStockHistory({symbol,provider:'tencent',historyDays:50});
   fs.writeFileSync(name,JSON.stringify(data),{flag:'wx',mode:0o600});
  }
  const raw=fs.readFileSync(name),result=JSON.parse(raw);
  assert.equal(result.stock.symbol,symbol);
  rows.push({symbol,hash:hash(raw),status:result.status,bars:result.stock.bars?.length||0,adjust:result.priceBasis,first:result.stock.bars?.[0]?.date,
    last:result.stock.bars?.at(-1)?.date,source:result.provider,retrievedAt:result.retrievedAt,rawHash:result.rawHash,request:result.provenance?.requestUrl,errors:result.attempts?.filter(x=>x.status==='failed').map(x=>x.code)});
  if(result.provider!=='tencent')break;
 }
 console.log(JSON.stringify({moduleSha:hash(fs.readFileSync(root+'/src/core/public-stock-history.js')),rows},null,2));
})();
