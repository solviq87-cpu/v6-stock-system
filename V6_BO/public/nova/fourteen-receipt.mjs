import {isRejectedOk} from './muse-wiring-state.mjs';
// Same original publication contract for the pool, strategy API and research card.
const n=x=>Number.isSafeInteger(x)&&x>=0;
const stamp=x=>n(x)&&x>0&&x<8e15;
const day=x=>stamp(x)?new Date(x+28800000).toISOString().slice(0,10):null;
const dated=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const text=x=>typeof x==='string'&&!!x.trim();
const identity=x=>typeof x?.code==='string'&&/^\d{6}$/.test(x.code)&&text(x.name);
const unique=rows=>Array.isArray(rows)&&rows.every(identity)&&new Set(rows.map(r=>r.code)).size===rows.length;
const safe=x=>x&&![x.simulated,x.synthetic,x.mock,x.fixture,x.retracted,x.superseded].some(Boolean);
const label={pass:'原判通过',fail:'原判排除',unknown:'未判定'};
const state=i=>i.unknown?'缺数未判':i.ok?'命中':'未命中';
// Native counts describe an independent research universe. Missing input
// and undecided rows are disjoint and must never contribute to exclusions.
export function ruleCoverage({candidates,evaluated,withoutInputs,undecided,count}){
 if(![candidates,evaluated,withoutInputs,undecided,count].every(n)||
    evaluated+withoutInputs!==candidates||undecided+count>evaluated)return null;
 return {excluded:evaluated-undecided-count,pending:withoutInputs+undecided};
}
const reasons={identity:'证券标识冲突',absent:'未取得日线',session:'日线交易日不符',short:'日线不足 60 根',
 partial:'回源窗口缩短',held:'仅有保留值',invalid:'日线证据校验失败',worker:'输入任务未返回'};
export function ruleGapLines(gaps,total,knownCodes){
 if(gaps===undefined)return total?['原批次未留存逐股缺口原因']:[]; // legacy publication
 if(!Array.isArray(gaps)||gaps.length!==total||gaps.length>120)return null;
 const seen=new Set(knownCodes),groups=new Map();
 for(const gap of gaps){
  if(typeof gap?.code!=='string'||!/^\d{6}$/.test(gap.code)||seen.has(gap.code)||
     typeof gap.reason!=='string'||!Object.hasOwn(reasons,gap.reason))return null;
  seen.add(gap.code);
  if(!groups.has(gap.reason))groups.set(gap.reason,[]);
  groups.get(gap.reason).push(gap.code);
 }
 return [...groups].map(([reason,codes])=>reasons[reason]+' · '+codes.length+' 只 · '+codes.join('、'));
}
export function sectorArchiveText(receipt,date,at,format){
 if(receipt===undefined)return '';
 if(!safe(receipt)||receipt.source!=='em'||receipt.scope!=='restored-limit-up-sectors'||
    receipt.tradeDate!==date||day(receipt.receivedAt)!==date||day(receipt.capturedAt)!==date||
    !stamp(at)||receipt.receivedAt>receipt.capturedAt||receipt.capturedAt>at||
    !n(receipt.records)||!receipt.records||receipt.records>6000||
    receipt.canTrade!==false||receipt.canNotify!==false||receipt.canTrain!==false)return null;
 return '第 5 条 · 仅研究 · 东财涨停池归档 '+receipt.records+' 只 · 接收 '+format(receipt.receivedAt)+
  ' · 归档 '+format(receipt.capturedAt)+' · 非实时板块行情';
}
export function originalRules(p,now=Date.now()){
 if(!safe(p)||p.error||p.pending||isRejectedOk(p)||p.retrospective||!dated(p.date)||!stamp(p.evaluatedAt)||p.evaluatedAt>now||day(p.evaluatedAt)!==p.date||
    p.canTrade!==false||p.canNotify!==false||!unique(p.all)||!unique(p.items)||p.all.length>120||
    !ruleCoverage(p)||p.scanned!==p.evaluated||p.all.length>p.evaluated)return null;
 const seen={pass:0,fail:0,unknown:0};
 for(const r of p.all){
  if(!safe(r)||r.retrospective||r.canTrade===true||r.canNotify===true||r.evaluatorVersion!=='v6-fourteen-native-2'||r.tradeDate!==p.date||r.evaluatedAt!==p.evaluatedAt||
     !Object.hasOwn(label,r.verdict)||r.pass!==(r.verdict==='pass')||!n(r.minHits)||r.minHits<1||r.minHits>14||
     ![r.receivedAt,r.historyReceivedAt].every(t=>stamp(t)&&t<=r.evaluatedAt)||
     r.quoteAt!=null&&(!stamp(r.quoteAt)||day(r.quoteAt)!==p.date||r.quoteAt>r.receivedAt)||
     !text(r.inputSource)||!text(r.historySource)||!dated(r.historyThrough)||r.historyThrough>p.date||
     !Array.isArray(r.items)||r.items.length!==14||r.items.some((v,i)=>v?.i!==i+1||!text(v.name)||!text(v.note)||
      typeof v.ok!=='boolean'||v.unknown!=null&&typeof v.unknown!=='boolean'||v.unknown&&v.ok))return null;
  for(const [key,kind] of [['hitList','命中'],['missList','未命中'],['unknownList','缺数未判']]){
   const ids=r.items.filter(v=>state(v)===kind).map(v=>v.i);
   if(!Array.isArray(r[key])||r[key].length!==ids.length||ids.some((id,i)=>id!==r[key][i]))return null;
  }
  const gate=r.items[10];
  if(r.hits!==r.hitList.length||r.known!==r.hits+r.missList.length||r.unknown!==r.unknownList.length||
     r.exclusionPending!==!!gate.unknown||!Array.isArray(r.excluded)||r.excluded.length!==Number(!gate.ok&&!gate.unknown)||
     r.excluded.length&&(r.excluded[0]!==gate.note||r.verdict!=='fail')||gate.unknown&&r.verdict!=='unknown')return null;
  // Verify consistency of the original receipt only. Do not re-score inputs.
  if(gate.ok&&(r.verdict==='pass'&&r.hits<r.minHits||
     r.verdict==='fail'&&r.hits+r.unknown>=r.minHits||
     r.verdict==='unknown'&&(r.hits>=r.minHits||r.hits+r.unknown<r.minHits)))return null;
  seen[r.verdict]++;
 }
 if(seen.pass>p.count||seen.unknown>p.undecided||seen.fail>p.evaluated-p.count-p.undecided)return null;
 const records=new Map(p.all.map(r=>[r.code,r]));
 if(sectorArchiveText(p.sectorArchive,p.date,p.evaluatedAt,String)===null)return null;
 if(!ruleGapLines(p.inputGaps,p.withoutInputs,records.keys()))return null;
 if(p.items.some(x=>{
  const r=records.get(x.code);
  return !safe(x)||!r?.pass||x.pass!==true||['name','price','evaluatedAt','tradeDate','hits','known','unknown','inputSource','quoteAt','receivedAt','verdict']
    .some(k=>r[k]!==x[k])||JSON.stringify(r.items)!==JSON.stringify(x.items);
 }))return null;
 return records;
}
export {n,stamp,day,dated,text,unique,safe,label,state};
