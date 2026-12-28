'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createOpenFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const src=fs.readFileSync('server.js','utf8');
const anchor="  if (p === '/api/stock-news-risk' && req.method === 'GET') {",hd="const HD = createHoldings(";
const setup=`
fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify({capital:100000,items:[{code:'600000',name:'隔离公司',cost:10,shares:1000}]}));
const NProbe={at:Date.now(),quoteReads:0,unexpected:0,rows:[]};
em.fetchBatchSnapshot=async()=>{
 NProbe.quoteReads++;
 return [{code:'600000',name:'隔离公司',price:10.2,pct:2,preClose:10,quoteSource:'tencent',priceBasis:'unadjusted',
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
   if(sample.rows){NProbe.rows=sample.rows;await refreshNews();}
   if(sample.force)await HD.compute(true);
   const r=reviewRecommendationNews({code:'600000'},Date.now());
   return json(res,{quoteReads:NProbe.quoteReads,unexpected:NProbe.unexpected,decision:r.status,reason:r.reason,
     visibleBad:S.news.badAll.length,journal:newsEvidenceCurrent().latest.size,coverage:newsRiskSnapshotView().status});
 })().catch(e=>json(res,{err:e.message}));
`;
(async()=>{
 const source=src.replace(hd,()=>setup+hd).replace(anchor,()=>anchor+read)
  .replace('const NEWS_EVIDENCE_ROOT=process.env.V6_NEWS_EVIDENCE_DIR||',"const NEWS_EVIDENCE_ROOT=")
  .replace("const HD = createHoldings({ fs, path, dir: __dirname, S, em, sharedDailyRows,","const HD = createHoldings({ fs, path, dir: __dirname, S, em, sharedDailyRows:async()=>Array.from({length:10},()=>({close:8,high:10.2})),");
 const f=await createOpenFixture({count:0,serverSource:source});
 try{
  const root=path.join(f.tmp,'data/news-evidence'),asides=root+'-original';
  async function readCase(step,sample={}){
   fs.writeFileSync(path.join(f.tmp,'sample.json'),JSON.stringify(sample));
   const risk=await f.request('/api/stock-news-risk?code=600000');
   const h=await f.request('/api/holdings?view=declared');
   assert.equal(risk.status,200);assert.equal(h.status,200);
   const row=h.body.items[0];
   console.log(JSON.stringify({step,...risk.body,quoteValid:row.quoteQuality.canNotify,news:row.newsStatus,bad:row.badNews,acts:row.acts.map(a=>a.type)}));
  }
  const n={code:'missing-time',title:'公司收到监管函',summary:'隔离公司',showTime:null,stockList:['1.600000']};
  await readCase('empty',{rows:[]});
  await readCase('direct-untimed',{rows:[n]});
  assert(fs.existsSync(root));
  fs.renameSync(root,asides);
  try{
   await readCase('missing-hot');
   await readCase('missing-force',{force:true});
   await readCase('missing-plus-empty-poll',{rows:[]});
  }finally{fs.renameSync(asides,root);}
  await readCase('restored');
 }finally{await f.close()}
})().catch(e=>{console.error(e?.message?.slice(0,480));process.exitCode=1});
