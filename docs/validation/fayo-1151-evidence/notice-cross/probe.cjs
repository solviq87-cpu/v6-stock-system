'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const now=Date.parse('2026-12-28T10:03:00+08:00'),day='2026-12-28',code='600000',name='隔离样本';
const book={capital:100000,items:[{code,name,cost:10,shares:1000}]};
const src=fs.readFileSync('server.js','utf8'),anchor='const HD = createHoldings(';
const instrument=`
fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify(${JSON.stringify(book)}));
fs.writeFileSync(path.join(__dirname,'.holdings_push.json'),JSON.stringify({rep:{},once:[]}));
let pPrice=9.5,snapshots=0,sent=0,batch=[],partial=false;
em.fetchKline=async()=>null;em.fetchThsActiveBatch=async()=>[];
em.fetchBatchSnapshot=async()=>{snapshots++;return [{code:'600000',name:'隔离样本',tradeDate:'2026-12-28',preClose:pPrice,price:pPrice,pct:0,volume:150,volumeUnit:'lots',amount:pPrice*15000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:Date.now()-1000,receivedAt:Date.now()-100,canTrade:true,canNotify:true}]};
fetchNewsPage=async col=>({success:!(partial&&col===104),data:{fastNewsList:col===101?batch:[]}});
ensureSectorStocks=async()=>{};
pushAll=()=>{sent++;throw Error('fixture did not request external delivery')};
let sequence=0;
setInterval(async()=>{
 const f=path.join(__dirname,'sample');
 if(!fs.existsSync(f))return;
 const s=JSON.parse(fs.readFileSync(f));
 if(s.n<=sequence)return;
 sequence=s.n;
 try{
  if(s.price)pPrice=s.price;
  if(s.rows){partial=!!s.partial;batch=s.rows;await refreshNews();}
  if(s.compute)await HD.compute(true);
  if(s.omit)fs.renameSync(NEWS_EVIDENCE_ROOT,NEWS_EVIDENCE_ROOT+'-synthetic');
  if(s.recover)fs.renameSync(NEWS_EVIDENCE_ROOT+'-synthetic',NEWS_EVIDENCE_ROOT);
  const snapshot={n:s.n,sent,snapshots,archive:S.news.badAll.length,visible:newsEvidenceVisibleState(S).news.badAll.length,source:newsRiskSnapshotView().status};
  fs.writeFileSync(path.join(__dirname,'ack.part'),JSON.stringify(snapshot));fs.renameSync(path.join(__dirname,'ack.part'),path.join(__dirname,'ack'));
 }catch(e){fs.writeFileSync(path.join(__dirname,'ack'),JSON.stringify({n:s.n,error:e.message}));}
},15).unref();
`;
(async()=>{
 const clockFile=path.join(process.env.TMPDIR,'notice-clock-'+process.pid);fs.writeFileSync(clockFile,String(now));
 const x=await createFixture({count:0,serverSource:src.replace(anchor,()=>instrument+anchor),clockFile});
 try{
 let n=0,clock=now;
 const read=async url=>{const r=await x.request(url);assert.equal(r.status,200,url);return r.body};
 const phase=async(label,s={})=>{
  if(s.delta){clock+=s.delta;fs.writeFileSync(clockFile,String(clock));}
  const f=path.join(x.tmp,'sample'),a=path.join(x.tmp,'ack');
  fs.writeFileSync(f+'.part',JSON.stringify({...s,n:++n}));fs.renameSync(f+'.part',f);
  for(let i=0;i<200;i++){
   if(fs.existsSync(a)&&JSON.parse(fs.readFileSync(a)).n===n)break;
   await new Promise(r=>setTimeout(r,20));
  }
  const ack=JSON.parse(fs.readFileSync(a));assert.equal(ack.n,n);assert.ok(!ack.error,ack.error);assert.equal(ack.sent,0);
  const stock=await read('/api/stock-news-risk?code=600000'),book=await read('/api/holdings?view=declared'),r=book.items[0];
  console.log(JSON.stringify({label,visible:ack.visible,source:ack.source,stock:stock.status,reason:stock.reason,price:r.price,level:r.level,news:r.newsStatus,bad:r.badNews,actions:r.acts?.map(a=>a.type),urgent:r.acts?.some(a=>a.urgent),snapshots:ack.snapshots,sent:ack.sent}));
 };
 const bad=(id,patch={})=>({code:id,title:'利空解除合同',summary:'隔离验证',showTime:new Date(clock-10000).toISOString(),stockList:['1.600000'],...patch});
 const orig=bad('event-1');
 await phase('negative',{rows:[orig]});
 await phase('withdrawn-warm',{rows:[{...orig,title:'已撤稿',retracted:true}],delta:100});
 await phase('withdrawn-recomputed',{compute:true});
 await phase('missing-time',{rows:[bad('event-2',{showTime:null})],compute:true,delta:100});
 await phase('new',{rows:[bad('event-3')],compute:true,delta:1500});
 await phase('clock-rollback',{delta:-500,compute:true});
 await phase('clock-restored',{delta:650,compute:true});
 await phase('missing-archive-warm',{omit:true});
 await phase('missing-archive-forced',{compute:true});
 await phase('restored',{recover:true,compute:true});
 await phase('one-column-loss',{rows:[],partial:true,compute:true,delta:100});
 await phase('separate-stop',{price:9,compute:true});
 }finally{await x.close();fs.rmSync(clockFile,{force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
