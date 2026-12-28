'use strict';
// #168 SYS41, C07, SYS23. Node 22. Synthetic quotes, throwaway paper authority,
// isolated news journal, pure participation evaluation. Never queue or send.
// Run: node docs/validation/fayo-1151-evidence/fields/participation_quote.cjs
const assert=require('node:assert/strict');
const file=require('node:path').resolve(__dirname,'../../../../V6_BO/server.js');
(function check(require){
const path=require('node:path');
const {fixture}=require('./tests/helpers/account-equity-fixture.js');
const {appendBatch}=require('./src/core/news-evidence-journal.js');
const {readResearchRiskCenter}=require('./src/core/research-risk-center.js');
const {buildRiskWorkbench}=require('./src/core/risk-workbench.js');
const {buildAccountEquityEvidence}=require('./src/core/account-equity-evidence.js');
const {quoteUseEligibility}=require('./src/core/quote-observation-view.js');
const {riskPositionEvidence}=require('./public/nova/risk-position-evidence.mjs');
let cleanup;
try{
const f=fixture({after:fn=>cleanup=fn});
f.buy("600000",100);f.buy("600001",200);
const {now}=f,book=f.service.read(),newsRoot=path.join(f.root,'news');
const event={schemaVersion:1,source:'isolated',eventId:'notice',sourceRevisionId:'one',kind:'original',supersedes:null,url:null,title:'隔离样本',body:'',securities:['600000'],publishedAt:now-9000,receivedAt:now-8000,revisedAt:null};
const put=(patch={},at=now-7000)=>appendBatch(newsRoot,[{...event,...patch}],{now:at}).results[0].eventHash;

const fs=require('node:fs'), vm=require('node:vm');
const src=fs.readFileSync(file,'utf8');
const fn=n=>{const s=src.indexOf('function '+n+'('); if(s<0)throw Error(n);return src.slice(s,src.indexOf('\n}',s)+2);};
const names=['ingestPx','collectPaperQuotes','paperAuthorityQuotes','participationQuotes'];
const all=new vm.Script(names.map(fn).join('\n'));
class Clock extends Date {static now(){return now;}}
const wire=(symbol,patch={})=>({code:symbol,name:'isolated',price:9.05,pct:-9.5,volume:1000,volumeUnit:'shares',preClose:10,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now,canTrade:true,canNotify:true,quoteMode:'public-live-unverified',...patch});
const bridge=(patch={},order='single')=>{
 const row=wire('600001',patch), rows=[wire('600000'),row];
 if(order==='prior')rows.splice(1,0,wire('600001'));
 if(order==='later')rows.push(wire('600001'));
 if(order==='replace')rows.push(wire('600001',{quoteAt:now-300}));
 const c=vm.createContext({Date:Clock,require,S:{stocks:rows,lastPx:new Map()},limitPctOfCode:()=>.1,decisionCrossChecks:new Map()});
 all.runInContext(c); c.ingestPx(rows);
 const quotes=c.participationQuotes(),paper=c.paperAuthorityQuotes();
 const equity=buildAccountEquityEvidence({book,accountId:'pool',quotes,now});
 const alerts={schemaVersion:1,accountId:'pool',accountEpoch:equity.accountEpoch,revision:0,groups:[],preferences:{},canTrade:false,ledgerOwned:false};
 const report=buildRiskWorkbench({now,equity,alerts,includeOriginalReadFacts:true,research:readResearchRiskCenter({now,newsRoot,holdingSymbols:Object.keys(quotes)})});
 return {raw:row,paper:paper?.['600001'], projected:quotes?.['600001'], equity,view:riskPositionEvidence(report,now)};
};

const {evaluatePosition}=require('./src/core/participation-monitor');
const id='a'.repeat(64);
const position={positionId:'b'.repeat(64),symbol:'600001',name:'隔离持仓',quantity:200,availableToSell:0,
  costPrice:10,costCents:200000,openedAt:now-4000,lastFillAt:now-4000,entryPrice:10,maxConfirmedPrice:10,
  currentPriceFactor:1,priceAdjustmentRevision:0,adjustments:[],planRefs:[{recordId:id,planId:'plan-one',planVersion:1}],userConfirmed:true};
const plans=[{id,participationPlan:{planId:'plan-one',planVersion:1,signalId:'signal-one',createdAt:now-5000,
  horizon:{tradingDays:2},risk:{initialStop:9.1,warningLine:9.5},targets:[{stage:1,low:11,high:11.2}],
  profitProtection:{activationPrice:11,trailingDistance:.8,breakEvenAfterActivation:true}}}];
const monitor=quote=>evaluatePosition(position,plans,null,{quote,now,continuous:true,calendar:{isOpen:()=>true}});

const first=put(),controls=[
 [{},'single'],[{},'prior'],
 [{canNotify:undefined},'single'],
 [{feed:{status:'complete'},quality:{code:'600001'},partial:false,firstKnownAt:now,validUntil:now+1000},'single'],
 [{canNotify:false},'replace'],
 [{withdrawn:true},'replace'],
 [{withdrawn:true,readOnlyBackup:true},'prior']
];
const stop=m=>m.alerts.some(a=>a.kind==='stop');
for(const [patch,order] of controls){
 const {paper,projected,equity,view}=bridge(patch,order);
 assert.equal(paper?.canTrade,true);assert.equal(quoteUseEligibility(projected,now).canNotify,true);
 assert.equal(monitor(projected).quoteStatus,'current');assert.ok(stop(monitor(projected)));
 assert.equal(equity.status,'complete');assert.ok(view.rows[1].includes(first.slice(0,12)));
 assert.match(view.rows.at(-1),/未取得已批准的避险权重/);
}
const failures=[];
let n=0;
function observe(name,patch,order,notifyOnly=false){
 const {raw,paper,projected,equity,view}=bridge(patch,order);
 const gate=quoteUseEligibility(projected,now),m=monitor(projected);
 if(notifyOnly){
  // The source explicitly permits trading, which is independent from notification.
  assert.equal(quoteUseEligibility(raw,now).canTrade,true);
  assert.equal(quoteUseEligibility(raw,now).canNotify,false);
  assert.equal(monitor(raw).quoteStatus,'degraded');
  if(order==='single')assert.equal(paper?.canTrade,true);
 }
 const issues=[];
 if(gate.canNotify||m.quoteStatus!=='degraded'||stop(m))issues.push('monitor');
 if(!notifyOnly){
  if(paper?.canTrade===true||gate.canTrade)issues.push('paper');
  if(equity.status==='complete'||view)issues.push('equity');
 }
 n++;
 if(issues.length)failures.push([name,order,issues.join('+')]);
}
for(const order of ['single','prior','later']){
 observe('forbidden',{canNotify:false},order,true);
 observe('invalid-notify',{canNotify:'false'},order,true);
 observe('trading-veto',{canTrade:false},order);
 observe('withdrawn',{withdrawn:true},order);
 for(const k of ['firstKnownAt','recordedAt','availableAt','capturedAt','revisedAt'])observe(k,{[k]:now+1},order);
 for(const k of ['validUntil','expiresAt'])observe(k,{[k]:now-500},order);
 for(const [k,patch] of Object.entries({
  partial:{partial:true},status:{status:'partial'},quality:{quality:{status:'conflict'}},
  feed:{feed:{status:'withdrawn'}},code:{quality:{code:'600002'}},at:{feed:{firstKnownAt:now+1}}
 }))observe(k,patch,order);
}
console.log(JSON.stringify({positive:controls.length,negative:n,affected:failures.length,failures}));
assert.equal(failures.length,0);
} finally {cleanup?.();}
})(require('node:module').createRequire(file));
