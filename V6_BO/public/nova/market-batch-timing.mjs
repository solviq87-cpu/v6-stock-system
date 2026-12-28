import {readableSection} from './muse-wiring-state.mjs';
// One market generation only. Snapshot capture precedes publication and
// neither timestamp is a security's source clock.
const count=n=>Number.isSafeInteger(n)&&n>=0;
const number=n=>count(n)?String(n):'未核';
const clock=t=>new Date(t+28800000).toISOString().slice(0,23).replace('T',' ');
const elapsed=(a,b)=>count(a)&&count(b)&&a>0&&b>=a?number(b-a)+' 毫秒':'未核';
// The projected reader drops the raw quality block (including "expired",
// which is a count here). Only carry text calculated locally, never wire text.
export const coverageKey=Symbol('publicationCoverage');
// Validate the aggregate from the committed sweep. No stock lists or
// permissions belong in this display projection.
export function backupPublicationBreakdown(a){
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const {listings:l,base10m:b,sourceComparison:s,captureSession:c}=a;
 const p=b?.backupAudit;
 if(!p||!s||!l||a.primarySkipped||c?.status!=='continuous'||!c.startWindow||c.startWindow!==c.endWindow||
    ![a.rosterSha256,a.snapshotVersion].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||
    !['returned','failed'].includes(s.outcome)||p.verifiedIndependent!==false||p.netIndependent!==null||
    ![p.requested,p.alreadyCovered,p.recoveredAbsent,p.recoveredIncomplete,l.expected,l.receivedAt,
      a.startedAt,a.publishedAt,s.returned,s.absent,b.eligible,b.primaryEligible,b.backupRecovered].every(count)||
    !l.receivedAt||l.receivedAt>a.startedAt||a.startedAt>a.publishedAt||!l.expected||b.expected!==l.expected||
    b.maxAgeMs!==600000||b.checkedAt!==a.publishedAt||s.returned+s.absent!==l.expected||
    b.eligible>l.expected||b.primaryEligible+b.backupRecovered>b.eligible||p.requested>l.expected||
    p.alreadyCovered+p.recoveredIncomplete>s.returned||p.recoveredAbsent>s.absent||
    p.recoveredAbsent+p.recoveredIncomplete!==b.backupRecovered||p.alreadyCovered+b.backupRecovered>p.requested)return null;
 return p;
}
export function batchCoverage(a,day){
 const {listings:l,base10m:b,rosterQuality:q,sourceComparison:s,captureSession:c}=a;
 if(!l||!b||!q||!day||l.day!==day||c?.status!=='continuous'||!c.startWindow||c.startWindow!==c.endWindow||
    !/^[a-f0-9]{64}$/.test(a.rosterSha256)||
    ![l.receivedAt,l.expected,l.covered,l.missing,b.eligible,b.expired,b.unverified,q.absent,q.duplicate,q.conflict,q.outside].every(count)||
    !l.receivedAt||l.receivedAt>a.startedAt||!l.expected||l.covered+l.missing!==l.expected||
    q.absent+q.duplicate!==l.missing||b.expected!==l.expected||b.checkedAt!==a.publishedAt||
    b.maxAgeMs!==600000||b.eligible+b.expired+b.unverified!==l.expected)return '';
 const audit=backupPublicationBreakdown(a);
 const paired=s&&(b.backupAudit===undefined||audit)&&[s.returned,s.absent,b.primaryEligible,b.backupRecovered].every(count)&&
    s.returned+s.absent===l.expected&&b.primaryEligible+b.backupRecovered<=b.eligible;
 const inputs=a.baseInputs;
 const fields=inputs&&[inputs.sameRound,inputs.missingSpeed,inputs.complete].every(count)&&
  inputs.sameRound<=l.covered&&inputs.complete+inputs.missingSpeed<=inputs.sameRound?
  ' · 同轮报价 '+inputs.sameRound+' · 缺涨速 '+inputs.missingSpeed+' · 异动初筛字段齐备 '+inputs.complete:'';
 const buckets=[q.beforeReceipt,q.afterReceipt,q.unclassified,q.unknown,q.incomplete,q.usableTime,q.conflict];
 const timing=buckets.every(count)&&buckets.reduce((n,v)=>n+v,0)===l.covered&&
   count(c.sameSessionFresh)&&c.sameSessionFresh<=q.usableTime?
  ' · 发布时15秒诊断 · 同时段有效 '+c.sameSessionFresh+' · 收到时已超时 '+q.beforeReceipt+
  ' · 收到后至发布超时 '+q.afterReceipt+' · 超时原因未明 '+q.unclassified:'';
 const skipped=a.primarySkipped==='transport-circuit'?'主源熔断':a.primarySkipped==='not-dispatched'?'主源未派发':'';
 return '发布时名册 '+l.expected+' · 覆盖 '+l.covered+' · 缺失 '+l.missing+' · 名册外 '+q.outside+' · 冲突 '+q.conflict+
  ' · 10分钟初筛有效 '+b.eligible+' · 过期 '+b.expired+' · 未核 '+b.unverified+
  (paired&&!skipped?' · 主源缺报 '+s.absent+' · 主源有效 '+b.primaryEligible+' · 备源补回 '+b.backupRecovered+
    (audit?' · 可核请求 '+audit.requested+' · 上游独立性未核':''):(skipped?' · '+skipped:'')+' · 主备对照未判定')+fields+timing+
  '。即时确认仍须核对15秒内报价。';
}
export function batchPanel(state,now=Date.now()){
 const a=state?.marketAcquisition,d=state?.dashboard??state?.acquisitionBinding;
 if(!a||!d||a.canTrade!==false||a.canNotify!==false||a.fullMarketCertified!==false||
    a.stale||a.error||a.conflict||!readableSection(a)||!Array.isArray(a.batchTimings)||!a.batchTimings.length||
    !/^[a-f0-9]{64}$/.test(a.snapshotVersion)||a.snapshotVersion!==d.snapshotVersion||
    ![a.startedAt,a.stockSnapshotAt,a.publishedAt].every(count)||a.startedAt<=0||
    a.startedAt>a.stockSnapshotAt||a.stockSnapshotAt!==d.observedAt||
    a.stockSnapshotAt>a.publishedAt||a.publishedAt>now||a.publishedAt>8e15||
    clock(a.publishedAt).slice(0,10)!==state.marketClock?.day)return null;
 const box=document.createElement('details');
 box.dataset.batchTiming=a.snapshotVersion;
 box.className='small muted';
 box.style.overflowWrap='anywhere';
 const line=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;box.append(node);};
 line('summary','全市场分批回执 · '+number(a.batchTimings.length)+' 批');
 line('p','快照 '+clock(d.observedAt)+' · 发布 '+clock(a.publishedAt)+' 北京时间 · 整轮 '+elapsed(a.startedAt,a.publishedAt)+'。仅记录采集过程，个股时效按原报价核对。');
 const coverage=a[coverageKey]??batchCoverage(a,state.marketClock.day);
 if(coverage)line('p',coverage);
 for(const [i,t] of a.batchTimings.entries()){
  if(!t)continue;
  const source=({eastmoney:'东财',tencent:'腾讯'})[t.provider]||'来源待核';
  const outcome=({restricted:'来源限制',failed:'请求失败',empty:'空回包','admission-held':'本地未派发'})[t.outcome];
  line('p','第 '+(i+1)+' 批 · '+source+(outcome?' · '+outcome:'')+(t.page?' 第 '+number(t.page)+' 页':'')+' · 提交 '+number(t.returned)+' 条 · 计算排队耗时 '+elapsed(t.enqueuedAt,t.workStartedAt)+' · 处理 '+elapsed(t.workStartedAt,t.completedAt)+' · 入队至策略首读 '+elapsed(t.enqueuedAt,t.strategyReadAt));
  if(t.repairRound)line('p','补页轮次 '+number(t.repairRound)+' · 补页新增证券 '+number(t.newSymbols)+' · 同名册发布时初筛有效 '+number(t.recoveredAtPublication));
  const p=t.pressure;
  if(p)line('p','入队时研究档案待读 '+number(p.waitingReads)+' · 运行中研究任务 '+number(p.activeResearch)+' · 后台占用 / 新任务上限 '+number(p.backgroundActive)+' / '+number(p.backgroundLimit)+' · 风控占用 / 专用名额 '+number(p.riskActive)+' / '+number(p.riskLimit));
 }
 return box;
}
