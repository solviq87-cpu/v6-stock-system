'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO'),folder=path.resolve(process.argv[3]);
const file=folder+'/paired-quote.bin';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const pools=JSON.parse(fs.readFileSync(folder+'/public-context.json','utf8')).limitPools;
assert.equal(pools.complete,true);
assert.equal(pools.tradeDate,'2026-12-25');
const all=[...pools.sealed.records,...pools.broken.records].map(r=>r.symbol);
const wanted=[...new Set([...all,'000001','002689','301639','302132','688001','688002','688981'])].sort();
assert(wanted.length<50&&wanted.every(x=>/^([03]|6)\d{5}$/.test(x)));
const batch=wanted.map(c=>(c.startsWith('6')?'sh':'sz')+c);
process.env.V6_MARKET_REQUEST_STATE_DIR=path.resolve(folder,'public-state');
const {requestQuoteBytes}=require(root+'/em.js');
const {tencentVolumeUnit}=require(root+'/src/core/public-market');
(async()=>{
 const url='https://qt.gtimg.cn/q='+batch.join(',');
 const manifest={url,requested:wanted.length,adapterSha256:sha(fs.readFileSync(root+'/em.js')),unitSha256:sha(fs.readFileSync(root+'/src/core/public-market.js'))};
 if(!fs.existsSync(file+'.meta')){
  manifest.startedAt=Date.now();
  try{
   const {bytes,receivedAt}=await requestQuoteBytes(url,{withReceipt:true});
   Object.assign(manifest,{receivedAt,sha256:sha(bytes),bytes:bytes.length});
   fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
  }catch(e){manifest.error=String(e.message).replace(/https?:\/\/\S+/g,'[target]').slice(0,150);}
  fs.writeFileSync(file+'.meta',JSON.stringify(manifest),{flag:'wx',mode:0o600});
 }
 const receipt=JSON.parse(fs.readFileSync(file+'.meta','utf8'));
 for(const k of Object.keys(manifest))assert.equal(receipt[k],manifest[k]);
 if(receipt.error){console.log(JSON.stringify(receipt,null,2));return;}
 const raw=fs.readFileSync(file);assert.equal(sha(raw),receipt.sha256);
 const book={};
 for(const m of new TextDecoder('gbk').decode(raw).matchAll(/v_((?:sh|sz)\d{6})="([^"]*)"/g)){
  const f=m[2].split('~');
  assert(batch.includes(m[1])&&f[2]===m[1].slice(2)&&!book[f[2]]&&f.length>=46);
  const unit=tencentVolumeUnit(f[2]);
  book[f[2]]={name:f[1],price:f[3],preClose:f[4],open:f[5],volume:f[6],unit,stamp:f[30],change:f[32],high:f[33],low:f[34],amountWan:f[37],turnover:f[38],floatYi:f[44],totalYi:f[45]};
 }
 const missing=wanted.filter(c=>!book[c]);
 const days={};
 for(const row of Object.values(book)){
  const d=row.stamp.slice(0,8);days[d]=(days[d]||0)+1;
 }
 fs.writeFileSync(folder+'/paired-quote.json',JSON.stringify(book),{mode:0o600});
 console.log(JSON.stringify({...receipt,days,missing},null,2));
})();
