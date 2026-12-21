import {receiptOk} from './muse-wiring-state.mjs';
// Price origin follows one immutable review generation. Never silently
// switch a selected close to the latest network quote after a refresh.
export async function stockCloseBinding(state,code,read,selection=null){
 const meta=state?.closeScan;
 const invalid=()=>{throw Error('收盘批次或证券已变更，请重新查询');};
 if(!meta||state.marketClock?.trading!==false||meta.day!==state.localCloseBreadth?.day||
    meta.historicalOnly!==true||meta.canTrade!==false||meta.canNotify!==false||
    meta.decisionUsable!==false||!/^[a-f0-9]{24}$/.test(meta.snapshotId)){
  if(selection?.closeSnapshotId)invalid();
  return null;
 }
 if(!/^\d{6}$/.test(code))invalid();
 let row=selection;
 if(!row?.closeSnapshotId){
  const result=await read('/api/search?q='+code);
  if(receiptOk(result)!==true||!Array.isArray(result.items))invalid();
  const matches=result.items.filter(x=>x.code===code);
  if(matches.length>1)invalid();
  row=matches[0];
 }
 if(!row?.closeSnapshotId)return null;
 if(row.code!==code||row.closeSnapshotId!==meta.snapshotId||row.closeDay!==meta.day||
    row.canTrade!==false||row.canNotify!==false||row.historicalOnly!==true)invalid();
 return {code,day:meta.day,snapshot:meta.snapshotId};
}

export function closeStockUrl(url,binding){
 if(!binding)return url;
 const [path,query]=url.split('?'),params=new URLSearchParams(query);
 if(params.get('code')!==binding.code||params.getAll('code').length!==1||
    !['/api/kline','/api/analyze','/api/kline-marks'].includes(path))throw Error('复盘查询范围不一致');
 params.set('day',binding.day);
 params.set('snapshot',binding.snapshot);
 if(path==='/api/kline')params.set('prefer','reported');
 return path+'?'+params;
}

export function checkCloseStock(value,binding){
 if(binding&&(value?.code!==binding.code||value.closeSnapshotId!==binding.snapshot||
    (Array.isArray(value.rows)?value.rows.some(b=>!b.date||b.date>binding.day):value.asOf!==binding.day)))
  throw Error('复盘证券、日期或批次不一致');
 return value;
}

// A mark can precede the snapshot cutoff. Its own bar must still match the requested day.
export function checkStockMarks(value,code,date,binding,editor){
 if(!date||receiptOk(value)!==true||value.code!==code||value.asOf!==date||value.focusBar?.date!==date)
  throw Error('标记证券或交易日与请求不符');
 if(binding&&(binding.code!==code||date>binding.day||value.closeSnapshotId!==binding.snapshot||
    value.historicalOnly!==true||value.canTrade!==false||value.canNotify!==false))
  throw Error('标记与所选收盘批次不一致');
 if(!editor&&(value.canSeePaper!==false||Object.hasOwn(value,'paper')))
  throw Error('标记读取权限已变化，请重新打开');
 return value;
}
