'use strict';
// Run only inside the original admitted research worker. No market collection,
// notification, account operation or provider certification belongs here.
const cache=require('../strategy/persistent-research-cache');
const {dailyEvidenceAvailable,firstDailyObservation}=require('../core/kline-source-continuity');
// Never reuse the chart projection for accounting. It intentionally omits
// session status and observation clocks. Both views verify the same bytes.
const {adaptMemoryResearch,validateLedgerMetadata}=require('../strategy/cached-kline-adapter');
const researchCache=cache.createPersistentResearchCache(adaptMemoryResearch);
const ledgerCache=cache.createPersistentResearchCache((code,payload,options)=>
 adaptMemoryResearch(code,payload,{...options,ledger:true}));
const validCodes=codes=>Array.isArray(codes)&&codes.length<=100&&codes.every(c=>(typeof c==="string"||Number.isSafeInteger(c))&&/^\d{6}$/.test(String(c)));
function authorize(beforeCommit){
 if(typeof beforeCommit!=='function'||beforeCommit()!==true)
  throw Object.assign(Error('研究编辑授权已变化，未继续保存'),{code:'WORKSPACE_AUTHORIZATION'});
}
function snapshotInputs(codes,klines,receipts,research){
 return [...new Set(codes.map(String))].map(code=>{
  const chart=klines.get(code);
  const k=chart??research?.cachedDaily?.(code);
  if(!k)return {code,missing:true};
  // Do not copy arbitrary in-memory attachments or unbounded histories into a
  // worker. The original adapter still validates every retained row and clock.
  if(!Array.isArray(k.rows)||k.rows.length<27||k.rows.length>500)return {code,invalid:true};
  // Inspect original metadata before the disk projection drops provider
  // aliases. A chart may retain QFQ, but cannot become a raw ledger input.
  if(require('../core/kline-source-continuity').dailyKlineMetadataValid(k,{expectedBasis:'unadjusted'})){
   try{validateLedgerMetadata(k);}catch{return {code,invalid:true};}
  }
  const received=k.receivedAt??k.observedAt;
  if(!dailyEvidenceAvailable(k,received)||
     require('../strategy/historical-receipt-validation').dailyMetadataError(k,[],{code,cutoff:received})||
     !require('../core/historical-market-receipt').historicalReceiptOK(k,received))return {code,invalid:true};
  const snapshot={};
  for(const key of ['code','symbol','market','exchange','name','rows','adjust','adjustment','priceBasis','frequency','period','volumeUnit','sharesPerLot','amountUnit','amountMethod','volumeStatus','volumeUnitConflict','isST','suspended','tradable','provider',
   'originalArchive','observationHash','complete','finalized','observedAt','receivedAt','source','src','origin'])if(k[key]!==undefined)snapshot[key]=k[key];
  if(k.priceAdjustment!==undefined)snapshot.priceAdjustment={mode:k.priceAdjustment?.mode};
  if(k.feed!==undefined)snapshot.feed=Object.fromEntries(['source','symbol','code','market','exchange'].filter(key=>k.feed?.[key]!==undefined).map(key=>[key,k.feed[key]]));
  return {code,snapshot,cachedAt:chart?(receipts.get(code)||0):k.cachedAt};
 });
}
// Research snapshots do not become independent trusted archives on save.
// Resolve the current original again in the worker, never in the HTTP loop.
function matchesArchive(root,code,hash,at,bars,audit){
 if(!root||!hash)return false;
 const current=require('./repair-pattern-observation-reader').createRepairObservationReader({root,closeReview:true}).read(code);
 return current?.observationHash===hash&&current.readMeta.snapshot.receivedAt===at&&
  (audit?.lastAmountStatus!=='reported'||current.readMeta.snapshot.amountMethod==='reported'&&
    current.rows.at(-1).amount===audit.lastAmountYuan)&&
  current.rows.length===bars.length&&current.rows.every((row,i)=>{
   const b=bars[i];
   return (b.volumeShares??b.volume)===row.volume&&(!Object.hasOwn(b,'amount')||b.amount===row.amount)&&
    ['date','open','high','low','close','provider','priceBasis','knownAt','firstObservedAt','priceKnownAt'].every(k=>row[k]===b[k]);
  });
}
function currentArchive(stock,root){
 const audit=stock.dataAudit;
 return !audit?.observationHash||matchesArchive(root,stock.symbol,audit.observationHash,audit.observedAt,stock.bars,audit);
}
const archiveError='原观察版本、逐日时间或行情已变化，请重新读取';
function runDiskOperation(p,{beforeCommit,storage=p.operation==='ledger'?ledgerCache:researchCache,saveScreen,now=Date.now()}={}){
 if(!['save','scan','ledger'].includes(p.operation)||p.codes!==undefined&&!validCodes(p.codes))throw Error('磁盘研究参数无效');
 if(p.operation==='save'){
  if(!p.codes?.length||!Array.isArray(p.entries)||p.entries.length>100)throw Error('磁盘研究参数无效');
  const requested=[...new Set(p.codes.map(String))];
  if(requested.length!==p.entries.length||requested.some((code,i)=>p.entries[i]?.code!==code))
   throw Error('磁盘研究参数与待保存证券范围不一致');
  const saved=[],skipped=[];
  for(const [index,item] of p.entries.entries()){
   authorize(beforeCommit);
   if(item.missing){skipped.push({code:item.code,reason:'内存K线不存在'});continue;}
   if(item.invalid){skipped.push({code:item.code,reason:'内存K线长度或结构无效'});continue;}
   const k=item.snapshot;
   if(k?.originalArchive&&!matchesArchive(p.observationRoot,item.code,k.observationHash,k.receivedAt,k.rows)){
    skipped.push({code:item.code,reason:archiveError});continue;
   }
   try{saved.push(storage.store(p.root,{code:item.code,snapshot:item.snapshot,cachedAt:item.cachedAt,origin:'imported'},{beforeCommit}));}
   catch(error){
    if(error.code==='WORKSPACE_AUTHORIZATION')throw error;
    if(error.code==='CACHE_PUBLICATION_UNCONFIRMED'){
     // Publication is irreversible evidence, not a failed pre-write. Never
     // silently restore older bytes or continue this uncertain storage batch.
     skipped.push({code:item.code,outcome:'publication-unconfirmed',
      reason:'缓存已发布，但持久性或清理未确认；保留现存字节并暂停本批'});
     for(const later of p.entries.slice(index+1))skipped.push({code:later.code,outcome:'not-attempted',reason:'本批已暂停，须先核对前次发布状态'});
     return {ok:false,httpStatus:503,code:'CACHE_PUBLICATION_UNCONFIRMED',verifiedLive:false,saved,skipped,
      published:[{...error.receipt,durability:'unconfirmed'}],error:'缓存发布后状态未确认，须核对现存档案；未回退或继续提交'};
    }
    skipped.push({code:item.code,reason:'缓存证据无效或保存未确认，未回退现存档案'});
   }
  }
  return {ok:true,verifiedLive:false,readbackCount:saved.length,saved,skipped};
 }
 const codes=p.codes??storage.list(p.root,{limit:50});
 if(!validCodes(codes))throw Error('磁盘研究参数无效');
 const stocks=[],skipped=[];
 for(const code of [...new Set(codes.map(String))]){
  authorize(beforeCommit);
  const item=storage.read(p.root,code,{now});
  if(item.stock&&!currentArchive(item.stock,p.observationRoot)){skipped.push({code,reason:archiveError});continue;}
  if(item.stock)stocks.push(item.stock);else skipped.push({code,reason:item.error});
 }
 if(p.operation==='ledger'&&skipped.length)return {ok:false,error:'历史样本不完整，拒绝回测。'+skipped[0].code+' '+skipped[0].reason,skipped};
 if(!stocks.length)return {ok:false,error:'没有合格磁盘K线',skipped};
 // Only on an explicit request. Never fill a missing session or drop a
 // security, and never move the last session back to hide a stale member.
 let window;
 if(p.operation==='ledger'){
  const first=stocks.map(s=>s.bars[0].date),last=stocks.map(s=>s.bars.at(-1).date);
  if(new Set(last).size!==1)return {ok:false,error:'证券末次交易日不同，请核对停牌或历史缺口后再回测'};
  if(!p.commonWindow&&new Set(first).size!==1)return {ok:false,error:'历史起点不同，请核对后选择按共同交易日回测'};
  if(p.commonWindow===true){
   const from=first.slice().sort().at(-1),to=last[0];
   const {readResearchCalendar}=require('../core/research-calendar-source');
   const {createTradingCalendar}=require('../core/trading-calendar');
   for(const [i,stock] of stocks.entries()){
    const receipt=readResearchCalendar({symbol:stock.symbol,asOf:now,calendarFile:p.calendarFile});
    if(receipt.status!=='available')return {ok:false,error:'研究日历不可用，未执行共同区间回测'};
    const bars=stock.bars.filter(b=>b.date>=from);
    if(bars.length<29||bars[0].date!==from)return {ok:false,error:'共同交易日不足或缺少起点，不能回测'};
    try{createTradingCalendar(receipt.calendar).assertDates(bars.map(b=>b.date));}
    catch{return {ok:false,error:'共同区间内交易日不完整，拒绝补值或跳过缺失交易日'};}
    stocks[i]={...stock,bars};
   }
   window={from,to,sessions:stocks[0].bars.length,inputs:stocks.map((s,i)=>({symbol:s.symbol,from:first[i]}))};
  }
 }
 if(p.operation==='ledger'){
  const error=require('../strategy/research-upload-validator').validateLedgerUpload({
   stocks,strictLedgerEvidence:true,strictHistoricalStatus:true},{now});
  if(error)return {ok:false,error,...(window?{window}:{})};
 }
 const cacheEvidence=withObservationCounts(cacheInputs(stocks),stocks);
 const result=calculate(p.operation,p.operation==='scan'?{stocks}:{stocks,start:27,topN:3,strictHistoricalStatus:true},
   p.workspaceRoot,'persisted-unverified-cache',beforeCommit,saveScreen);
 return {ok:true,verifiedLive:false,provenance:'persisted-unverified-cache',cacheEvidence,...(window?{window}:{}),selected:codes.length,
  accepted:stocks.length,skipped,warning:'磁盘缓存不是实时行情；没有验证真实供应商及成交可行性',result};
}
function calculate(operation,options,root,provenance,beforeCommit,saveScreen){
 authorize(beforeCommit);
 const result=operation==='scan'?require('../strategy/universe-scanner').scanUniverse({...options,now:Date.now(),maxAgeMs:86400000}):
  require('../strategy/position-ledger-backtest').ledgerBacktest(options);
 authorize(beforeCommit);
 if(operation==='scan')result.workspace=saveScreen(root,result,provenance,{beforeCommit});
 return result;
}
function runInputOperation({operation,options,workspaceRoot,metadata,observationRoot},{beforeCommit,saveScreen}){
 if(!['scan','ledger'].includes(operation)||!['server-memory-cache-unverified','user-uploaded-unverified'].includes(metadata.provenance))
  throw Error('研究范围无效');
 try{
  if(metadata.provenance==='server-memory-cache-unverified'&&operation==='scan'){
   const stocks=options.stocks.filter(stock=>currentArchive(stock,observationRoot));
   if(stocks.length!==options.stocks.length){
    const skipped=metadata.skipped.concat(options.stocks.filter(s=>!stocks.includes(s)).map(s=>({code:s.symbol,reason:archiveError})));
    if(!stocks.length)return {ok:false,error:archiveError,skipped};
    options={...options,stocks};
    metadata={...metadata,skipped,accepted:stocks.length,cacheEvidence:cacheInputs(stocks)};
   }
  }
  const cacheEvidence=metadata.cacheEvidence&&withObservationCounts(metadata.cacheEvidence,options.stocks);
  const result=calculate(operation,options,workspaceRoot,metadata.provenance,beforeCommit,saveScreen);
  return {...metadata,...(cacheEvidence?{cacheEvidence}:{}),
   ok:true,verifiedLive:false,result};
 }catch(error){
  if(error.code==='WORKSPACE_AUTHORIZATION')return {ok:false,httpStatus:403,error:'研究授权已变化'};
  return {ok:false,error:String(error.message||error).slice(0,240)};
 }
}
function withObservationCounts(inputs,stocks){
 return inputs.map((entry,i)=>{
  const stock=stocks[i];
  if(entry.symbol!==(stock.symbol||stock.code)||entry.bars!==stock.bars.length)throw Error('日线范围与回执不一致');
  const firstObservations={sameDay:0,late:0,missing:0};
  for(const bar of stock.bars){
   const status=firstDailyObservation(bar,entry.observedAt);
   if(status==='invalid')throw Error('逐日首次观测时间与日线收盘或原始接收时间冲突');
   firstObservations[status]++;
  }
  return {...entry,firstObservations};
 });
}
function cacheInputs(stocks){
 return stocks.map(s=>({symbol:s.symbol,...(s.dataAudit?.observationHash?{observationHash:s.dataAudit.observationHash}:{}),lastClose:s.bars.at(-1).close,
  priceBasis:s.priceBasis??(s.bars.every(b=>b.priceBasis==='unadjusted')?'unadjusted':null),provider:s.dataAudit?.provider??null,observedAt:s.dataAudit?.observedAt??null,
  ...(s.dataAudit?.lastAmountStatus?{lastAmount:{status:s.dataAudit.lastAmountStatus,
   method:s.dataAudit.lastAmountMethod,yuan:s.dataAudit.lastAmountYuan}}:{}),
  ...(s.bars.at(-1).volumeShares!=null?{lastVolumeShares:s.bars.at(-1).volumeShares}:{}),
  from:s.bars[0].date,to:s.bars.at(-1).date,bars:s.bars.length}));
}
module.exports={runInputOperation,cacheInputs,validCodes,snapshotInputs,runDiskOperation};
