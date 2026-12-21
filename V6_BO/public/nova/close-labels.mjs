import {receiptOk} from './muse-wiring-state.mjs';
export function labelUrl(meta){
 if(meta?.historicalOnly===true&&meta.canTrade===false&&meta.canNotify===false&&/^\d{4}-\d{2}-\d{2}$/.test(meta.day))
  return '/api/learnall-status?scope=close&day='+meta.day;
 return null;
}
export function labelFacts(r,meta){
 const valid=x=>Number.isSafeInteger(x?.n)&&x.n>0&&Number.isSafeInteger(x.hits)&&x.hits>=0&&x.hits<=x.n;
 if(!labelUrl(meta)||r?.source!=='dated-close-labels'||receiptOk(r)!==true||r.day!==meta.day||
   r.knownAt!==meta.knownAt||r.snapshotId!==meta.snapshotId||r.historicalOnly!==true||r.canTrade!==false||
   r.canNotify!==false||r.canTrain!==false||r.productionWeightsChanged!==false||r.independentHoldout!==false||
   r.unit!=='next-recorded-bar'||!valid(r)||!Array.isArray(r.buckets)||!r.buckets.every(valid)||
   !Number.isSafeInteger(r.codes)||r.codes<1||r.codes>meta.counts.evaluated||
   r.buckets.reduce((a,b)=>a+b.n,0)!==r.n||r.buckets.reduce((a,b)=>a+b.hits,0)!==r.hits||
   !(r.firstDay<r.lastDay&&r.lastDay<=r.day))throw Error('收盘标签批次或分母无法核对');
 const pct=x=>x.hits+'/'+x.n+'（'+(100*x.hits/x.n).toFixed(2)+'%）';
 return [r.firstDay+' 至 '+r.lastDay+' · 收盘筛选样本 '+r.codes+' 只 · 下一根前复权日线涨幅至少 '+r.labelThr+'% 的次数 '+pct(r),
  '按当前有量样本回看，可能存在选择偏差。停牌前后可能跨交易日，末根不贴标签。未训练模型，不能据此推算实盘胜率。',
  ...r.buckets.map(x=>'前一根涨幅分组 '+x.bucket+' · '+pct(x))];
}
