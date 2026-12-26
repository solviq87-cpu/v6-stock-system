'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');

// Only the disposable server gets this editor-only supplier/control surface.
// Its original refreshStrategyCards publication, observation queue and HTTP
// readers remain real. The fixture never invokes pushAll or changes self-picks.
async function createStockPoolFixture(root,{enabled=true,serverSource}={}){
 const source=serverSource??fs.readFileSync(require.resolve('../../server'),'utf8');
 const anchor="  if (p==='/api/research/stock-observation-status') {";
 if(!source.includes(anchor))throw Error('original observation status anchor missing');
 const control=`  if(p==='/__isolated-stock-pool-publication'){
    if(!requireEditor(res,req.__tok,req))return;
    const input=JSON.parse(body||'{}'),previous=scanYiEr,previousRelay=scanLianbanRelay;
    try{
      S.ztDay=String(input.tradeDate||'').replaceAll('-','');
      if(input.role)S.config.pushRole=input.role;
      scanYiEr=()=>input.rows;
      scanLianbanRelay=()=>input.rows;
      const pool=input.pool==='lianban'?'lianban':'yier',watchBefore=JSON.stringify(fastStockWatch.read());
      const changed=_stockPoolPublicationContext.run({authorize:()=>isEditorReq(req,req.__tok)},()=>refreshStrategyCards('isolated-no-push-publication',pool));
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,changed,
        rows:pool==='yier'?S.yierList:S.lianbanList,sourceDate:pool==='yier'?S.yierAsOf:S.lianbanAsOf,
        watchUnchanged:watchBefore===JSON.stringify(fastStockWatch.read())}));
    }finally{scanYiEr=previous;scanLianbanRelay=previousRelay;}
    return;
  }
`;
 const env={V6_AUTO_STOCK_OBSERVATIONS:enabled?'1':'0',V6_STOCK_OBSERVATION_QUEUE_DIR:path.join(root,'queue'),
  V6_STOCK_OBSERVATIONS_DIR:path.join(root,'observations'),V6_STOCK_INTELLIGENCE_DIR:path.join(root,'memory'),
  V6_RESEARCH_WORKSPACE_DIR:path.join(root,'workspace'),V6_STOCK_RESEARCH_EVIDENCE_DIR:path.join(root,'evidence'),
  V6_PRICE_EVENT_RESEARCH_DIR:path.join(root,'price-events'),V6_STOCK_RESEARCH_FOLLOWUPS_DIR:path.join(root,'followups'),
  V6_STOCK_RESEARCH_WATCH_DIR:path.join(root,'watchlist'),V6_PUBLIC_SECTOR_RESEARCH_DIR:path.join(root,'sectors')};
 const previous=new Map(Object.keys(env).map(k=>[k,process.env[k]]));
 try{Object.assign(process.env,env);return await createFixture({count:1,serverSource:source.replace(anchor,control+anchor)});}
 finally{for(const [k,v]of previous){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}
// The automatic capture can own the only background slot on a small runner.
// Retry only its concurrent read, never the publication or an unsuccessful idle read.
async function readPublishedQueue(f){
 const deadline=performance.now()+4500;
 for(;;){
  const r=await f.request('/api/research/stock-observation-status');
  if(r.status===200&&r.body.ok===true&&r.body.queue?.counts)return r;
  if(r.status!==200||r.body.ok!==false||r.body.inFlight!==true||r.body.halted||
     r.body.error||r.body.queue||performance.now()>=deadline)throw Error('observation status unavailable');
  await new Promise(resolve=>setTimeout(resolve,100));
 }
}
module.exports={createStockPoolFixture,readPublishedQueue};
