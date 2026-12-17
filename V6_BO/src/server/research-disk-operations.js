'use strict';
// Run only inside the original admitted research worker. No market collection,
// notification, account operation or provider certification belongs here.
const cache=require('../strategy/persistent-research-cache');
const validCodes=codes=>Array.isArray(codes)&&codes.length<=100&&codes.every(c=>(typeof c==="string"||Number.isSafeInteger(c))&&/^\d{6}$/.test(String(c)));
function authorize(beforeCommit){
 if(typeof beforeCommit!=='function'||beforeCommit()!==true)
  throw Object.assign(Error('研究编辑授权已变化，未继续保存'),{code:'WORKSPACE_AUTHORIZATION'});
}
function snapshotInputs(codes,klines,receipts){
 return [...new Set(codes.map(String))].map(code=>{
  const k=klines.get(code);
  if(!k)return {code,missing:true};
  // Do not copy arbitrary in-memory attachments or unbounded histories into a
  // worker. The original adapter still validates every retained row and clock.
  if(!Array.isArray(k.rows)||k.rows.length<27||k.rows.length>500)return {code,invalid:true};
  const snapshot={};
  for(const key of ['code','symbol','name','rows','adjust','adjustment','priceBasis','frequency','period',
   'complete','finalized','observedAt','receivedAt','source','src','origin'])if(k[key]!==undefined)snapshot[key]=k[key];
  if(k.priceAdjustment!==undefined)snapshot.priceAdjustment={mode:k.priceAdjustment?.mode};
  if(k.feed!==undefined)snapshot.feed={source:k.feed?.source};
  return {code,snapshot,cachedAt:receipts.get(code)||0};
 });
}
function runDiskOperation(p,{beforeCommit,storage=cache,saveScreen}={}){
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
  return {ok:true,verifiedLive:false,saved,skipped};
 }
 const codes=p.codes??storage.list(p.root,{limit:50});
 if(!validCodes(codes))throw Error('磁盘研究参数无效');
 const stocks=[],skipped=[];
 for(const code of [...new Set(codes.map(String))]){
  authorize(beforeCommit);
  const item=storage.read(p.root,code,{now:Date.now()});
  if(item.stock)stocks.push(item.stock);else skipped.push({code,reason:item.error});
 }
 if(p.operation==='ledger'&&skipped.length)return {ok:false,error:'历史样本不完整，拒绝回测',skipped};
 if(!stocks.length)return {ok:false,error:'没有合格磁盘K线',skipped};
 const result=p.operation==='scan'?require('../strategy/universe-scanner').scanUniverse({stocks,now:Date.now(),maxAgeMs:86400000}):
  require('../strategy/position-ledger-backtest').ledgerBacktest({stocks,start:27,topN:3});
 authorize(beforeCommit);
 if(p.operation==='scan')result.workspace=saveScreen(p.workspaceRoot,result,'persisted-unverified-cache',{beforeCommit});
 return {ok:true,verifiedLive:false,provenance:'persisted-unverified-cache',selected:codes.length,
  accepted:stocks.length,skipped,warning:'磁盘缓存不是实时行情；没有验证真实供应商及成交可行性',result};
}
module.exports={validCodes,snapshotInputs,runDiskOperation};
