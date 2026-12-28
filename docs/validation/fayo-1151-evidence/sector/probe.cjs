'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createOpenFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const src=fs.readFileSync('server.js','utf8');
const anchor="  if (p === '/api/stock-news-risk' && req.method === 'GET') {";
const setup=`
    return (async()=>{
      const at=Date.now(),mode=u.searchParams.get('condition'),code='600000',day=aShareCalendarDate(at);
      const report={case:mode,day,at,admissions:[],journal:[],reads:[],gates:[],external:false};
      const quote={code,name:mode==='vendor'?'*ST报价警示':'普通简称',price:10.4,pct:4,preClose:10,turnover:6,quoteAt:at-1000,
        receivedAt:at-500,quoteSource:'tencent',tradeDate:day,mode:'public-live-unverified',canNotify:true,canTrade:true,
        priceBasis:'unadjusted',volume:100000,amount:104000000,volumeUnit:'lots'};
      const roster={day,identity:{verifiedMembership:mode!=='unverified'},receivedAt:at-(mode==='late'?0:2000),
        codes:new Set([code]),sha256:'b'.repeat(64),names:new Map([[code,mode==='plain'||mode==='vendor'?'普通简称':mode==='exit'?'退市警示':'*ST名册警示']])};
      const dayStart=Date.parse(day+'T00:00:00.000+08:00');
      if(mode==='late')roster.receivedAt=quote.receivedAt+1;
      if(mode==='exact')roster.receivedAt=quote.receivedAt;
      if(mode==='dayStart')roster.receivedAt=dayStart;
      if(mode==='yesterday')roster.receivedAt=dayStart-1;
      if(mode==='priorDay')roster.day=aShareCalendarDate(dayStart-1);
      if(mode==='memberST'||mode==='memberExit')roster.names.set(code,'普通简称');
      if(mode==='memberBothST')roster.names.set(code,'*ST板块标签');
      if(mode==='absentName')delete quote.name;
      if(mode==='blankName')quote.name='';
      if(mode==='stale')quote.quoteAt=at-16000;
      if(mode==='wrongDay'){quote.quoteAt=dayStart-3000;quote.receivedAt=dayStart-2000;}
      if(mode==='zero')quote.price=0;
      if(mode==='missingTimestamp')delete quote.quoteAt;
      if(mode==='missingReceipt')delete quote.receivedAt;
      if(mode==='conflict')quote.sourceConflict=true;
      if(mode==='suspended')quote.suspended=true;
      if(mode==='oldBatch')roster.receivedAt=quote.receivedAt+1;
      if(['stale','wrongDay','zero','missingTimestamp','missingReceipt','conflict','suspended','superseded'].includes(mode))roster.names.set(code,'普通简称');
      exchangeRoster.forDay=d=>d===day&&!['missing','memberNoRoster'].includes(mode)?roster:null;
      report.rosterTime=roster.receivedAt;
      report.quoteTime=quote.quoteAt??null;
      report.receivedAt=quote.receivedAt??null;
      report.policy=require('./src/server/exchange-roster').policyNames(exchangeRoster.forDay(day),quote.receivedAt)(quote)??null;
      report.sourceReview=reviewRecommendation(quote).canRecommend;
      if(mode!=='default')S.config.pushMinProb=15; report.pushMinProb=pushMinProb();
      S.sectors=[{name:'电子',leaderCode:code,pct:3.5,mainInflow:5e7}];
      S.extCache={...S.extCache,sectors:[{name:'电子',node:'electronic'}]};
      em.fetchSinaSectorStocks=async()=>[{code,name:mode==='memberExit'?'样本退':mode.startsWith('member')?'*ST板块标签':'普通简称'}];
      em.fetchBatchSnapshot=async(codes,opts)=>{report.reads.push({monitor:opts?.monitor||false,codes});return opts?.monitor||mode==='standalone'?[quote]:[];};
      pushAll=(text,force,opts)=>{
        if(opts?.modDay==='sector'){
          const r=prepareRecommendationDelivery(text,opts,Date.now());
          report.admissions.push({rows:opts.recommendationRows.map(x=>[x.code,x.name,x.price]),eligible:r.ok,canRecommend:r.canRecommend,kind:r.kind});
        }
        return true;
      };

      const take=govTake;
      govTake=function(...args){const result=take(...args);if(args[1]==='sector')report.gates.push({ok:result.ok,reason:result.governanceEvidence?.decision?.reason,why:result.why});return result;};
      if(mode!=='standalone')await tick();
      const focus=tick.sectorFocus;
      if(focus)report.focus={strategy:focus.codes.has(code),accepted:(await focus.rows).some(x=>x.code===code)};
      report.tickError=S.loop.lastError||null;
      if(mode==='superseded')ingestPx([{...quote,price:10.5,pct:5,quoteAt:at-200,receivedAt:at-100}]);
      await sectorSurgeScan();
      for(let idx=0;idx<10;idx++)await new Promise(setImmediate);
      report.journal=S.learn.signals.filter(row=>row.type==='sector').map(({type,code,name,price,prob,void:invalid,evidenceArchiveStatus})=>({type,code,name,price,prob,invalid,evidenceArchiveStatus}));
      report.allocated=PUSH_GOV.codes.has(code);
      report.selectionQuoteUnchanged=quote.price===(mode==='zero'?0:10.4)&&quote.quoteAt===((mode==='missingTimestamp')?undefined:report.quoteTime);
      report.cooling=_sectorAlertMap.has('电子');
      return json(res,report);
    })().catch(error=>json(res,{failure:error?.message,location:error.stack.split('\\n').slice(0,2)}));
`;
(async()=>{
 assert(src.includes(anchor));
 const body=src.replace(anchor,()=>anchor+setup);
 for(const condition of process.argv.slice(2)){
  const f=await createOpenFixture({count:1,serverSource:body.replace("mode=u.searchParams.get('condition')","mode="+JSON.stringify(condition)),barEndAtLatestSession:true});
  try{
   const reply=await f.request('/api/stock-news-risk?code=600000');
   const result=reply.body;
   console.log(JSON.stringify({http:reply.status,...result,sectorErrors:f.logs().split('\n').filter(x=>x.includes('[sectorSurge]'))}));
   assert.equal(reply.status,200);assert(!result.failure);
  }finally{await f.close()}
 }
})().catch(e=>{console.error(e?.message?.slice(0,580));process.exitCode=1});
