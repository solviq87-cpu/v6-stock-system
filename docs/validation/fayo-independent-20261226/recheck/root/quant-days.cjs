'use strict';
// Run from an isolated V6_BO checkout. No real quotes, identities or order/notification routes.
const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict');
const {createOpenFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const git=(...a)=>cp.execFileSync('git',a,{encoding:'utf8'}).trim();
const original=fs.readFileSync('server.js','utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const report={head:git('rev-parse','HEAD'),server:sha(original),scope:'Instrumented isolated native HTTP in an artificial 2026-11-16 14:00 session. Generated stocks, turnover and sector. The small simulated roster is for exercising the empty branch only. No full market, certification, receipts or production claims.',runs:[]};
const now=Date.parse('2026-11-16T14:00:00+08:00');
const out=path.resolve(process.argv[2]);
const modes=['zeroDated','zeroNoDate','zeroWithPool','loss','flat','large','zeroOffRoster'];
async function check(mode){
 const size=mode==='large'?62:4;
 const hit=mode==='large';
 const setup=`
 {
 const scenario=${JSON.stringify(mode)};
 S.stocksAt=Date.now()-400;
 S.stocksVersion=require('node:crypto').createHash('sha256').update('fixture:'+scenario).digest('hex');
 S.ztPool=[];S.sectors=S.stocks.map((q,i)=>({leaderCode:q.code,name:'隔离行业',pct:-2}));S.ztDay=scenario==='priorSector'?'20261113':'20261116';S.ztDayProbed=true;
 S.mainline={sourceDay:S.ztDay,items:[{sector:'隔离行业'}]};
 S.ztBySector={'隔离行业':[]};
 for(const [i,q] of S.stocks.entries()){
  const k=S.klines.get(q.code),hit=${hit},price=hit?10.4:scenario==='flat'?10:9.8,pct=hit?4:scenario==='flat'?0:-2;
  if(scenario!=='zeroNoDate')q.tradeDate='2026-11-16';Object.assign(q,{price,pct,preClose:10,priceBasis:'unadjusted',volume:100000,volumeUnit:'lots',
   receivedAt:S.stocksAt,quoteAt:Date.now()-1000,quoteSource:'tencent'});
  const rows=k.rows.map(r=>({...r}));Object.assign(rows.at(-1),{close:price,pct,low:9.7,high:10.5,volume:100000});
  klineSet(q.code,{...k,rows,adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,src:'tx'});
  if(scenario==='zeroWithPool')S.ztPool.push({code:q.code,sector:'隔离行业'});
 }
 if(scenario!=='zeroOffRoster')exchangeRoster.forDay=day=>({day,codes:new Set(S.stocks.map(q=>q.code)),sha256:require('node:crypto').createHash('sha256').update('isolated-fixture-roster').digest('hex'),receivedAt:S.stocksAt});
 if(scenario==='loss')S.klines.clear();
 if(scenario==='partial')S.klines.delete(S.stocks[1].code);
 if(scenario==='missingTurnover')delete S.stocks[1].turnover;
 }
 `;
 const serverSource=original.replace(anchor,anchor+setup);
 assert.notEqual(serverSource,original);
 let f;
 try{
  f=await createOpenFixture({serverSource,count:size,barEndAtLatestSession:true});
  const read=async(url,method='GET')=>{
   const resp=await f.request('/api/'+url,method,method==='POST'?{}:null);
   const b=resp.body,c=b.scanCoverage||{};
   return {url,method,http:resp.status,status:b.status,ok:b.ok,error:b.error,count:b.count,totalStocks:b.totalStocks,size:b.items?.length,
      codes:b.items?.map(x=>x.code),boardFallback:b.boardFallback,marketFrozen:b.marketFrozen,freezeUnavailable:b.freezeUnavailable,
      snapshotRetained:b.snapshotRetained,snapshotDay:b.snapshotDay,note:b.note,coverage:c,completeForScope:b.completeForScope};
  };
  const rec={mode,size,fixture:sha(serverSource),reads:[]};report.runs.push(rec);
  const info=(await f.request('/api/state')).body;
  rec.state={ok:info.ok,day:info.marketClock?.day,keys:Object.keys(info).slice(0,6),mood:info.dashboard?.mood?.upRatio};
  rec.reads.push(await read('quant-picks?board=all&max=50'));
  rec.reads.push(await read('v6/matches?limit=50'));
  const a=rec.reads[0],c=a.coverage;
  console.log(mode,a.http,a.status,a.count,a.size,a.completeForScope,c.zeroHitsVerified,JSON.stringify(Object.entries(c).filter(([k,v])=>k.startsWith('missing')&&v)));
  if(process.argv[3]==='browser'){
   const ret=cp.spawnSync('python3',[path.resolve(__dirname,'quant-dom.py')],{input:JSON.stringify({now,mode,base:'http://127.0.0.1:'+f.port,key:f.token}),timeout:125000,maxBuffer:2000000,encoding:'utf8'});
   assert.equal(ret.status,0,(ret.stderr||'').slice(-450));rec.dom=JSON.parse(ret.stdout);
  }
  rec.reads.push(await read('quant-picks?board=all&max=50','POST'));
  rec.reads.push(await read('quant-picks?board=all&max=50'));
  rec.reads.push(await read('v6/matches?limit=50'));
 }finally{await f?.close();fs.writeFileSync(out,JSON.stringify(report,null,1)+'\n');}
}
(async()=>{for(const mode of modes)await check(mode)})().catch(e=>{console.error(e.name,String(e.message).slice(0,460));process.exitCode=1;});
