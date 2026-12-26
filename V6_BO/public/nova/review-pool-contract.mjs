// Shared by the original Muse adjudication and the historical review page.
import { payloadRejection } from './muse-wiring-state.mjs';
const FLAG = { REVIEW02: 'limitUp', REVIEW03: 'broken',
  REVIEW04: 'limitDown' };
const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const nonNegInt = v => Number.isSafeInteger(v) && v >= 0
  ? v : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v)
  ? v : null;

function checkPool(id, p, tradeDay) {
  const missing = [], conflicts = [];
  if (!isObj(p) || payloadRejection(p))
    return { missing: ['supply'], conflicts, codes: [] };
  if (p.day !== tradeDay) conflicts.push(`day=${p.day ?? '缺'}≠${tradeDay}`);
  if (typeof p.source !== 'string' || !p.source.trim())
    missing.push('source');
  if (p.complete !== true) missing.push('completeEvidence');
  const count = nonNegInt(p.count), total = nonNegInt(p.total);
  const items = Array.isArray(p.items) ? p.items : null;
  if (count === null) missing.push('count');
  if (total === null) missing.push('total(tc)');
  if (!items) missing.push('items');
  if (items && count !== null && items.length !== count)
    conflicts.push(`items=${items.length}≠count=${count}`);
  if (total !== null && count !== null && total !== count)
    conflicts.push(`total(tc)=${total}≠count=${count}（池不完整）`);
  const codes = [];
  if (items) for (const r of items) {
    const c = code6(r?.code);
    if (!c) { conflicts.push('items[].code非六位'); continue; }
    codes.push(c);
    if (r.day !== tradeDay) conflicts.push(`${c}行day串日`);
    if (r[FLAG[id]] !== true)
      conflicts.push(`${c}缺${FLAG[id]}标记`);
  }
  if (new Set(codes).size !== codes.length)
    conflicts.push('代码重复');
  return { missing, conflicts: [...new Set(conflicts)], codes };
}

function checkTiers(p, tradeDay, review02) {
  const missing = [], conflicts = [];
  if (!isObj(p) || payloadRejection(p))
    return { missing: ['supply'], conflicts, codes: [] };
  if (p.day !== tradeDay) conflicts.push(`day=${p.day ?? '缺'}≠${tradeDay}`);
  if (typeof p.source !== 'string' || !p.source.trim())
    missing.push('source');
  if (p.complete !== true) missing.push('completeEvidence');
  const total = nonNegInt(p.total);
  if (total === null) missing.push('total(源池tc)');
  const tiers = Array.isArray(p.tiers) ? p.tiers : null;
  if (!tiers) missing.push('tiers');
  const codes = []; let sum = 0; const seenBoards = new Set();
  if (tiers) tiers.forEach((t, i) => {
    const b = nonNegInt(t?.boards), c = nonNegInt(t?.count);
    const cs = Array.isArray(t?.codes) ? t.codes : null;
    if (!b || b < 1) conflicts.push(`tiers[${i}].boards非法`);
    if (b && seenBoards.has(b)) conflicts.push(`boards=${b}重复档`);
    if (b) seenBoards.add(b);
    if (i > 0 && b && nonNegInt(tiers[i - 1]?.boards)
        && tiers[i - 1].boards <= b)
      conflicts.push('tiers未按boards降序');
    if (!cs || c === null || cs.length !== c)
      conflicts.push(`tiers[${i}] count≠codes数`);
    if (c !== null) sum += c;
    for (const x of cs ?? []) {
      if (!code6(x)) conflicts.push('tiers codes非六位');
      else codes.push(x);
    }
  });
  if (new Set(codes).size !== codes.length)
    conflicts.push('梯队代码跨档重复');
  if (total !== null && tiers && sum !== total)
    conflicts.push(`梯队合计=${sum}≠源池total=${total}`);
  // 与 REVIEW02 同源交叉：梯队代码集须等于涨停池代码集，
  // 行 limitUpDays 与所属档一致（有该字段时）。
  if (Array.isArray(review02?.codes)) {
    const pool = new Set(review02.codes);
    if (codes.length !== pool.size
        || codes.some(c => !pool.has(c)))
      conflicts.push('梯队代码集≠REVIEW02涨停池代码集');
    const byCode = new Map((review02.items ?? [])
      .map(r => [r.code, r.limitUpDays]));
    for (const t of tiers ?? []) for (const c of Array.isArray(t?.codes) ? t.codes : []) {
      const lbc = byCode.get(c);
      if (Number.isSafeInteger(lbc) && lbc !== t.boards)
        conflicts.push(`${c} lbc=${lbc}≠所属档${t.boards}`);
    }
  }
  return { missing, conflicts: [...new Set(conflicts)], codes };
}

