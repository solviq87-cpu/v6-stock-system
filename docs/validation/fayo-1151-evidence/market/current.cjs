'use strict';
// Read an already captured exchange archive through the two original roster readers. No quote requests.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const load=require('node:module').createRequire(path.resolve('V6_BO/server.js'));
const {createExchangeRoster,readRoster}=load('./src/server/exchange-roster');
const {datedRoster}=load('./src/core/dated-market-coverage');
const root=path.resolve(process.argv[2]),day=process.argv[3],old=process.argv[4];
const data=JSON.parse(fs.readFileSync(path.join(root,day,'roster.json'),'utf8'));
const now=Date.now(),asOf=data.receivedAt;
assert.equal(data.day,day);assert.ok(asOf<=now);
const app=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-dated-list-'));
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const membership=v=>hash(JSON.stringify(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)));
try{
 const target=path.join(app,'data','exchange-roster',day);
 fs.mkdirSync(path.dirname(target),{recursive:true});fs.cpSync(path.join(root,day),target,{recursive:true});
 const dir=path.dirname(target),c=createExchangeRoster(app),r=readRoster(dir,day);
 assert.equal(membership(data.securities),data.securitiesSha256);
 assert.equal(r.identity.verifiedMembership,true);
 const d=datedRoster(dir,day,now),n=d.members.size;
 assert.equal(c.display(day,[],null,asOf-1),null);assert.equal(datedRoster(dir,day,asOf-1),null);
 const view=c.display(day,[],null,asOf);
 assert.equal(view.listed,n);assert.equal(view.quotes,undefined);assert.equal(c.forDay(day).codes.size,n);
 assert.deepEqual(view.byBoard,r.counts);assert.equal(d.sha256,r.sha256);
 assert.ok([...r.codes].every(x=>d.members.has(x)&&r.names.get(x)===d.members.get(x).name));
 const previous=old&&JSON.parse(fs.readFileSync(old,'utf8'));
 let change;
 if(previous){
   assert.equal(membership(previous.members),previous.digest);
   const prior=previous.members,newer=data.securities;
   const common=Object.keys(prior).filter(k=>Object.hasOwn(newer,k));
   change={previousDay:previous.asOf,previousDigest:previous.digest,common:common.length,added:n-common.length,absent:Object.keys(prior).length-common.length,
     fields:['board','name','listingDate','delistingDate'].map((name,i)=>[name,common.filter(k=>prior[k][i]!==newer[k][i]).length])};
 }
 const tamper=path.join(target,'bse-17.gz'),original=fs.readFileSync(tamper);
 try{
   fs.copyFileSync(path.join(target,'bse.gz'),tamper);
   assert.equal(readRoster(dir,day),null);
   assert.equal(createExchangeRoster(app).forDay(day),null);
 } finally{fs.writeFileSync(tamper,original)}
 assert.equal(createExchangeRoster(app).forDay(day).codes.size,n);
 const files=['V6_BO/src/server/exchange-roster.js','V6_BO/scripts/exchange-roster.py','V6_BO/src/core/dated-market-coverage.js'];
 console.log(JSON.stringify({scope:'Same-day, original exchange archives, current official readers in local temp copy. Old file is historical, not a prior live reading. No original records in this receipt.',files:Object.fromEntries(files.map(f=>[f,hash(fs.readFileSync(f))])),run:new Date(now).toISOString(),day,receipt:asOf,membership:data.securitiesSha256,rosterFileHash:r.sha256,total:n,boards:r.counts,identity:r.identity,priorReadRejected:true,emptyQuoteBatchUnclaimed:true,replacedPageRejected:true,restoredRead:n,change},null,2));
}finally{fs.rmSync(app,{recursive:true,force:true})}
