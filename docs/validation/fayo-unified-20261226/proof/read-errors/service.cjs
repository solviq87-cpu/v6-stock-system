'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const sha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert(/^[a-f0-9]{40}$/.test(sha));
const now=Date.parse('2026-11-16T14:00:00+08:00');
(async()=>{
 const {registry:r}=await import(path.resolve('public/nova/muse-wiring-registry.mjs'));
 const registry=r.searchCards({}).map(c=>({...c,fields:r.fieldsForCard(c.id)}));
 fs.writeFileSync(path.join(__dirname,'registry.json'),JSON.stringify({sha,stats:r.stats(),cards:registry},null,2)+'\n');
 const clock=path.join(__dirname,'fixture.clock');
 fs.writeFileSync(clock,''+now);
 let f;
 try{

  const original=fs.readFileSync('server.js','utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
  assert(original.includes(anchor));
  const serverSource=original.replace(anchor,anchor+`
   S.stocks[0].code="600519";S.stocks[0].name="贵州茅台";
   em.fetchKline=async()=>null;em.fetchBatchSnapshot=async()=>[];em.fetchThsActiveBatch=async()=>new Map();
  `);
  const actual=Date.now;
  try{Date.now=()=>now; f=await createFixture({clockFile:clock,count:1,serverSource});}finally{Date.now=actual;}
  const key='../V6_WEB/dist/assets/kline-600519.json';
  fs.copyFileSync(key,path.join(f.tmp,'.kline_cache','600519.json'));
  const pageSHA=crypto.createHash('sha256').update(fs.readFileSync(path.join(f.tmp,'public/nova/tianshu.html'))).digest('hex');
  const ret=cp.spawnSync('python3',[path.join(__dirname,'probe.py'),process.argv[2]],{input:JSON.stringify({sha,pageSHA,now,base:'http://127.0.0.1:'+f.port,edit:f.token,view:f.viewerToken}),stdio:['pipe','inherit','inherit'],timeout:360000});
  assert.equal(ret.status,0,ret.error?.message)
 }finally{await f?.close();fs.rmSync(clock,{force:true})}
})().catch(e=>{console.error(e.name);process.exitCode=1});