export {isObj,nonNegInt,checkPool,checkTiers};

// Enforce the same dated quote and pool contract on the review page and C40.
export function checkedClosingPair(r,day){
   const closeAt=Date.parse(day+'T15:00:00+08:00');
   if(!r||r.day!==day||r.source!=='eastmoney+tencent'||r.historicalOnly!==true||r.canTrade!==false||
      r.canNotify!==false||r.decisionUsable!==false||r.intradayTimeVerified!==false||
      ![r.sealed,r.broken].every(n=>Number.isSafeInteger(n)&&n>=0)||
      ![r.poolReceivedAt,r.knownAt].every(n=>Number.isSafeInteger(n)&&n>=closeAt&&n<=Date.now())||
      r.poolReceivedAt>r.knownAt||!Array.isArray(r.items)||!r.items.length||r.items.length!==r.sealed+r.broken||
      new Set(r.items.map(x=>x.code)).size!==r.items.length||r.items.filter(x=>x.kind==='sealed').length!==r.sealed||
      r.items.some(x=>!['sealed','broken'].includes(x.kind)||!/^\d{6}$/.test(x.code)||!Number.isFinite(x.price)||x.price<=0||
       !Number.isFinite(x.pct)||!Number.isSafeInteger(x.quoteAt)||!Number.isSafeInteger(x.receivedAt)||
       x.quoteAt<closeAt||x.quoteAt>=closeAt+9*3600000||x.quoteAt>x.receivedAt||x.receivedAt>r.knownAt))
    throw Error(day+' 收盘封板回执无法核对（该日留档缺失或口径不符，未判定）');
 return verifyPairedPools(r,day);
}

// RT008 carries two independent optional archives. Only a literal, bare
// missing marker is an absence. Never flatten a rejected or malformed reply.
export function pairedAuditReceipt(raw,day){
 const r=raw?.result;
 checkedClosingPair(r,day);
 if(!isObj(r.supplement))throw Error('缺少复盘补充池状态');
 const supplement={...r.supplement};
 for(const kind of ['down','yesterday']){
  const v=supplement[kind];
  if(isObj(v)&&v.status==='missing'&&Reflect.ownKeys(v).length===1){
   delete supplement[kind];
  }else if(checkedSupplement(r,kind).issue)throw Error('复盘补充池未通过核验');
 }
 // Promotion "failed" is the exact list of prior multi-board stocks that
 // did not advance. Never hide a failed request or change the original.
 if(supplement.yesterday){
  const y=supplement.yesterday,{failed,...promotion}=y.promotion;
  const expected=y.items.filter(x=>x.previousLevel>=2&&x.currentLevel===null);
  if(!Array.isArray(failed)||failed.length!==expected.length||failed.some((x,i)=>
    x?.code!==expected[i].code||x.name!==expected[i].name||x.level!==expected[i].previousLevel)||
    'notPromoted' in promotion)throw Error('昨日未晋级名单不符');
  supplement.yesterday={...y,promotion:{...promotion,notPromoted:failed}};
 }
 return {...raw,result:{...r,supplement}};
}

export function verifyPairedPools(r,day){
 const pool=(kind,total,complete)=>({source:r.poolSource,day,total,complete,count:r[kind],items:r.items.filter(x=>x.kind===kind)});
 const sealed=pool('sealed',r.sealedTotal,r.sealedComplete),broken=pool('broken',r.brokenTotal,r.brokenComplete);
 const up=checkPool('REVIEW02',sealed,day),down=checkPool('REVIEW03',broken,day);
 const invalid=v=>v.missing.length||v.conflicts.length;
 if(r.poolSource!=='eastmoney'||r.fullMarketVerified!==false||invalid(up)||invalid(down)||
    r.items.some(x=>x.limitUp!==(x.kind==='sealed')||x.broken!==(x.kind==='broken')||
      !Number.isFinite(x.reportedPct)||Math.abs(x.reportedPct-x.pct)>.011)||
    r.sealRate!==r.sealed/r.items.length)throw Error('封板或炸板明细与原池不一致');
 const missing=sealed.items.filter(x=>!Number.isSafeInteger(x.limitUpDays)||x.limitUpDays<1);
 if(r.unknownLevel!==missing.length)throw Error('连板档位缺口不一致');
 if(missing.length)return null;
 const ladder=checkTiers({...sealed,tiers:r.tiers},day,{codes:up.codes,items:sealed.items});
 if(invalid(ladder))throw Error('连板梯队与封板原池不一致');
 return r.tiers;
}

