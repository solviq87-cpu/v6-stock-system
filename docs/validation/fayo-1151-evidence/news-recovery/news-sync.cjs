'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const cp=require('node:child_process');
const launch=cp.spawn, launched=[];
cp.spawn=function(...args){
 const c=launch(...args);
 if(args[1]?.at(-1)==='server.js')launched.push({args,c});
 return c;
};
const {once}=require('node:events');
const {createOpenFixture,request}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const src=fs.readFileSync('server.js','utf8');
const anchor="  if (p === '/api/stock-news-risk' && req.method === 'GET') {",hd="const HD = createHoldings(";
const setup=`
fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify({capital:100000,items:[{code:'600000',name:'隔离公司',cost:10,shares:1000}]}));
const NProbe={at:Date.now(),price:10.2,quoteReads:0,unexpected:0,rows:[]};
em.fetchBatchSnapshot=async()=>{
 NProbe.quoteReads++;
 return [{code:'600000',name:'隔离公司',price:NProbe.price,pct:NProbe.price===9?0:2,preClose:NProbe.price===9?9:10,quoteSource:'tencent',priceBasis:'unadjusted',
   quoteAt:NProbe.at-1000,receivedAt:NProbe.at-500,canTrade:true,canNotify:true,mainInflow:1000000,mainPct:2,fundsSource:'tencent',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:NProbe.at,fundsRetrievedAt:NProbe.at}];
};
em.fetchThsActiveBatch=async()=>[];
fetchNewsPage=async col=>({success:true,data:{fastNewsList:col===101?NProbe.rows:[]}});
ensureSectorStocks=async()=>{};
pushAll=()=>{NProbe.unexpected++};
`;
const read=`
 return (async()=>{
   const sample=JSON.parse(fs.readFileSync(path.join(__dirname,'sample.json')));
   if(sample.price)NProbe.price=sample.price;
   if(sample.rows){NProbe.rows=sample.rows;await refreshNews();}
   if(sample.force)await HD.compute(true);
   const r=reviewRecommendationNews({code:'600000'},Date.now());
   return json(res,{quoteReads:NProbe.quoteReads,unexpected:NProbe.unexpected,decision:r.status,reason:r.reason,
     diskTipFailures:_diskFailN['新闻日志末端记录']||0,diskNewsFailures:_diskFailN['news.json（利好/利空归档与已推标记）']||0,visibleBad:S.news.badAll.length,journal:newsEvidenceCurrent().latest.size,coverage:newsRiskSnapshotView().status,discontinued:newsEvidenceCurrent().historyGap===true});
 })().catch(e=>json(res,{err:e.message}));
`;
(async()=>{
 const source=src.replace(hd,()=>setup+hd).replace(anchor,()=>anchor+read)
  .replace('const NEWS_EVIDENCE_ROOT=process.env.V6_NEWS_EVIDENCE_DIR||',"const NEWS_EVIDENCE_ROOT=")
  .replace("const HD = createHoldings({ fs, path, dir: __dirname, S, em, sharedDailyRows,","const HD = createHoldings({ fs, path, dir: __dirname, S, em, sharedDailyRows:async()=>Array.from({length:10},()=>({close:8,high:10.2})),");
 const f=await createOpenFixture({count:0,serverSource:source});
 const stop=async child=>{
   if(child.exitCode===null&&child.signalCode===null){
    const done=once(child,'exit');child.kill('SIGTERM');await done;
   }
 };
 const [boot]=launched;assert(boot);cp.spawn=launch;
 let previous=boot.c;
 let device=f.deviceToken;
 async function restart(){
   await stop(previous);
   const child=launch(...boot.args);
   child.stdout.resume();child.stderr.resume();
   const prior=previous;previous=child;
   const port=await new Promise((resolve,reject)=>{
    const t=setTimeout(()=>reject(new Error('Boot not observed')),9000);
    child.on('message',m=>{if(m?.type==='dashboard-listening'){clearTimeout(t);resolve(m.port);}});
    child.once('exit',()=>{clearTimeout(t);reject(new Error('Unexpected early exit'));});
   });
   const login=await request(port,'/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'studio-fixture-admin',name:'fixture-admin'},device);
   assert(login.body?.ok&&login.body.token);device=login.body.deviceToken;
   f.request=url=>request(port,url,'GET',null,login.body.token);
   return {priorTerminated:prior.exitCode!==null||prior.signalCode!==null,newPID:prior.pid!==child.pid,authenticated:login.body.ok};
 }
 try{
  const root=path.join(f.tmp,'data/news-evidence'),asides=root+'-original';
  const local=path.join(f.tmp,'durable','news-journal-tip.json');
  const cache=path.join(f.tmp,'news.json');
  const readLocal=()=>fs.existsSync(local)?JSON.parse(fs.readFileSync(local,'utf8')):null;
  const ref=Date.parse('2026-11-16T14:00:00+08:00');
  const timed={code:'timed',title:'公司收到监管函',summary:'隔离公司',showTime:new Date(ref-5000).toISOString(),stockList:['1.600000']};
  const neg={...timed,code:'untimed',showTime:null};
  const other={...timed,code:'other',stockList:['1.600001']};
  async function readCase(step,sample={}){
   fs.writeFileSync(path.join(f.tmp,'sample.json'),JSON.stringify(sample));
   const risk=await f.request('/api/stock-news-risk?code=600000');
   const h=await f.request('/api/holdings?view=declared');
   assert.equal(risk.status,200);assert.equal(h.status,200);
   const row=h.body.items[0];
   const archiveCount=fs.existsSync(root)?fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).length:null;
   let tip;try{tip=readLocal()}catch{}
   const archiveTip=root+'/'+String(tip?.sequence).padStart(6,'0')+'.json';
   const matchesArchive=tip&&fs.existsSync(archiveTip)?tip.eventHash===JSON.parse(fs.readFileSync(archiveTip,'utf8')).eventHash:null;
   console.log(JSON.stringify({step,archiveCount,marker:tip?.sequence??null,matchesArchive,...checkpoint,...risk.body,quoteValid:row.quoteQuality.canNotify,news:row.newsStatus,bad:row.badNews,acts:row.acts.map(a=>a.type)}));
  }

  let checkpoint={};
  const transfer=(directory,mode,news)=>{
   const output=cp.execFileSync('python3',['-B','../../evidence/sync.py',directory,mode],{input:JSON.stringify({ok:true,files:{'news.json':news}}),encoding:'utf8'});
   assert.equal(output.trim(),'imported');
  };
  await readCase('first-active',{rows:[neg]});
  const exp=await f.request('/api/sync/export');assert.equal(exp.status,200);assert.equal(exp.body.ok,true);
  const news=exp.body.files['news.json'];
  assert(news);assert(!('localJournalTip' in news));
  const exportedHasTip='localJournalTip' in news;
  const temp=fs.mkdtempSync(path.join(process.env.TMPDIR,'fresh-source-'));
  try{
   transfer(temp,'sync',news);assert(!fs.existsSync(path.join(temp,'durable','news-journal-tip.json')));
   await stop(previous);
   const previousTip=fs.existsSync(local)?fs.readFileSync(local):null;
   fs.renameSync(root,asides);
   for(const mode of ['sync','restore']){
    await stop(previous);
    transfer(f.tmp,mode,{...news,goodPushed:['remote-sentinel-'+mode]});
    assert.equal(JSON.parse(fs.readFileSync(cache,'utf8')).goodPushed[0],'remote-sentinel-'+mode);
    if(previousTip)assert.deepEqual(fs.readFileSync(local),previousTip);
    checkpoint={...await restart(),exportedHasTip,imported:true,previousTipUnchanged:!!previousTip};
    await readCase('cold-after-'+mode,{rows:[other]});
    if(fs.existsSync(root))fs.renameSync(root,root+'-new-'+mode);
   }
   fs.renameSync(asides,root);
   await readCase('restored-original-after-sync',{rows:[]});
   await stop(previous);
   if(fs.existsSync(local))fs.renameSync(local,local+'-first-host');
   fs.renameSync(root,asides);
   transfer(f.tmp,'restore',JSON.parse(fs.readFileSync(path.join(temp,'news.json'),'utf8')));
   checkpoint={...await restart(),exportedHasTip};
   await readCase('no-prior-local-record-after-import',{rows:[]});
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
 }finally{await stop(previous);await f.close()}
})().catch(e=>{console.error(e?.message?.slice(0,480));process.exitCode=1});
