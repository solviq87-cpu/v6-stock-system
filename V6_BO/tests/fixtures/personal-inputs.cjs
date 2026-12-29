'use strict';
// Offline parser and rule fixture only. Never load in a live owner process.
const path=require('node:path');
const fs=require('node:fs');
const {snapshotVersionOf}=require('../../src/server/market-snapshot-runtime');
const {security}=require('../../src/server/personal-daily-store');
const day='2026-11-26';
// Only names are pinned. All prices, timestamps and measurements below
// are deliberately synthetic and never attest to a real price or outcome.
const identities=[];
for(let n=600000;n<601000&&identities.length<100;n++){
 const code=String(n),name=security(code)?.name;
 if(name&&!name.includes('ST'))identities.push({code,name});
}
const clock=t=>Date.parse(day+'T'+t+'+08:00');
function write(root,file,data){
 const name=path.join(root,file);
 fs.mkdirSync(path.dirname(name),{mode:0o700,recursive:true});
 fs.writeFileSync(name,JSON.stringify(data),{mode:0o600});
}
function batch(now=clock('10:00:00'),patch={}){
 const at=now-500;
 const rows=identities.map(identity=>({
   ...identity,price:10.4,preClose:10,open:10.4,pct:4,
   turnover:3,volume:38461538,amount:4e8,floatCap:1e10,tradeDate:new Date(now+28800000).toISOString().slice(0,10),
   priceBasis:'unadjusted',quoteAt:now-1500,receivedAt:now-1000,quoteSource:'eastmoney',
   speed:0.345,speedStatus:'reported',listedDate:'2000-01-01',sector:'半导体',...patch
 }));
 return {at,rows,snapshotVersion:snapshotVersionOf({at,rows})};
}
function writeBatch(root,now=clock('10:00:00'),patch={}){
 const data=batch(now,patch);
 write(root,'stocks_snapshot.json',data);
 return data;
}
module.exports={day,clock,batch,write,writeBatch};
