// 接管首批（模块01 C类隔离实现，供主工程审查复用；不接生产、不改共享底层）
// 覆盖编号：MD04 MD05 MD06 MD07 MD09 MD10 MD12 MD14 MD26 SYS01 SYS02
import {payloadRejection,simulatedMarker,rowRejection} from './muse-wiring-state.mjs';
import {stripSensitive} from './muse-wiring-sensitive.mjs';
const fin=v=>typeof v==='number'&&Number.isFinite(v);
const missing=v=>v===undefined||v===null||(typeof v==='number'&&!Number.isFinite(v));

// MD04 拆分请求等待与网络耗时：t0发起 t1发出 t2首字节 t3完成
export function splitLatency({t0,t1,t2,t3}={}){
  if(![t0,t1,t2,t3].every(fin)||!(t0<=t1&&t1<=t2&&t2<=t3))
    return{ok:false,waitMs:null,networkMs:null,totalMs:null,reason:'时点缺失或乱序，不推算'};
  return{ok:true,waitMs:t1-t0,networkMs:t3-t1,firstByteMs:t2-t1,totalMs:t3-t0};
}
// MD05 过期率/冲突率：分母为有判据样本，无判据不计入、不显0
export function qualityRates(rows=[]){ if(!Array.isArray(rows))return{judged:0,staleRate:null,conflictJudged:0,conflictRate:null};
  let judged=0,stale=0,conflict=0;
  for(const r of rows){if(!r||typeof r!=='object'||simulatedMarker(r)||payloadRejection({ok:r.ok,error:r.error,locked:r.locked,success:r.success,status:r.status}))continue;
    if(r.stale===true||Object.is(r.stale, false)){judged++;if(r.stale)stale++;}
    if(r.conflict===true)conflict++;}
  const conflictJudged=rows.filter(r=>r&&!simulatedMarker(r)&&!payloadRejection({ok:r.ok,error:r.error,locked:r.locked,success:r.success,status:r.status})&&(r.conflict===true||Object.is(r.conflict, false))).length;
  return{judged,staleRate:judged?stale/judged:null,
    conflictJudged,conflictRate:conflictJudged?conflict/conflictJudged:null};
}
// MD06 滚动质量优先级：分数仅由成功率/过期率/冲突率构成，留痕原因
export function rankSources(sources=[]){
  if(!Array.isArray(sources))return[];
  const seenIds=new Set();
  return sources.filter(s=>s&&typeof s==='object').map(s=>{
    const rate=v=>fin(v)&&v>=0&&v<=1?v:null;
    const ok=rate(s.successRate);
    const st=rate(s.staleRate), cf=rate(s.conflictRate);
    // batch89: 缺 id/重复 id/小数样本此前照常打分排序,同源可重复占位
    const idOk=typeof s.id==='string'&&!!s.id.trim()&&!seenIds.has(s.id);
    if(typeof s.id==='string'&&s.id.trim())seenIds.add(s.id);
    const samples=Number.isSafeInteger(s.samples)&&s.samples>=30?s.samples:null;
    const score=(!idOk||ok===null||st===null||cf===null||samples===null||simulatedMarker(s)||payloadRejection(s))?null:ok*(1-st)*(1-cf);
    return stripSensitive({id:s.id??null,successRate:s.successRate??null,
      staleRate:s.staleRate??null,conflictRate:s.conflictRate??null,
      samples:s.samples??null,score,
      reason:score===null?'质量判据缺失，不参与排序':'成功率×(1-过期率)×(1-冲突率)'});
  }).sort((a,b)=>(b.score??-1)-(a.score??-1));
}
// MD07 主备切换不接受更旧值
export function pickFresher(primary,backup,now=Date.now(),maxAgeMs=15000){
  if(!fin(now)||!fin(maxAgeMs)||maxAgeMs<=0||maxAgeMs>600000)return{value:null,from:null,reason:'time-invalid'};
  const valid=q=>q&&typeof q.code==='string'&&/^\d{6}$/.test(q.code)&&fin(q.quoteAt)&&fin(q.price)&&q.price>0&&q.quoteAt<=now&&now-q.quoteAt<=maxAgeMs&&!simulatedMarker(q)&&!payloadRejection(q);
  if(primary?.code&&backup?.code&&primary.code!==backup.code)return{value:null,from:null,reason:'code-mismatch'};
  const pv=valid(primary),bv=valid(backup);
  if(pv&&bv&&primary.code!==backup.code)return{value:null,from:null,reason:'code-mismatch'};
  if(!pv&&!bv)return{value:null,from:null,reason:'no-fresh-valid-quote'};
  if(pv&&(!bv||primary.quoteAt>=backup.quoteAt))return{value:primary,from:'primary',reason:'primary-fresh'};
  return{value:backup,from:'backup',reason:'backup-fresh'};
}
// MD09 熔断：连续失败达阈值打开，冷却后半开，半开成功关闭、失败重开
export function circuitStep(state={},event,now,opts={}){
  const threshold=Number.isSafeInteger(opts.threshold)&&opts.threshold>0?opts.threshold:5,cooldownMs=fin(opts.cooldownMs)&&opts.cooldownMs>=0?opts.cooldownMs:60000;
  const s={status:['closed','open','half-open'].includes(state.status)?state.status:'closed',failures:Number.isSafeInteger(state.failures)&&state.failures>=0?state.failures:0,openedAt:fin(state.openedAt)?state.openedAt:null,probeUsed:state.probeUsed===true};
  if(s.status==='open'&&fin(now)&&fin(s.openedAt)&&now-s.openedAt>=cooldownMs)
    return{status:'half-open',failures:s.failures,openedAt:s.openedAt,allowProbe:true,probeUsed:true};
  if(event==='success'){if(s.status==='open')return{...s,allowProbe:false};
    return{status:'closed',failures:0,openedAt:null,allowProbe:false};}
  if(event==='failure'){const f=s.failures+1;
    if(s.status==='half-open'||f>=threshold)return{status:'open',failures:f,openedAt:fin(now)?now:null,allowProbe:false};
    return{status:'closed',failures:f,openedAt:null,allowProbe:false};}
  return{...s,allowProbe:s.status==='half-open'&&!s.probeUsed,probeUsed:s.status==='half-open'?true:s.probeUsed};
}
// MD10 限频退避：指数退避+上限，额度未知不放行撞源
export function backoffMs(attempt,opts={}){
  if(!fin(attempt)||attempt<0)return null;
  const base=fin(opts.baseMs)&&opts.baseMs>0?opts.baseMs:1000,cap=fin(opts.capMs)&&opts.capMs>0?opts.capMs:60000;
  return Math.min(cap,base*2**Math.floor(attempt));
}
export function quotaGate({used,limit}={}){
  if(!fin(used)||used<0||!fin(limit)||limit<=0)return{allow:false,reason:'额度判据缺失，不撞源'};
  return used<limit?{allow:true,remaining:limit-used}:{allow:false,reason:'额度已用尽'};
}
// MD12 同批重复/冲突隔离，不平均：同键同值去重，同键异值整组隔离
export function dedupeBatch(rows=[],keyFn=r=>r?.code,valueFn=r=>r?.price){ if(!Array.isArray(rows))return{kept:[],isolated:[],dedupRemoved:0};
  const groups=new Map();const rejectedRows=[];
  for(const r of rows){if(simulatedMarker(r))continue;
    // batch23 M4：error/拒绝行不 kept，隔离留痕
    if(r&&typeof r==='object'&&(rowRejection(r)||payloadRejection(r))){
      rejectedRows.push({key:keyFn(r)??null,rows:[r],reason:'拒绝行隔离，不参与去重保留'});continue;}
    const k=keyFn(r);if(missing(k))continue;
    if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
  const kept=[],isolated=[...rejectedRows];let dedupRemoved=0;
  // batch89: String() 强转使 1/'1'/null/'null'/异对象同值去重,类型敏感判定
  const valKey=v=>v===undefined?'undef':v===null?'null':typeof v==='number'&&Number.isFinite(v)?'n:'+v
    :typeof v==='string'?'s:'+v:typeof v==='boolean'?'b:'+v:'non-scalar';
  for(const[k,g]of groups){const vals=new Set(g.map(r=>valKey(valueFn(r))));
    if(vals.has('non-scalar')){isolated.push({key:k,rows:g,reason:'值非标量不可靠去重隔离'});continue;}
    if(vals.size>1)isolated.push({key:k,rows:g,reason:'同键异值冲突隔离，不平均'});
    else{kept.push(g[0]);dedupRemoved+=g.length-1;}}
  return{kept,isolated,dedupRemoved};
}
// MD14 增量断档/缺页/去重
export function pageGaps(pages=[],expectedTotal){
  if(!Array.isArray(pages))return{missingPages:null,reason:'pages-invalid'};
  // batch89: 小数页/小数总页此前 floor 后报 complete;天文总页循环失控
  if(!Number.isSafeInteger(expectedTotal)||expectedTotal<0||expectedTotal>100000)
    return{missingPages:null,reason:'总页数判据缺失或超域'};
  if(pages.some(p=>!Number.isSafeInteger(p)||p<1||p>expectedTotal))
    return{missingPages:null,reason:'pages-invalid'};
  const seen=new Set(pages);
  const miss=[];for(let p=1;p<=expectedTotal;p++)if(!seen.has(p))miss.push(p);
  return{missingPages:miss,complete:miss.length===0,duplicatePages:pages.length-seen.size};
}
// MD26 八态分态
export function classifyState(r={}){ if(!r||typeof r!=='object')return'unknown';
  if(simulatedMarker(r))return'simulated';
  const rej=payloadRejection(r); if(rej)return rej==='locked'?'permission':rej==='stale'?'stale':'failed';
  if(Object.is(r.permission, false)||r.state==='permission')return'permission';
  if(r.state==='not-run'||Object.is(r.ran, false))return'not-run';
  if(r.failed===true||r.state==='failed')return'failed';
  if(r.conflict===true)return'conflict';
  if(missing(r.value))return Object.is(r.known, false)?'unknown':'missing';
  if(typeof r.value!=='number')return'unknown';
  if(r.stale===true)return'stale';
  if(r.value===0)return'zero';
  return'ok';
}
// SYS01 交易日阶段（以传入日历为准，不自行推节假日）
export function sessionPhase(arg={}){ const{isTradingDay,minutes}=arg&&typeof arg==='object'?arg:{};
  if(Object.is(isTradingDay, false))return'closed-day';
  if(isTradingDay!==true||!fin(minutes)||minutes<0||minutes>=1440)return'unknown'; // batch89: 域外分钟不猜阶段
  if(minutes<9*60+15)return'pre-open';
  if(minutes<9*60+30)return'call-auction';
  if(minutes<11*60+30)return'morning';
  if(minutes<13*60)return'lunch';
  if(minutes<15*60)return'afternoon';
  return'after-close';
}
// SYS02 跨日污染拦截：数据日与目标日不一致或休市扫描一律拦截
export function crossDayGuard(arg={}){
  const{dataDay,targetDay,isTradingDay}=arg&&typeof arg==='object'?arg:{};
  const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
    Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  // batch89: 2026-02-30 两边相等此前 allow;非法日期不放行
  if(!validDay(dataDay)||!validDay(targetDay))return{allow:false,reason:'日期判据缺失或非法'};
  if(dataDay!==targetDay)return{allow:false,reason:'跨日数据拦截，不回写'};
  if(Object.is(isTradingDay, false))return{allow:false,reason:'休市不扫描'};
  if(isTradingDay!==true)return{allow:false,reason:'交易日判据缺失'};
  return{allow:true};
}
export const TAKEOVER_BATCH1_IDS=['MD04','MD05','MD06','MD07','MD09','MD10','MD12','MD14','MD26','SYS01','SYS02'];
