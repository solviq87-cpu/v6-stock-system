'use strict';
// Contract shapes for the other documented read operations in 40 card mapping.
// Isolated synthetic application, no external publisher, configuration or real account.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.cwd()+'/V6_BO/';
const {createFixture,request}=require(root+'tests/helpers/v6-studio-fixture.js');
const spec=require('../API.json'), prev=require('./contract.json');
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(root+'server.js')).digest('hex'),spec.identity.serverSHA256);
const exclude=new Set(['source','source-all','release/command','release/requests','settings/feishu']);
const earlier=new Set(prev.requests.map(r=>r.path.split('?')[0]));
const map=new Set(spec.cards.flatMap(r=>r.targetRoutes));
const reads=spec.routes.filter(r=>r.method==='GET'&&map.has(r.path)&&!earlier.has(r.path)&&!exclude.has(r.path.slice(5)));
const query={'auction-review':'code=600000&date=2026-12-15','review-detail':'code=600000&date=2026-12-15','stock-news-risk':'code=600000','kline-marks':'code=600000','signals/evidence':'code=600000','research/stock-memory':'symbol=600000','research/stock-observations':'symbol=600000','research/automatic-evidence':'symbol=600000','close-review-evidence':'list=1'};
async function main(){
 const f=await createFixture({count:4,barEndAtLatestSession:true});
 const report={serverSHA256:spec.identity.serverSHA256,uiSHA256:spec.identity.tianshuSHA256,mode:'local synthetic QD_CLOUD=1, GET only, no external data',excluded:[...exclude],requests:[]};
 try{
 for(const r of reads)for(const role of ['view','edit']){
  const path=r.path,params=query[path.slice(5)],url=path+(params?'?'+params:'');
  const row={role,path,url,access:r.access};
  try{
   const resp=await request(f.port,url,'GET',null,role==='view'?f.viewerToken:f.token),b=resp.body;
   row.http=resp.status;
   row.keys=Object.keys(b??{}).slice(0,100);
   row.result=typeof b!=='object'||b===null?'non-json':b.locked||b.needPassword?'locked':b.readOnly||b.hidden?'restricted':resp.status>=400||b.ok===false||b.error?'error':'json';
   if(typeof b?.status==='string'&&/^[a-z_-]{2,32}$/.test(b.status))row.state=b.status;
   if(typeof b?.code==='string'&&/^[A-Z_-]{2,64}$/.test(b.code))row.code=b.code;
   if(b&&typeof b==='object')row.arrays=Object.fromEntries(Object.entries(b).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length]));
  }catch(e){row.result='request-error';row.http=null}
  report.requests.push(row);
 }
 }finally{await f.close()}
 console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e.name);process.exitCode=1});
