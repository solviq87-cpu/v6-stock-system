'use strict';
/**
 * V6 all-matches read-only projection over one *completed* quantPicksScan pass.
 * An optional public display archive survives restarts. Page reads never scan, publish, trade,
 * send notifications, or mutate the existing account/audit state.
 *
 * This data covers the six rules evaluated by quantPicksScan, NOT all V6 strategy
 * systems. It cannot be advertised as a complete all-strategy market universe.
 */
const crypto = require('node:crypto');
const {MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {maskRejectedMultiples,quoteTurnoverPercent,quoteMeasureFields,volumeAtRead,quoteObservationView}=require('./quote-observation-view');
const fs = require('node:fs');
const path = require('node:path');
const MAX_STOCKS = 8000;
const MAX_PAGE = 100;
const MAX_ARCHIVE_BYTES=16*1024*1024;
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const archiveDigest=body=>digest(JSON.stringify(body));
const archiveOptions={maxBytes:MAX_ARCHIVE_BYTES,localOnly:true,rejectPublic:true,requireMode600:true};

function finite(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
function short(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}
function stockCode(v) {
  return typeof v === 'string' && /^\d{6}$/.test(v) ? v : '';
}
// Only retain typed public measurements, never arbitrary archive payloads.
// Prior six-condition rows used volRatio for the turnover-based rule.
function frozenVolume(item,asOf){
 const v=item.volumeStats;
 const measured=v?.unit==='shares'&&Number.isSafeInteger(v.quoteAt)&&v.quoteAt>0&&v.quoteAt===item.quoteAt;
 // The legacy alias applies only to rows predating typed measurements.
 // A rejected volume observation cannot be relabelled as a turnover multiple.
 const legacy=!Object.hasOwn(item,'volumeStats')&&!Object.hasOwn(item,'volumeRatio');
 const turnoverRatio=finite(item.turnoverRatio??(legacy?item.volRatio:null));
 if(!measured)return {turnoverRatio,volumeRatio:null,volRatio:null,volumeStats:null};
 const numbers=['avgVolume5','avgVolume10','avgVolume20','tradingMinutes','observedRatio',
  'averageVolume5To20','amountMultiple','avgTurnover5','turnoverMultiple','historyReceivedAt'];
 // Check the original row before projection drops any negative declarations.
 const q=quoteObservationView(item,asOf);
 const minutes=require('./stock-measurements').tradingMinutes(v.quoteAt);
 const aligned=v.tradeDate===q.tradeDate&&minutes>0&&v.tradingMinutes===+minutes.toFixed(6)&&
  (item.volumeRatio===undefined||item.volumeRatio===item.volRatio)&&
  finite(item.volRatio)!==null&&item.volRatio>=0&&item.volRatio===v.observedRatio&&
  (v.historyReceivedAt==null||Number.isSafeInteger(v.historyReceivedAt)&&v.historyReceivedAt>0&&v.historyReceivedAt<=v.quoteAt);
 const live=aligned&&minutes<240&&v.status==='intraday'&&q.missingReason===null&&v.liveVolumeRatio===item.volRatio;
 const close=aligned&&v.status==='close'&&minutes===240&&v.liveVolumeRatio==null&&v.dayVolumeMultiple===item.volRatio&&
  (q.missingReason===null||q.missingReason==='stale-original-time')&&q.receivedAt!==null;
 const ratio=live||close?item.volRatio:null;
 const rejected=ratio===null&&(v.status==='intraday'||v.status==='close');
 const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)?x:null;
 return {turnoverRatio,volRatio:ratio,volumeRatio:ratio,volumeStats:Object.freeze({
  ...Object.fromEntries(numbers.map(k=>[k,finite(v[k])])),unit:'shares',quoteAt:finite(v.quoteAt),
  tradeDate:day(v.tradeDate),historyThrough:day(v.historyThrough),
  historySource:['tx','em','ths'].includes(v.historySource)?v.historySource:null,
  liveVolumeRatio:live?ratio:null,dayVolumeMultiple:close?ratio:null,
  status:live?'intraday':close?'close':v.status==='stale'?'stale':'unavailable',
  volumeChange:ratio!==null&&['放量','缩量','持平'].includes(v.volumeChange)?v.volumeChange:null,
  priceChange:['上涨','下跌','平盘'].includes(v.priceChange)?v.priceChange:null,
  reason:rejected?'量比与行情时点或原测量不一致':short(v.reason,100)||null
 })};
}
function project(item,asOf) {
  if (!item || typeof item !== 'object') return null;
  item=maskRejectedMultiples(item);
  const profitKnown=finite(item.profitRatio)!==null&&item.profitRatio>=0&&item.profitRatio<=1&&
    ['snapshot-ratio','snapshot-percent','turnover-model'].includes(item.profitRatioBasis);
  const code=stockCode(item.code);
  if (!code) return null;
  const hit=Array.isArray(item.hit) ? item.hit.slice(0,64).map(x=>{
    if (typeof x === 'string') return {id:'',text:short(x,250)};
    return { id: x?.id==null?'':short(String(x.id),32), text:short(x?.text,250) };
  }).filter(x=>x.id||x.text) : [];
  return Object.freeze({
    code,name:short(item.name,100),sector:short(item.sector,80),
    price:finite(item.price),pct:finite(item.pct),score:finite(item.score),
    ...quoteMeasureFields(item),
    turnover:quoteTurnoverPercent(item),...frozenVolume(item,asOf),
    profitRatio:profitKnown?item.profitRatio:null,profitRatioBasis:profitKnown?item.profitRatioBasis:null,
    receivedAt:finite(item.receivedAt),amountYuan:finite(item.amountYuan),volumeLots:finite(item.volumeLots),
    priceBasis:item.priceBasis==='unadjusted'?'unadjusted':null,
    ...(['previous-settled-session','forming-session'].includes(item.historyScope)&&['tx','em','ths'].includes(item.historySource)?
      {historyScope:item.historyScope,historySource:item.historySource}:{}),
    historyStorage:['memory','disk'].includes(item.historyStorage)?item.historyStorage:null,
    historyReceivedAt:Number.isSafeInteger(item.historyReceivedAt)&&item.historyReceivedAt>0?item.historyReceivedAt:null,
    historyThrough:typeof item.historyThrough==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(item.historyThrough)?item.historyThrough:null,
    quoteAt:finite(item.vendorQuoteAt??item.quoteAt??item.quoteTimestamp),
    quoteSource:short(item.quoteSource||item.source,80)||null,
    riskLevel:short(item.riskLevel,60),blocked:item.blocked===true,
    hit:Object.freeze(hit.map(x=>Object.freeze(x))),
    hitIds:Object.freeze(hit.map(x=>x.id).filter(Boolean))
  });
}
// Bind every page to the original stock batch, including rows not on page one.
// A scan time alone cannot date legacy records or prove a same-day observation.
function frozenScanDay(coverage,asOf,rows){
  const {MAX_MARKET_INSTANT,aShareCalendarDate}=require('./a-share-calendar');
  const at=coverage?.stockSnapshotAt;
  if(!at||at>asOf||asOf>MAX_MARKET_INSTANT)return null;
  const day=aShareCalendarDate(at);
  if(day!==aShareCalendarDate(asOf))return null;
  return rows.every(row=>Number.isSafeInteger(row.quoteAt)&&row.quoteAt>0&&row.quoteAt<=at&&
    aShareCalendarDate(row.quoteAt)===day&&Number.isSafeInteger(row.receivedAt)&&
    row.receivedAt>=row.quoteAt&&row.receivedAt<=at&&row.quoteSource)?day:null;
}
function createV6MatchesSnapshotStore({file,historyRoot,onError=()=>{}}={}){
  let active=null,restoring=false,archiveStatus='memory-only',readFailed=false;
  // Cursor IDs rotate on restart. Only a successfully persisted or verified
  // v2 body can link a pool publication across process lifetimes.
  let priorDigest=null,archiveChecksum=null;
  const archiveReceipt=()=>({archiveStatus,...(archiveChecksum?{matchArchiveChecksum:archiveChecksum}:{})});
  function guardArchive(){
    // The independent rollback copy must not alias this snapshot.
    // Refuse to replace a file modified outside the active store.
    if(priorDigest===null){
      if(fs.lstatSync(file,{throwIfNoEntry:false}))throw Error('snapshot unexpectedly created');
      return;
    }
    const {raw,stat}=require('./bounded-evidence-json').readBoundedEvidenceBytes(file,archiveOptions);
    if(stat.nlink!==1n||digest(raw)!==priorDigest)throw Error('snapshot changed');
  }
  function publish({items,asOf,totalScanned,board,evidence={},persist=true},beforeActivate){
    if(board!=='all')return {ok:false,error:'only all-board snapshots are supported'};
    if(!Array.isArray(items)||items.length>MAX_STOCKS||
       !Number.isSafeInteger(asOf)||asOf<=0||asOf>MAX_MARKET_INSTANT||
       !Number.isSafeInteger(totalScanned)||totalScanned<items.length){
      return {ok:false,error:'invalid complete scan evidence'};
    }
    const scanCoverage=evidence.scanCoverage==null?null:require('./candidate-scan-coverage')
      .quantCoverage(evidence.scanCoverage,totalScanned,evidence.hotSectorsReady,
        evidence.scanCoverage.zeroHitsVerified===true?items.length:undefined);
    if(evidence.scanCoverage!=null&&(!scanCoverage||!totalScanned||scanCoverage.stockSnapshotAt>asOf||
        scanCoverage.reportedHits!==undefined&&scanCoverage.reportedHits!==items.length))
      return {ok:false,error:'invalid scan denominator'};
    // Completion order is not market order. Keep the current page set (and
    // its cursor) when an earlier scan or an earlier batch finishes late.
    const batchAt=scanCoverage?.stockSnapshotAt,priorAt=active?.scanCoverage?.stockSnapshotAt;
    if(active&&(asOf<active.asOf || (priorAt&&batchAt&&batchAt<priorAt))){
      return {ok:false,status:'superseded',error:'拒绝以较早扫描或行情批次覆盖当前快照'};
    }
    const map=new Map();
    for(const raw of items){
      const item=project(raw,asOf);
      if(!item) return {ok:false,error:'invalid stock record'};
      if(!Array.isArray(raw.hit)||!item.hit.length||
         item.hit.length!==raw.hit.length||new Set(item.hitIds).size!==item.hit.length||
         item.hit.some(h=>!/^[1-6]$/.test(h.id)||!h.text.trim()))
        return {ok:false,error:'命中证据缺失或条件重复'};
      if(map.has(item.code))return {ok:false,error:'duplicate stock code in completed scan'};
      map.set(item.code,item);
    }
    const rows=Object.freeze([...map.values()]);
    const snapshotDay=frozenScanDay(scanCoverage,asOf,rows);
    if(scanCoverage?.completeForScope&&!snapshotDay)return {ok:false,error:'invalid complete scan clocks'};
    const snapshot=Object.freeze({
      id:crypto.randomBytes(12).toString('hex'),asOf,totalScanned,scanCoverage,
      snapshotDay,
      totalStocks:rows.length,
      totalSignals:rows.reduce((n,x)=>n+x.hit.length,0),
      scope:'quant-picks-six-rules',
      coverage:Object.freeze({candidateUniverse:'server-available-stocks',
        fullMarketCertified:false,allStrategyEngines:false,
        rule5:evidence.hotSectorsReady===true?'available':'not-evaluated'}),
      // A complete scan of this particular six-rule system only.
      rows
    });
    // Projection can outlive a tick. Check the producer's original batch at
    // activation, before replacing the current cursor or persisting any rows.
    if(beforeActivate!==undefined&&beforeActivate()!==true)
      return {ok:false,status:'withdrawn',error:'行情已更新，保留上一批快照'};
    active=snapshot;
    if(!restoring){archiveStatus='memory-only';archiveChecksum=null;}
    if(file&&!restoring&&persist){
      try{
        if(readFailed)throw Error('preserve unreadable snapshot');
        const body={schemaVersion:2,asOf,totalScanned,rows,
          evidence:{hotSectorsReady:evidence.hotSectorsReady===true,scanCoverage}};
        const checksum=archiveDigest(body),text=JSON.stringify({...body,checksum});
        if(Buffer.byteLength(text)>MAX_ARCHIVE_BYTES)throw Error('snapshot too large');
        fs.mkdirSync(path.dirname(file),{recursive:true});
        // Two first writers can both observe ENOENT before either rename.
        // Keep the guard through staged writes, rename and any rollback.
        const guard=require('./account-process-lock').acquireAccountGuard(file,'命中快照正在写入');
        try{
          require('../server/settings-paths').writePrivateSettings(file,text,{beforeRename:guardArchive});
        }finally{fs.closeSync(guard);}
        priorDigest=digest(text);
        archiveChecksum=checksum;
        archiveStatus='saved';
        if(historyRoot&&snapshotDay){
          try{require('./strategy-match-receipts').recordQuant(historyRoot,snapshot,checksum);}
          catch{onError('v6-matches-history-write');}
        }
      }catch{
        archiveStatus='save-failed';
        onError('v6-matches-display-snapshot-write');
      }
    }
    return {ok:true,snapshotId:snapshot.id,...archiveReceipt(),totalStocks:rows.length,totalSignals:snapshot.totalSignals};
  }
  function page({limit=50,cursor=''}={}){
    const readAt=Date.now();
    if(!active) return {ok:false,...(readFailed?{archiveStatus:'read-failed'}:{}),status:'not-ready',error:readFailed?'命中库原档未通过校验，须先核对原件':'尚无已完成的量化六条件扫描快照',scope:'quant-picks-six-rules'};
    if(typeof limit!=='number'||!Number.isSafeInteger(limit)||limit<1||limit>MAX_PAGE)
      return {ok:false,status:'invalid-limit',error:'limit必须为1至100的整数'};
    if(typeof cursor!=='string'||cursor.length>120)
      return {ok:false,status:'invalid-cursor',error:'cursor格式错误'};
    let offset=0;
    if(cursor){
      try{
        if(!/^[A-Za-z0-9_-]{8,120}$/.test(cursor))throw Error('syntax');
        const decoded=Buffer.from(cursor,'base64url').toString('utf8');
        if(Buffer.from(decoded).toString('base64url')!==cursor)throw Error('noncanonical');
        const m=/^([a-f0-9]{24}):([1-9]\d*)$/.exec(decoded);
        if(!m)throw Error('syntax');
        if(m[1]!==active.id)return {ok:false,status:'snapshot-changed',error:'快照已更新，请从第一页重新读取',snapshotId:active.id};
        offset=Number(m[2]);
        if(!Number.isSafeInteger(offset)||offset<1||offset>=active.rows.length)throw Error('range');
      }catch{
        return {ok:false,status:'invalid-cursor',error:'cursor格式或偏移无效'};
      }
    }
    const archived=archiveStatus==='restored'||archiveStatus==='restored-legacy';
    const end=Math.min(active.rows.length,offset+limit);
    const hasMore=end<active.rows.length;
    const nextCursor=hasMore?Buffer.from(active.id+':'+end).toString('base64url'):null;
    return {
      ok:true,source:'quant-picks-scan',scope:active.scope,...archiveReceipt(),
      matchListComplete:true,completeForScope:active.scanCoverage?.completeForScope===true,liveCertified:false,
      scanCoverage:active.scanCoverage,
      coverage:active.coverage,
      snapshotId:active.id,snapshotDay:active.snapshotDay,asOf:active.asOf,totalScanned:active.totalScanned,
      totalStocks:active.totalStocks,totalSignals:active.totalSignals,
      offset,limit,items:active.rows.slice(offset,end).map(row=>volumeAtRead(row,readAt,archived)),hasMore,nextCursor
    };
  }
  if(file){
    try{
      const {data,stat,raw}=require('./bounded-evidence-json').readBoundedJsonEvidence(file,archiveOptions);
      priorDigest=digest(raw);
      if(stat.nlink!==1n||![1,2].includes(data?.schemaVersion)||data.asOf>Date.now())
        throw Error('invalid snapshot schema');
      const {checksum,...body}=data;
      if(data.schemaVersion===2?checksum!==archiveDigest(body):checksum!==undefined)
        throw Error('invalid snapshot checksum');
      archiveStatus=data.schemaVersion===2?'restored':'restored-legacy';
      restoring=true;
      const result=publish({items:data.rows,asOf:data.asOf,totalScanned:data.totalScanned,board:'all',evidence:data.evidence||{}});
      if(!result.ok)throw Error('invalid snapshot records');
      if(data.schemaVersion===2)archiveChecksum=checksum;
    }catch(error){
      if(error.code!=='ENOENT'){
        readFailed=true;
        onError('v6-matches-display-snapshot-read');
      }
    }
    finally{restoring=false;}
  }
  return {publish,page};
}
module.exports={createV6MatchesSnapshotStore,MAX_STOCKS,MAX_PAGE};
