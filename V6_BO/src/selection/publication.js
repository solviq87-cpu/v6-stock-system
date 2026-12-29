'use strict';
const {createHash}=require('node:crypto');
const {directory,restrictions,empty}=require('./directory');
const {runProducers}=require('./engine');
const {entryPrice}=require('./prices');
const {security}=require('../server/personal-daily-store');
const {tradeDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {normalizeDay}=require('../core/limit-reason-evidence');
const stamps=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const allowed=['complete','partial','insufficient','unavailable','expired','error','retained'];
const roots={'relay-second':'relay-next',focused:'ranked',matches:'quant'};
const words=(...a)=>[...new Set(a.flat(2).filter(s=>typeof s==='string'&&s.trim())
 .map(s=>s.trim().slice(0,256)))].slice(0,32);
const numeric=(label,n,suffix='')=>Number.isFinite(n)?label+' '+n+suffix:null;
function basis(r){
 const conditions=Array.isArray(r.conditionEvidence)?r.conditionEvidence:[];
 const fourteen=Array.isArray(r.items)?r.items.filter(x=>Number.isInteger(x.i)).map(x=>
   [x.i,x.name,x.unknown?'未知':x.ok?'命中':'未中',x.note].join(' ')):[];
 return words(fourteen,r.scoreBasis,r.basis,
  typeof r.sector==='string'&&r.sector!=='未知'?'板块 '+r.sector:null,
  typeof r.role==='string'?'板块角色 '+r.role:null,
  numeric('换手率',r.turnover,'%'),numeric('量比',r.volumeRatio),numeric('板块涨停',r.sectorZT,' 只'),r.scoreNote,r.trendText,r.feat,
  numeric('原始分',r.rawScore),numeric('原模型涨停估计（未经校准）',r.ztP,'%'),numeric('原模型排序值',r.prob),
  numeric('竞价涨幅',r.auctionPct,'%'),numeric('连续收涨',r.run,' 天'),numeric('累计涨幅',r.cum,'%'),
  conditions.map(x=>typeof x?.label==='string'&&Number.isFinite(x.value)?
   x.label+' '+x.value+(Number.isFinite(x.threshold)?' '+x.operator+' '+x.threshold:''):null));
}
function notes(r){
 const hits=[r.hit,r.hits,r.conditions].filter(Array.isArray).flat();
 const factors=Array.isArray(r.items)?r.items.filter(x=>x.ok&&!x.unknown).map(x=>x.name):[];
 return words(factors,r.reasons,r.why,r.reason,r.pathWhy,typeof r.pathWhy==='object'?Object.values(r.pathWhy??{}):null,r.paths,r.signal,r.trigger,r.rule,
  hits.map(h=>typeof h==='string'?h:h?.pass===false?null:[h?.label||h?.name||h?.id,h?.reason||h?.why||h?.text].filter(Boolean).join(' ')),
  numeric('近 8 日小阳',r.yang8,' 根'),numeric('近 8 日累计',r.sum8,'%'),numeric('板位',r.level),numeric('连涨天数',r.run),numeric('首次封板前触发次数',r.preN));
}
function rowOf(r,id,day,now,state,retained){
 const code=r?.code;
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||r.symbol!=null&&r.symbol!==code||r.invalid===true||
   ['withdrawn','revoked','invalidated','retracted','conflict','superseded','expired'].some(k=>r[k])||
   [r.day,r.tradeDate,r.snapshotDay,r.researchEvidence?.tradeDate].some(d=>d!=null&&normalizeDay(d)!==day))return null;
 const roster=['steady','scan','ztpre'].includes(id)?state.dailyRoster??state.roster:state.roster;
 const expected=retained||!roster?security(code)?.name:roster.names?.get(code);
 if(!expected||r.name!==expected)return null;
 const sourceAt=r.sourceAt??r.quoteAt??r.researchEvidence?.sourceAt??null;
 const receivedAt=r.receivedAt??r.researchEvidence?.receivedAt??null;
 const selectedAt=r.selectedAt??r.evaluatedAt??(retained?null:now);
 const validUntil=Math.min(...[r.validUntil,r.researchEvidence?.validUntil].filter(Number.isFinite));
 if([sourceAt,receivedAt,selectedAt].some(t=>t!=null&&(!stamps(t)||t>now))||
    (sourceAt!=null&&aShareCalendarDate(sourceAt)!==day)||sourceAt>(receivedAt??now)||receivedAt>(selectedAt??now)||
    sourceAt>(selectedAt??now)||(!retained&&validUntil<=now))return null;
 const strategyVersion=id==='steady'&&r.strategyVersion||'f70ee237/'+(roots[id]??id);
 const signalId=id==='steady'&&/^[a-f0-9]{64}$/.test(r.signalId)?r.signalId:createHash('sha256')
  .update(JSON.stringify([strategyVersion,code,day,sourceAt,r.quoteSource??null])).digest('hex');
 const gap=r.overnightRisk,levels={low:'低',high:'高',elevated:'偏高'};
 const risks=words(gap?'隔夜低开风险 · '+(gap.status==='evaluated'&&levels[gap.level]||'待核实'):null,r.risks,r.risk,r.warning,r.riskTips,r.highRisk?'涨停接力风险较高':null,
  '尚未通过正式选股风险复核');
 const score=[r.score,r.trendScore,r.fused,['pre','buzhang'].includes(id)?r.prob:null].find(Number.isFinite)??null;
 return {signalId,strategyVersion,code,name:expected,day,sourceAt,receivedAt,selectedAt,entry:entryPrice(r,sourceAt,retained),
  validUntil:Number.isFinite(validUntil)?validUntil:null,score,scoreBasis:basis(r),reasons:notes(r),risks,
  invalidation:words(r.invalidation,r.invalid,r.invalidReasons,r.invalidWhen,'原始依据撤回、过期或出现冲突'),
  ...restrictions};
}
function project(rows,id,day,now,state,retained){
 const codes=new Set(),duplicate=new Set();
 for(const r of rows){if(codes.has(r?.code))duplicate.add(r?.code);codes.add(r?.code);}
 return rows.filter(r=>!duplicate.has(r?.code)).map(r=>rowOf(r,id,day,now,state,retained)).filter(Boolean);
}
function pool(def,result,archive,state,now){
 const {id}=def;
 const original=result??{status:'unavailable',items:[],missing:['交易日历或当日行情未核实']};
 const retained=archive?.status==='retained'&&archive.day<=state.day&&tradeDay(archive.day)&&
   ['insufficient','unavailable','expired'].includes(original.status)&&archive.items?.length>0;
 const r=retained?archive:original,day=retained?r.day:state.day;
 let status=r.status;
 if(!allowed.includes(status)||!Array.isArray(r.items))throw Error('无效股票池');
 const missing=words(original.missing,r.missing);
 let items=project(r.items,id,day,now,state,retained);
 if(items.length!==r.items.length){
  missing.push('证券身份、时点、撤销或重复记录未通过核对');
  if(!retained)status=items.length?'partial':'insufficient';
 }
 if(!retained&&Number.isFinite(r.validUntil)&&r.validUntil<=now){status='expired';items=[];}
 if(items.length&&status==='insufficient')status='partial';
 const until=Math.min(status==='expired'?Infinity:r.validUntil??Infinity,...items.map(x=>x.validUntil??Infinity));
 return {...def,day,status,count:status==='complete'?items.length:null,missing,items,
  validUntil:Number.isFinite(until)?until:null,...restrictions};
}
function projectPlans(plan,state,now){
 if(!plan||plan.day!==state.day||!plan.applyDate||!plan.evaluated)return null;
 const {day,applyDate,missing}=plan;
 const main=project(plan.main,'plan',day,now,state,false);
 const relay=project(plan.relay,'plan-relay',day,now,state,false);
 if(main.length!==plan.main.length||relay.length!==plan.relay.length||
    missing?.length&&!main.length&&!relay.length)return null;
 return {day,applyDate,main,relay,missing:words(missing),...restrictions};
}
function publication(state,now,archives={},onFailure,review,trace){
 const {results,plans,context,riskState}=runProducers(state,now,onFailure);
 const out={...empty(state.day),...context};
 out.pools=directory.map(def=>{
  try{return pool(def,results[def.id],archives[def.id],state,now);}
  catch(error){
   onFailure?.([def.id],error);
   return {...def,day:state.day,status:'error',count:null,items:[],missing:['本池凭证校验失败']};
  }
 });
 out.plans=projectPlans(plans,state,now);
 const progress=out.pools.map(p=>p.status);
 out.status=progress.every(s=>s==='complete')?'ready':
  progress.some(s=>['complete','partial','retained'].includes(s))||out.plans?'partial':
  progress.includes('error')?'error':progress.includes('expired')?'expired':'unavailable';
 review?.(out,riskState??state,results,plans);
 return {view:out,steadyUp:require('./admission').steadySource(results.steady,state,now),admission:require('./admission').admission(out,results,plans,state,now,trace)};
}
module.exports={publication};
