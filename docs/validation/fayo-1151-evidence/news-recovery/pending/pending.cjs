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
em.get=async url=>{
  const u=new URL(url);
  if(u.hostname!=='np-weblist.eastmoney.com'||u.pathname!=='/comm/web/getFastNewsList')throw Error('unexpected feed');
  return {success:true,data:{fastNewsList:Number(u.searchParams.get('fastColumn'))===101?NProbe.rows:[]}};
};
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
     accepted:S.news.evidenceIntake?.captured,rejected:S.news.evidenceIntake?.rejected,diskTipFailures:_diskFailN['新闻日志末端记录']||0,diskNewsFailures:_diskFailN['news.json（利好/利空归档与已推标记）']||0,visibleBad:S.news.badAll.length,journal:newsEvidenceCurrent().latest.size,coverage:newsRiskSnapshotView().status,discontinued:newsEvidenceCurrent().historyGap===true});
 })().catch(e=>json(res,{err:e.message}));
`;
(async()=>{
 const source=src.replace(hd,()=>setup+hd).replace(anchor,()=>anchor+read)
  .replace('const NEWS_EVIDENCE_ROOT=process.env.V6_NEWS_EVIDENCE_DIR||',"const NEWS_EVIDENCE_ROOT=")
  .replace("const HD = createHoldings({ fs, path, dir: __dirname, S, em, sharedDailyRows,","const HD = createHoldings({ fs, path, dir: __dirname, S, em, sharedDailyRows:async()=>Array.from({length:10},()=>({close:8,high:10.2})),");
 const crypto=require('node:crypto');
 const service=crypto.randomBytes(32).toString('hex');
 const seedDevices={[crypto.createHash('sha256').update(service).digest('hex')]:{role:'edit',fp:'FRESTORE01'}};
 const f=await createOpenFixture({count:0,serverSource:source,seedDevices});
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
   const data=fs.readFileSync(cache),payload=JSON.parse(data.toString());
   const pending=payload.pendingLocalJournalTip;
   const diskRow=root+'/'+String(pending?.sequence).padStart(6,'0')+'.json';
   const pendingMatches=pending&&fs.existsSync(diskRow)?pending.eventHash===JSON.parse(fs.readFileSync(diskRow)).eventHash:null;
   const projected=['badAll','goodAll','neutralAll','holidayBuf'].reduce((n,k)=>n+payload[k].length,0);
   const digest=require('node:crypto').createHash('sha256').update(data).digest('hex');
   const diagnostics=payload.retrievalCoverageSnapshot.attempts.map(x=>[x.column,x.returnedRows,x.sourcePublicationSpan.unknownCount]);
   console.log(JSON.stringify({step,archiveCount,pending:pending?.sequence??null,pendingMatches,projected,digest,diagnostics,marker:tip?.sequence??null,matchesArchive,...checkpoint,...risk.body,quoteValid:row.quoteQuality.canNotify,news:row.newsStatus,bad:row.badNews,acts:row.acts.map(a=>a.type)}));
  }

  let checkpoint={};
  const onlyPending=()=>JSON.parse(fs.readFileSync(cache,'utf8')).pendingLocalJournalTip;
  const withProjection=async()=>{
    const owner=await f.request('/api/sync/export');
    assert.equal(owner.body?.ok,true);
    assert(!('config.json' in owner.body.files)&&!('access.json' in owner.body.files));
    assert(!owner.raw.includes('pendingLocalJournalTip'));
    return owner.body.files['news.json'];
  };
  const forgetReplacement=label=>{if(fs.existsSync(root))fs.renameSync(root,root+'-replacement-'+label);};
  const transfer=(directory,mode,news)=>{
   const output=cp.execFileSync('python3',['-B','../../evidence/sync.py',directory,mode],{input:JSON.stringify({ok:true,files:{'news.json':news}}),encoding:'utf8'});
   assert.equal(output.trim(),'imported');
  };
  await readCase('first-empty',{rows:[]});
  fs.mkdirSync(local+'.tmp',{recursive:true,mode:0o700});
  await readCase('first-tip-write-failure',{rows:[neg]});
  assert(!fs.existsSync(local));assert(fs.existsSync(root));
  const pending=onlyPending();
  if(pending)assert.deepEqual(Object.keys(pending).sort(),['eventHash','sequence']);
  const original=fs.readFileSync(path.join(root,'000001.json'));
  const exported=await withProjection();
  const svc=await f.request('/api/sync/export','GET',null,service);
  const viewer=await f.request('/api/sync/export','GET',null,f.viewerToken);
  const guest=await f.request('/api/sync/export','GET',null,'');
  assert.equal(svc.status,200);assert.equal(svc.body.ok,true);
  assert(!svc.raw.includes('pendingLocalJournalTip')&&!viewer.raw.includes('pendingLocalJournalTip')&&!guest.raw.includes('pendingLocalJournalTip'));
  assert(!viewer.body?.files&&!guest.body?.files);
  const acl={ownerAndRecoveryPrivate:true,viewer:viewer.status,guest:guest.status};
  await stop(previous);fs.renameSync(root,asides);
  try{
   checkpoint={...await restart(),...acl};
   await readCase('double-fault-cold-no-poll');
   await readCase('double-fault-cold-empty',{rows:[]});
   await readCase('double-fault-unrelated-arrives',{rows:[other]});
  }finally{forgetReplacement('unrelated');fs.renameSync(asides,root);}
  await readCase('original-restored-tip-still-fails',{rows:[]});
  fs.rmdirSync(local+'.tmp');
  await readCase('original-restored-primary-written',{rows:[]});
  assert(!onlyPending());
  assert.deepEqual(fs.readFileSync(path.join(root,'000001.json')),original);
  await readCase('withdraw-after-restoration',{rows:[{...neg,title:'已撤稿',retracted:true}]});
  checkpoint=await restart();
  await readCase('cold-after-confirmed-withdrawal',{rows:[]});
 }finally{await stop(previous);await f.close()}
})().catch(e=>{console.error(e?.message?.slice(0,480));process.exitCode=1});