// Verify the new evidence separately so one unavailable pool cannot erase the other.
export function checkedSupplement(pair,kind){
 const data=pair.supplement?.[kind],day=pair.day;
 if(!data||data.status==='missing')return {issue:'缺少同日来源档案'};
 const failed={issue:'来源、时点或逐股核对未通过'};
 if(data.status!=='matched'||data.day!==day||data.historicalOnly!==true||data.canNotify!==false||
    data.canTrade!==false||data.source!=='eastmoney'||data.complete!==true||
    !/^[a-f0-9]{64}$/.test(data.packetHash)||!Number.isSafeInteger(data.receivedAt)||
    data.receivedAt<Date.parse(day+'T15:00:00+08:00')||data.receivedAt>Date.now()||
    data.knownAt!==Math.max(data.receivedAt,pair.knownAt)||!Array.isArray(data.items)||
    data.count!==data.items.length||data.total!==data.count||
    new Set(data.items.map(r=>r?.code)).size!==data.count)return failed;
 const up=new Map(pair.items.filter(r=>r.limitUp).map(r=>[r.code,r.limitUpDays]));
 for(const r of data.items){
  if(!code6(r?.code)||r.day!==day||!Number.isFinite(r.price)||r.price<=0||
     !Number.isFinite(r.pct)||!Number.isFinite(r.reportedPct)||Math.abs(r.pct-r.reportedPct)>.011||
     !Number.isSafeInteger(r.quoteAt)||!Number.isSafeInteger(r.receivedAt)||r.quoteAt>r.receivedAt||
     // The supplement may arrive later, but its quote must already belong
     // to the independently checked closing snapshot.
     r.receivedAt>pair.knownAt||r.quoteAt<Date.parse(day+'T15:00:00+08:00')||
     r.quoteAt>=Date.parse(day+'T00:00:00+08:00')+86400000)return failed;
 }
 if(kind==='down'){
  const audit=checkPool('REVIEW04',data,day);
  if(audit.missing.length||audit.conflicts.length||data.items.some(r=>up.has(r.code)||r.pct>=0||
    !nonNegInt(r.days)||nonNegInt(r.opened)===null))return failed;
 }else{
  const p=data.promotion,groups=new Map();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(p?.previousDay)||p.previousDay>=day||!Array.isArray(p.stages))return failed;
  for(const row of data.items){
   const n=row.previousLevel;
   if(!nonNegInt(n)||row.currentLevel!==(up.get(row.code)??null)||
      !Number.isFinite(row.limitUpPrice)||row.price>row.limitUpPrice||
      (row.price===row.limitUpPrice)!==up.has(row.code)||up.has(row.code)&&row.currentLevel!==n+1)return failed;
   if(!groups.has(n))groups.set(n,[]);
   groups.get(n).push(row);
  }
  const prior=new Set(data.items.map(r=>r.code));
  if([...up].some(([code,n])=>n>1&&!prior.has(code))||groups.size!==p.stages.length||
     p.stages.some((s,i)=>!s||i&&s.level>=p.stages[i-1].level||!groups.has(s.level)||
       groups.get(s.level).length!==s.total||groups.get(s.level).filter(r=>r.currentLevel).length!==s.promoted))return failed;
 }
 return data;
}

export function rankedReview(pair){
 const g=pair.groups,byCode=new Map(pair.items.filter(x=>x.limitUp).map(x=>[x.code,x]));
 if(!g||g.day!==pair.day||g.caliber!=='ths-labels-on-eastmoney-sealed'||g.scoreCaliber!=='eastmoney-lbc'||
    !Number.isSafeInteger(g.knownAt)||g.knownAt<pair.knownAt||g.knownAt>Date.now()||g.tagged!==pair.sealed||
    !Array.isArray(g.themes)||!g.themes.length||new Set(g.themes.map(t=>t.name)).size!==g.themes.length||
    g.themes.some((t,i)=>!t.name||!Array.isArray(t.codes)||!t.codes.length||t.strength!==t.codes.length||
       t.strength!==new Set(t.codes).size||t.codes.some(c=>!byCode.has(c))||i&&t.strength>g.themes[i-1].strength)||
    new Set(g.themes.flatMap(t=>t.codes)).size!==pair.sealed)return null;
 const themes=new Map(g.themes.map(t=>[t.name,t.codes]));
 if(!Array.isArray(g.leaders)||g.leaders.length!==byCode.size||new Set(g.leaders.map(x=>x.code)).size!==byCode.size||
    g.leaders.some((x,i)=>!byCode.has(x.code)||x.score!==byCode.get(x.code).limitUpDays||!nonNegInt(x.score)||
       i&&x.score>g.leaders[i-1].score||!Array.isArray(x.roles)||x.roles.some(v=>!themes.get(v.theme)?.includes(x.code)||
       !themes.get(v.theme)?.includes(v.leader)||!v.basis||!v.role)))
   return {...g,leaders:null};
 return g;
}
