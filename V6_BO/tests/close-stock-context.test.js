'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {funds}=require('../src/core/close-stock-context');
const {stockFlowUrl}=require('../src/core/public-market-context');
const {resolver}=require('../src/core/close-turnover-check');
const {parseIndex}=require('../src/core/close-shanghai-index');
const day='2026-11-27',now=Date.parse(day+'T17:00:00+08:00'),code='600000';
function receipt(url,json){
 const raw=Buffer.from(JSON.stringify(json));
 return {url,data:raw.toString('base64'),retrievedAt:now,sha256:crypto.createHash('sha256').update(raw).digest('hex')};
}
test('fund windows use the original market and units, reject partial, duplicate and inconsistent buckets',()=>{
 const q={code,tradeDate:day,price:10};
 const k={code,amountMethod:'reported',amountUnit:'CNY',rows:[{date:day,close:10,amount:10000}]};
 const row=[day,300,-100,-200,100,200,3,-1,-2,1,2,10,0,0,0];
 const make=(rows,market=1)=>{
  const {retrievedAt,...r}=receipt(stockFlowUrl(code),{rc:0,data:{code,market,klines:rows.map(a=>a.join(','))}});
  return {...r,receivedAt:retrievedAt,encoding:'base64',byteLength:Buffer.from(r.data,'base64').length,source:'eastmoney'};
 };
 const read=r=>funds(r,q,k,day,now);
 const ref=make([row]);
 assert.equal(read(ref).records[0].mainNetInflowPct,3);
 for(const bad of [{...ref,source:'sina'},{...ref,receivedAt:now+1},{...ref,sha256:'a'.repeat(64)},
   make([row],0),make([row,row]),make([row.slice(1)]),make([row.with(4,0)]),make([row.with(6,2)]),make([row.with(11,9)])])
  assert.throws(()=>read(bad));
});
test('independent turnover comparison never accepts a stale page, wrong security, inconsistent amount or a third rate',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'turnover-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'sina-'+day+'-1.json');
 const url='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=100&sort=symbol&asc=1&node=hs_a';
 const bar={open:10,high:10,low:10,close:10,date:day,reportedVolumeShares:60000,turnover:4,amount:600000};
 const q={code,name:'样本',quoteSource:'tencent',tradeDate:day,open:10,high:10,low:10,price:10,preClose:9,turnover:6,
  amount:600000,amountUnit:'CNY',amountMethod:'reported',volume:600,volumeUnit:'lots'};
 const k={code,src:'ths',amountUnit:'CNY',amountMethod:'reported',rows:[bar]};
 const original={code,name:q.name,symbol:'sh'+code,ticktime:'15:20:00',trade:'10',settlement:'9',open:'10',high:'10',low:'10',amount:600000,volume:60000,nmc:1000,turnoverratio:6};
 function read(row={},change={}){
  fs.writeFileSync(file,JSON.stringify({...receipt(url,[{...original,...row}]),...change}),{mode:0o600});
  return resolver([dir],day,now,[code])(q,k);
 }
 assert.equal(read().selectedSource,'tencent');
 assert.equal(read({nmc:1500,turnoverratio:4}).selectedSource,'ths');
 for(const bad of [{volume:59999},{name:'另股'},{trade:'11'},{amount:600100},{ticktime:'14:30:00'},{nmc:1200,turnoverratio:5},{simulated:true}])assert.equal(read(bad),null);
 assert.equal(read({},{retrievedAt:now+1}),null);
 assert.equal(read({},{retrievedAt:now-86400000}),null);
 assert.equal(read({},{sha256:'0'.repeat(64)}),null);
});
test('index replay binds the Shanghai index to its original exchange key, date and receipt',()=>{
 const url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000001,day,,,120,qfq';
 const dates=require('../config/research-calendar-2026.json').sessions.filter(x=>x.open&&x.date<=day).slice(-61);
 const q=['1','上证指数','000001','10'];q[30]='20261127160000';
 const p={qt:{sh000001:q},day:dates.map(x=>[x.date,'10','10','11','9','100'])};
 const packet=receipt(url,{code:0,data:{sh000001:p}});
 assert.equal(parseIndex(packet,day,now).records.length,61);
 assert.throws(()=>parseIndex({...packet,retrievedAt:now+1},day,now));
 assert.throws(()=>parseIndex(receipt(url,{code:0,data:{sz000001:p}}),day,now));
 p.day.at(-1)[2]='10.50';
 assert.throws(()=>parseIndex(receipt(url,{code:0,data:{sh000001:p}}),day,now));
});
test('cashflow uses cumulative operating cash less reported capex in CNY, bound to the same disclosure',()=>{
 const {cashFeature,cashUrl}=require('../src/core/close-stock-context');
 const records=[{currency:'CNY',reportDate:'2026-09-30',publicationDate:'2026-10-22',updatedDate:'2026-10-22',
  values:{TOTALOPERATEREVE:1000,JYXJLYYSR:.01234}}];
 const financials={datasets:{period:{symbol:code,kind:'period',receivedAt:now,rawHash:'a'.repeat(64),records}}};
 const parse=overrides=>{
  const row={SECURITY_CODE:code,SECUCODE:code+'.SH',REPORT_TYPE_CODE:'001',DATA_STATE:'2',
   REPORT_DATE:'2026-09-30 00:00:00',NOTICE_DATE:'2026-10-22 00:00:00',
   NETCASH_OPERATE:12.34,CONSTRUCT_LONG_ASSET:23.45,...overrides};
  const {retrievedAt,...r}=receipt(cashUrl(code),{success:true,code:0,result:{data:[row]}});
  return cashFeature({...r,receivedAt:retrievedAt,encoding:'base64',byteLength:Buffer.from(r.data,'base64').length,
   source:'eastmoney'},code,day,now,financials);
 };
 assert.equal(parse({}).value,-11.11);
 assert.equal(parse({CONSTRUCT_LONG_ASSET:0}).value,12.34);
 for(const patch of [{SECUCODE:code+'.SZ'},{CURRENCY:'USD'},{NETCASH_OPERATE:123400},{CONSTRUCT_LONG_ASSET:null},
  {CONSTRUCT_LONG_ASSET:-1},{NOTICE_DATE:'2026-10-23 00:00:00'},{REPORT_DATE:'2026-06-30 00:00:00'}])
  assert.throws(()=>parse(patch));
});

