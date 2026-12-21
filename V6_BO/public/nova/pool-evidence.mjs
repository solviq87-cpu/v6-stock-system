// Read only the original producer's dated observations. Never promote a
// historical price, a missing quote clock or a partial list into a live row.
import {h,dateTime} from './ui.js';
const n=x=>Number.isSafeInteger(x)&&x>=0;
const pos=x=>Number.isFinite(x)&&x>0;
const stamp=x=>n(x)&&x>0&&x<8e15;
const day=x=>stamp(x)?new Date(x+28800000).toISOString().slice(0,10):null;
const dated=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const text=x=>typeof x==='string'&&!!x.trim();
const identity=x=>typeof x?.code==='string'&&/^\d{6}$/.test(x.code)&&text(x.name);
const unique=rows=>Array.isArray(rows)&&rows.every(identity)&&new Set(rows.map(r=>r.code)).size===rows.length;
const safe=x=>x&&![x.simulated,x.synthetic,x.mock,x.fixture,x.retracted,x.superseded].some(Boolean);
const provider=s=>({tx:'腾讯',em:'东方财富',ths:'同花顺'})[s]||s;
const label={pass:'原判通过',fail:'原判排除',unknown:'未判定'};
const state=i=>i.unknown?'缺数未判':i.ok?'命中':'未命中';
export function originalRules(p,now=Date.now()){
 if(!safe(p)||!dated(p.date)||!stamp(p.evaluatedAt)||p.evaluatedAt>now||day(p.evaluatedAt)!==p.date||
    p.canTrade!==false||p.canNotify!==false||!unique(p.all)||!unique(p.items)||p.all.length>120||
    ![p.evaluated,p.candidates,p.withoutInputs,p.undecided,p.count].every(n)||p.scanned!==p.evaluated||
    p.evaluated+p.withoutInputs!==p.candidates||p.undecided+p.count>p.evaluated||p.all.length>p.evaluated)return null;
 const seen={pass:0,fail:0,unknown:0};
 for(const r of p.all){
  if(!safe(r)||r.evaluatorVersion!=='v6-fourteen-native-2'||r.tradeDate!==p.date||r.evaluatedAt!==p.evaluatedAt||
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
  seen[r.verdict]++;
 }
 if(seen.pass>p.count||seen.unknown>p.undecided||seen.fail>p.evaluated-p.count-p.undecided)return null;
 const records=new Map(p.all.map(r=>[r.code,r]));
 if(p.items.some(x=>{
  const r=records.get(x.code);
  return !r?.pass||!x.pass||['name','price','evaluatedAt','tradeDate','hits','known','unknown','inputSource','quoteAt','receivedAt','verdict']
    .some(k=>r[k]!==x[k])||JSON.stringify(r.items)!==JSON.stringify(x.items);
 }))return null;
 return records;
}
export function ruleCard(row,r){
 return {...row,selectionWhy:'十四条件 · 命中 '+r.hits+' 项，未命中 '+r.missList.length+' 项，缺数 '+r.unknown+
  ' 项 · '+r.items.filter(i=>i.ok).map(i=>i.name).join('、'),
  selectionRisk:'第 11 项 · '+r.items[10].note+'。'+(r.quoteAt==null?'缺原报价时点。':'')+'仅作研究，不能用于即时确认。'};
}
export function originalMovement(p,now=Date.now()){
 const c=p?.scanCoverage;
 if(!safe(p)||!c||!stamp(p.asOf)||p.asOf>now||!stamp(p.stockSnapshotAt)||p.stockSnapshotAt>p.asOf||
   !/^[a-f0-9]{64}$/.test(p.stockSnapshotVersion)||!unique(p.items)||p.items.length>100||
   ![c.receivedRows,c.eligible,c.evaluated,c.excludedRows,c.missingHistory,c.unprocessed,c.reportedHits].every(n)||
   c.receivedRows!==c.eligible+c.excludedRows||c.eligible!==c.evaluated+c.missingHistory+c.unprocessed||
   c.evaluated!==p.totalScanned||c.reportedHits!==p.total||p.items.length>p.total||p.total>c.evaluated||
   c.fullMarketCertified!==false||c.zeroHitsVerified!==false)return null;
 for(const r of p.items){
  const b=r.historyEvidence;
  if(!safe(r)||!safe(b)||!dated(b.startDay)||!dated(b.endDay)||b.startDay>=b.endDay||b.endDay!==r.evidenceDay||
    b.endDay>day(p.asOf)||!stamp(b.receivedAt)||b.receivedAt>now||!text(b.source)||!pos(b.startClose)||
    !pos(r.threshold)||!pos(r.nearThr)||!pos(r.gain)||r.days!==3||!['near','top'].includes(r.status))return null;
  if(b.endBasis==='daily-bar'){if(!pos(b.endClose))return null;}
  else if(b.endBasis!=='intraday-quote'||!pos(b.endPrice)||!text(b.endSource)||day(b.endQuoteAt)!==b.endDay||
      b.endQuoteAt!==r.quoteAt||b.endQuoteAt>p.stockSnapshotAt)return null;
 }
 return p;
}

function rulesDetail(p){
 const records=originalRules(p);
 if(!records)return h('p',{},'十四条件原始明细待核验，不能确认逐条判据。');
 const panel=h('details',{class:'fy-details','data-original-rules':p.date},
  h('summary',{},'十四条件原始判据 · 已评估 '+p.evaluated+' 只 · 留存明细 '+records.size+' 只'),
  h('p',{},p.date+' · 候选 '+p.candidates+' 只 · 缺输入 '+p.withoutInputs+' 只 · 原判通过 '+p.count+
    ' 只 · 未判定 '+p.undecided+' 只 · 入选卡片展示 '+p.items.length+' 只'),
  h('p',{},'计算 '+dateTime(p.evaluatedAt)+' · 未留存明细 '+(p.evaluated-records.size)+' 只。原判仅供研究，缺数不计为未命中。'));
 for(const r of records.values()){
  panel.append(h('details',{class:'fy-details','data-rule-stock':r.code},
   h('summary',{},r.name+' '+r.code+' · '+label[r.verdict]+' · 命中 '+r.hits+' / 可判 '+r.known+' · 最低 '+r.minHits+' 项'),
   h('p',{},'输入 '+provider(r.inputSource)+' · 接收 '+dateTime(r.receivedAt)+' · '+(r.quoteAt?'报价 '+dateTime(r.quoteAt):'原报价时点未知')),
   h('p',{},'日线 '+provider(r.historySource)+' · '+(r.historyPriceBasis==='qfq'?'前复权':'复权口径待核')+' · 截至 '+r.historyThrough+
    ' · 接收 '+dateTime(r.historyReceivedAt)+' · '+r.evaluatorVersion),
   h('p',{},'第 11 项排除门槛 · '+(r.exclusionPending?'证据不足':r.excluded.length?'触发排除':'未触发排除')),
   ...r.items.map(v=>h('p',{'data-rule-index':v.i},v.i+' · '+v.name+' · '+state(v)+' · '+v.note))));
 }
 return panel;
}
function movementDetail(envelope){
 const previous=envelope.status==='stale',p=originalMovement(previous?envelope.previousObservation:envelope);
 if(!p)return h('p',{},'原异动记录及扫描范围待核验。');
 const c=p.scanCoverage;
 const archived=previous||p.validThrough!=null&&Date.now()>p.validThrough;
 const panel=h('details',{class:'fy-details','data-move-record':p.stockSnapshotVersion},
  h('summary',{},(archived?'历史异动记录':'异动扫描原记录')+' · 实评 '+c.evaluated+' 只 · 原命中 '+c.reportedHits+' 只'),
  h('p',{},'行情 '+dateTime(p.stockSnapshotAt)+' · 扫描 '+dateTime(p.asOf)+' · 批次 '+p.stockSnapshotVersion.slice(0,12)),
  h('p',{},'收到 '+c.receivedRows+' 行 · 排除 '+c.excludedRows+' 行 · 候选 '+c.eligible+' 只 · 缺日线 '+c.missingHistory+' 只 · 未处理 '+c.unprocessed+' 只'),
  h('p',{},'留存 '+p.items.length+' 条。仅回查原判，日线末值可能尚未定稿。观察阈值不代表交易所异动认定或当前信号。'));
 for(const r of p.items){
  const b=r.historyEvidence;
  panel.append(h('article',{class:'fy-item','data-move-code':r.code},
   h('strong',{},r.name+' '+r.code+' · 近三日累计 '+r.gain+'% · '+(r.status==='top'?'达到':'临近')+' '+r.threshold+'% 观察阈值'),
   h('p',{},'临近门槛 '+r.nearThr+'% · 起点 '+b.startDay+' '+b.startClose+' 元 · '+b.endDay+
     (b.endBasis==='daily-bar'?' 日线末值 '+b.endClose+' 元':' 盘中 '+provider(b.endSource)+' '+b.endPrice+' 元 · '+dateTime(b.endQuoteAt))),
   h('p',{},'日线 '+provider(b.source)+' · 接收 '+dateTime(b.receivedAt)),
   h('p',{},r.sourceConflict||r.evidenceStatus==='invalidated'?'报价冲突或已撤销，原记录不可用于确认。':'需重新核价，不能据此确认当前异动。')));
 }
 return panel;
}
export function createPoolEvidence(kind){
 const host=h('div',{class:'fy-stack'});
 let previous;
 return {host,update(state){
  const p=kind==='conditions'?state?.myrules:state?.abMove;
  const key=JSON.stringify(p);
  if(previous===key)return;
  previous=key;
  host.replaceChildren(...(!p?[]:[kind==='conditions'?rulesDetail(p):movementDetail(p)]));
 }};
}
