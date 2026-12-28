'use strict';
const {priceToTickCents,roundToTickCents}=require('./a-share-price-limit');
// Describe the inputs the paper engine actually used, without certifying the feed.
const validTime=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15;
const at=v=>validTime(v)?v:null;
const clip=(v,n)=>typeof v==='string'?v.slice(0,n):null;
function boundedJson(value){
 const seen=new Set();let nodes=0;
 function walk(v,depth){
  if(++nodes>200||depth>8)throw Error('成交字段来源超出边界');
  if(v===null||typeof v==='boolean')return;
  if(typeof v==='number'&&Number.isFinite(v))return;
  if(typeof v==='string'&&v.length<=240)return;
  if(!v||typeof v!=='object'||Array.isArray(v)||seen.has(v))throw Error('成交字段来源不是受限JSON');
  seen.add(v);for(const [key,item] of Object.entries(v)){if(['__proto__','constructor','prototype'].includes(key))throw Error('成交字段来源键无效');walk(item,depth+1);}seen.delete(v);
 }
 walk(value,0);if(Buffer.byteLength(JSON.stringify(value),'utf8')>8192)throw Error('成交字段来源超过8KiB');
}
const keys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===allowed.length&&allowed.every(k=>Object.hasOwn(v,k));
const recordKeys=['origin','source','sourceTruncated','mode','modeTruncated','quoteAt','receivedAt','rowQuoteAt','rowReceivedAt','timeScope'];
function validOrigin(v,price=false){
 return v&&['S.stocks','S.lastPx.wireQuote'].includes(v.origin)&&(price?v.timeScope==='price-observation':v.timeScope==='row-metadata-only')&&
  (v.source===null||typeof v.source==='string'&&v.source.length<=80)&&typeof v.sourceTruncated==='boolean'&&
  (v.mode===null||typeof v.mode==='string'&&v.mode.length<=80)&&typeof v.modeTruncated==='boolean'&&
  [v.quoteAt,v.receivedAt,v.rowQuoteAt,v.rowReceivedAt].every(t=>t===null||validTime(t))&&
  (price||v.quoteAt===null&&v.receivedAt===null);
}
// Accept provider decimal strings without coercing booleans, arrays or hex.
// Preserve the raw input in the fill record; historical validation stays unchanged.
function executionPreClose(raw){
 if(typeof raw==='string'){
  if(raw.length>120||!/^\d+(?:\.\d+)?$/.test(raw.trim()))return null;
  raw=Number(raw);
 }
 return Number.isFinite(raw)&&raw>0?raw:null;
}
// Preserve v1 engine rows verbatim. Provider units must survive the wire cache
// and the ledger. A conflicting declaration cannot supply execution capacity.
function executionVolume(stock){
 const rawValue=stock.volume;
 if(!Number.isFinite(rawValue)||rawValue<=0||stock.volumeUnitConflict===true)return null;
 const legacy=!Object.hasOwn(stock,'volumeUnit');
 if(legacy&&(stock.volumeShares!=null||stock.sharesPerLot!=null))return null;
 const rawUnit=legacy?'engine-100-share-lot':stock.volumeUnit;
 const lots=legacy||rawUnit==='lots'||rawUnit==='手';
 if(!lots&&!['shares','share','股'].includes(rawUnit))return null;
 const value=legacy?rawValue*100:require('./quote-observation-view').quoteMeasureFields(stock).volumeShares;
 if(!Number.isSafeInteger(value)||value<=0)return null;
 return {value,rawValue,rawUnit,unit:'shares',calculation:lots?'rawValue * 100':'rawValue'};
}
function validVolume(volume,version){
 if(version===1)return Number.isFinite(volume.rawValue)&&volume.rawValue>0&&volume.value===volume.rawValue*100&&
   volume.rawUnit==='engine-100-share-lot'&&volume.unit==='shares'&&volume.calculation==='rawValue * 100';
 const measured=executionVolume({volume:volume.rawValue,volumeUnit:volume.rawUnit});
 return !!measured&&measured.value===volume.value&&volume.unit===measured.unit&&volume.calculation===measured.calculation;
}
const legacyLimitCalculation='Math.round(preClose * (1 +/- limitPct) * 100) / 100';
// Keep the original board rate. New cent-aligned rows use the shared decimal
// tick rule. Old receipts and non-stock precision remain reproducible.
function executionLimits(previous,limitPct,legacy=false){
 const cents=priceToTickCents(previous),bps=limitPct*10000;
 if(!legacy&&cents!==null&&Number.isSafeInteger(bps)&&bps>0&&bps<10000){
  return {upperLimit:roundToTickCents(cents,bps,'up')/100,lowerLimit:roundToTickCents(cents,bps,'down')/100,
   calculation:'roundToTickCents(preCloseCents, limitPct * 10000, direction) / 100'};
 }
 return {upperLimit:Math.round(previous*(1+limitPct)*100)/100,lowerLimit:Math.round(previous*(1-limitPct)*100)/100,
  calculation:legacyLimitCalculation};
}
function validLimits(limits){
 const calculated=executionLimits(limits.preClose.value,limits.rule.limitPct,limits.calculation===legacyLimitCalculation);
 return limits.calculation===calculated.calculation&&limits.upperLimit===calculated.upperLimit&&limits.lowerLimit===calculated.lowerLimit;
}
function validateInputProvenance(value,expected={}){
 boundedJson(value);
 if(!keys(value,['schemaVersion','mode','independentlyVerified','price','volume','limits','status'])||![1,2].includes(value.schemaVersion)||
  value.mode!=='paper-input-audit'||value.independentlyVerified!==false)throw Error('成交字段来源版本或结构无效');
 const {price,volume,limits,status}=value;
 const priceOrigin=price?.origin==='S.lastPx'?{...price,origin:'S.stocks'}:price;
 if(!keys(price,[...recordKeys,'value'])||!validOrigin(priceOrigin,true)||
  !['S.lastPx','S.stocks','S.lastPx.wireQuote'].includes(price.origin)||!Number.isFinite(price.value)||price.value<=0||!validTime(price.quoteAt)||
  price.rowQuoteAt!==price.quoteAt||price.rowReceivedAt!==price.receivedAt||
  !keys(volume,[...recordKeys,'value','rawValue','rawUnit','unit','calculation'])||!validOrigin(volume)||
  !validVolume(volume,value.schemaVersion)||
  !keys(limits,['upperLimit','lowerLimit','preClose','rule','calculation'])||
  !keys(limits.preClose,[...recordKeys,'value','rawValue','rawTruncated'])||!validOrigin(limits.preClose)||
  !Number.isFinite(limits.preClose.value)||limits.preClose.value<=0||
  !['number','string','boolean'].includes(typeof limits.preClose.rawValue)||typeof limits.preClose.rawTruncated!=='boolean'||
  (typeof limits.preClose.rawValue==='string'&&limits.preClose.rawValue.length>120)||
  (!limits.preClose.rawTruncated&&Number(limits.preClose.rawValue)!==limits.preClose.value)||
  !keys(limits.rule,['method','code','name','nameTruncated','limitPct'])||limits.rule.method!=='limitPctOfCode(code,name)'||
  !/^\d{6}$/.test(limits.rule.code)||!(limits.rule.name===null||typeof limits.rule.name==='string'&&limits.rule.name.length<=120)||
  typeof limits.rule.nameTruncated!=='boolean'||!Number.isFinite(limits.rule.limitPct)||limits.rule.limitPct<=0||
  !validLimits(limits)||
  !keys(status,['suspended','tradable']))throw Error('成交字段来源内容无效');
 for(const key of ['suspended','tradable']){
  const row=status[key];
  if(!keys(row,[...recordKeys,'value','rawBoolean','rawType','present','defaulted'])||!validOrigin(row)||
   typeof row.value!=='boolean'||typeof row.present!=='boolean'||typeof row.defaulted!=='boolean'||
   !['undefined','null','boolean','number','string','object','array','function','bigint','symbol'].includes(row.rawType)||
   !(row.rawBoolean===null||typeof row.rawBoolean==='boolean')||
   row.defaulted!==(row.rawType!=='boolean')||(row.rawType==='boolean')!==(row.rawBoolean!==null)||
   row.value!==(key==='suspended'?row.rawBoolean===true:row.rawBoolean!==false))throw Error('成交状态字段来源无效');
 }
 // New cached-row origins describe one retained row; old mixed v1 origins remain readable.
 const fields=[volume,limits.preClose,status.suspended,status.tradable];
 if([price,...fields].some(row=>row.origin==='S.lastPx.wireQuote')&&
  (price.origin!=='S.lastPx.wireQuote'||fields.some(row=>row.origin!==price.origin||
   ['source','sourceTruncated','mode','modeTruncated','rowQuoteAt','rowReceivedAt'].some(key=>row[key]!==price[key]))))throw Error('成交字段来源并非同一缓存原始行');
 const actual={symbol:limits.rule.code,provider:price.source,price:price.value,quoteAt:price.quoteAt,receivedAt:price.receivedAt,
  volume:volume.value,upperLimit:limits.upperLimit,lowerLimit:limits.lowerLimit,suspended:status.suspended.value,tradable:status.tradable.value};
 for(const [key,v] of Object.entries(expected))if(v!==undefined&&actual[key]!==v)throw Error('成交字段来源与受检输入不一致');
 return value;
}
function createAutomaticInputProvenance({stock,observation,priceOrigin,stockOrigin='S.stocks',limitPct}){
 const row=(input,origin,timeScope)=>({origin,source:clip(input.quoteSource,80),sourceTruncated:typeof input.quoteSource==='string'&&input.quoteSource.length>80,
  mode:clip(input.quoteMode||input.mode,80),modeTruncated:typeof (input.quoteMode||input.mode)==='string'&&(input.quoteMode||input.mode).length>80,
  quoteAt:timeScope==='price-observation'?at(input.quoteAt):null,receivedAt:timeScope==='price-observation'?at(input.receivedAt):null,
  rowQuoteAt:at(input.quoteAt),rowReceivedAt:at(input.receivedAt),timeScope});
 const origin=row(stock,stockOrigin,'row-metadata-only'),previous=executionPreClose(stock.preClose);
 if(previous===null)throw Error('昨收价无法核对');
 const status=key=>{const raw=stock[key],rawType=raw===null?'null':Array.isArray(raw)?'array':typeof raw;return {...origin,
  value:key==='suspended'?raw===true:raw!==false,rawBoolean:typeof raw==='boolean'?raw:null,rawType,
  present:Object.hasOwn(stock,key),defaulted:typeof raw!=='boolean'};};
 const measurement=executionVolume(stock);
 if(!measurement)throw Error('成交量单位或数量无法核对');
 const value={schemaVersion:measurement.rawUnit==='engine-100-share-lot'?1:2,mode:'paper-input-audit',independentlyVerified:false,price:{...row(observation,priceOrigin,'price-observation'),value:Number(observation.price)},
  volume:{...origin,...measurement},
  limits:{...executionLimits(previous,limitPct),
   preClose:{...origin,value:previous,rawValue:typeof stock.preClose==='string'?stock.preClose.slice(0,120):stock.preClose,
    rawTruncated:typeof stock.preClose==='string'&&stock.preClose.length>120},
   rule:{method:'limitPctOfCode(code,name)',code:stock.code,name:clip(stock.name,120),nameTruncated:typeof stock.name==='string'&&stock.name.length>120,limitPct}},
  status:{suspended:status('suspended'),tradable:status('tradable')}};
 // Validate on the fill boundary; do not serialize every unused full-market quote.
 return value;
}
module.exports={executionLimits,executionPreClose,executionVolume,createAutomaticInputProvenance,validateInputProvenance};