test('22.b index path binds a continuous calendar and the baseline without substituting volume for amount',()=>{
 const {closeIndexPath}=require('../src/core/close-shanghai-index');
 const dates=require('../config/research-calendar-2026.json').sessions.filter(x=>x.open&&x.date<='2026-12-18').slice(-4).map(x=>x.date);
 const at=Date.parse('2026-12-20T15:00:00+08:00');
 const stock={symbol:'sh000001',source:'tencent-index',rawHash:'a'.repeat(64),retrievedAt:at,
  records:dates.map((tradeDate,i)=>({tradeDate,shanghaiClose:[100,98,95,97][i]}))};
 const read=(ix=stock,v=[4,7,5,10])=>closeIndexPath(ix,v,{day:dates[3]},dates[2],at);
 const r=read();
 assert.equal(r.peakDate,dates[0]);
 assert.equal(r.troughDate,dates[2]);
 assert.equal(r.quantityRatio,2);
 assert.equal(r.volumeRatio,null);
 assert.equal(r.classification,'unknown');
 assert.equal(r.confirmationSessions,1);
 assert.equal(r.candidateFactor.id,'22.b:0.1.0');
 assert.equal(r.candidateFactor.consumer,'src/core/close-shanghai-index.js#closeIndexPath');
 assert.equal(r.candidateFactor.status,'descriptive-unvalidated');
 assert.equal(r.candidateFactor.preregistered,false);
 assert.equal(r.candidateFactor.holdoutInspected,false);
 assert.equal(r.candidateFactor.trialBudgetConsumed,false);
 assert.equal(r.candidateFactor.shadowWorkerEligible,false);
 assert.equal(r.candidateFactor.promotionEligible,false);
 assert.equal(r.canTrade,false);
 assert.equal(r.canNotify,false);
 assert.equal(read(stock,[4,7,0,10]).quantityRatio,null);
 assert.equal(read({...stock,retrievedAt:at+1}),null);
 assert.equal(read({...stock,records:stock.records.filter((_,i)=>i!==1)}),null);
});

test('close flow rejects a THS composite without the independent close and never treats estimated amounts as reported',async t=>{
 const {collectContext}=require('../src/core/close-stock-context');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'flow-input-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,code+'.json');
 fs.writeFileSync(file,JSON.stringify({kind:'ths-close-input-v1',code,day}),{mode:0o600});
 await assert.rejects(collectContext(dir,day,code,'flow',null),/独立收盘行情/);
 fs.writeFileSync(file,JSON.stringify({code,amountMethod:'close-times-volume-estimate',amountUnit:'CNY',
  rows:[{date:day,amount:1,close:10}]}));
 await assert.rejects(collectContext(dir,day,code,'flow'),/实报成交额/);
 assert.deepEqual(fs.readdirSync(dir),[code+'.json']);
});
