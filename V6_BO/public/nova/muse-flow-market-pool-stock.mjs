// UI05 市场→股票池→选股→K线判断依据。复用 poolBoard/形态/十四；缺数据未判定；同股同日旧结果不覆盖新归档。
import { poolBoard } from './muse-wiring-shell.mjs';
import { computePatterns6 } from './muse-patterns6.mjs';
import { recheckFourteen } from './muse-fourteen-recheck.mjs';
const dayOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d));
export function createFlowArchive(){const m=new Map();return{
 put(r){if(!r||!/^\d{6}$/.test(r.code||'')||!dayOk(r.day))return{accepted:false,reason:'invalid-key'};
  const k=r.code+'|'+r.day,old=m.get(k);
  if(old&&Number(r.at||0)<=Number(old.at||0))return{accepted:false,reason:'stale-same-stock-day',kept:old};
  m.set(k,Object.freeze({...r}));return{accepted:true,key:k};},
 get(code,day){return m.get(code+'|'+day)||null;},size:()=>m.size};}
export function runMarketPoolStockFlow({market=null,poolPayload={},role='view',code=null,day=null,klineRows=[],klineCode=null,analyzePayload=null,at=Date.now()}={}){
 const steps=[];
 const indices=market?.dashboard?.indices||market?.indices;
 steps.push({step:'market',state:Array.isArray(indices)&&indices.length?'ready':'undecided',evidence:Array.isArray(indices)?indices.length:0,reason:Array.isArray(indices)&&indices.length?null:'市场指数缺失，未判定'});
 const pools=poolBoard(poolPayload,role);
 const readyPools=pools.filter(p=>p.state==='ready');
 steps.push({step:'pools',state:readyPools.length?'ready':'undecided',ready:readyPools.length,total:pools.length,reason:readyPools.length?null:'22池无有数据池，未判定'});
 let hits=[];
 if(/^\d{6}$/.test(code||''))for(const p of readyPools)for(const r of p.rows||[])if(String(r?.code??r?.symbol)===code)hits.push({pool:p.pool,reason:r?.pattern??r?.reason??null,tradeDate:p.tradeDate??null});
 steps.push({step:'select',code:code||null,state:hits.length?'ready':'undecided',hits,reason:hits.length?null:'该股不在有数据池或未选股，未判定'});
 const bars=klineCode===code&&Array.isArray(klineRows)?klineRows:[];
 const patterns=bars.length?computePatterns6(bars,code,day):null;
 const fourteen=analyzePayload?recheckFourteen(analyzePayload,{code,date:day}):null;
 const basisReady=bars.length>0;
 steps.push({step:'kline-basis',state:basisReady?'ready':'undecided',bars:bars.length,patterns,fourteen,reason:basisReady?null:'K线缺失或串股，未判定'});
 const complete=steps.every(s=>s.state==='ready');
 return{id:'UI05',code:code||null,day:dayOk(day)?day:null,at,steps,state:complete?'ready':'undecided',
  judgement:complete?'依据齐备，待主工程正式判定':'未判定',acceptance:'not-formally-accepted'};}
