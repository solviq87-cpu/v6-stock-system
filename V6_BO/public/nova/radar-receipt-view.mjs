import {h,dateTime,format,percent} from './ui.js';
import {rowRejection} from './muse-wiring-state.mjs';
import {createRadarCohortPanel,radarWeekend} from './radar-cohort-view.mjs';
// Read only the original dedicated public receipts. No new ranking or polling.
const count=v=>Number.isSafeInteger(v)&&v>=0;
const time=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const chinaDay=v=>time(v)?new Date(v+28800000).toISOString().slice(0,10):null;
const codeOk=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const positive=v=>finite(v)&&v>0;
const recent=(at,now)=>time(at)&&time(now)&&at<=now&&now-at<=15000;
// A restored confirmation can explain expiry, never authorize a new signal.
export function radarConfirmationTime(row,frame){
 const at=row?.confirmedQuote?.quoteAt,checked=row?.lastConfirmedAt;
 return time(at)&&time(checked)&&time(frame?.asOf)&&at<=checked&&checked<=frame.asOf&&
  chinaDay(at)===frame.day&&chinaDay(checked)===frame.day?at:null;
}
export function radarDisplayClock(asOf,wallNow,elapsedMs){
 const valid=time(asOf)&&time(wallNow)&&asOf<=wallNow+15000&&finite(elapsedMs)&&elapsedMs>=0;
 return {valid,now:valid?Math.max(wallNow,asOf+Math.floor(elapsedMs)):wallNow};
}
const names={'radar/market-discovery':'市场异动','radar/prior-high':'突破前高','radar/small-up':'连续小阳观察','radar/flow-trend':'资金趋势','radar/limit-observation':'涨停观察'};
// These are the six original targets. Similar native N-limit/platform shapes
// do not substitute for the independent N-reversal or WEB box definitions.
const patternDefinitions=[
 ['research/n-reversal','research-bar-patterns-v1','research','N字反转（实验定义）'],
 ['fourteen/volume-left-peak','v6-fourteen-native-2','native','倍量过左峰（原第13条）'],
 ['fourteen/ma-glue-break','v6-fourteen-native-2','native','均线粘合突破（原第3条子条件）'],
 ['research/web-box-break-close','research-bar-patterns-v1','research','箱体突破（原WEB收盘重放）'],
 ['research/old-duck-head','research-bar-patterns-v1','research','老鸭头（实验定义）'],
 ['analysis/strong-trend-shape','native-analysis-shapes-v1','native','强势趋势（原形态条件）']
];
const patternReasonLabels={
 'evaluator-not-eligible':'原评价门禁未通过',
 'history-missing':'未取得原日线',
 'history-incompatible':'原日线身份、口径或时点不相容',
 'history-window-insufficient':'原日线窗口不足',
 'history-input-invalid':'原日线输入未通过校验',
 'security-identity-unavailable':'证券名称或限幅身份不足',
 'pattern-calculation-unavailable':'原形态计算未取得结果',
 'pattern-receipt-unavailable':'未取得形态执行回执'
};
function patternExecutionLines(r,publication=false){
 const p=r.patternExecution,m=r.modes,unknown=['六类形态本批识别回执待核验'];
 if(p==null)return ['六类形态本批识别回执未提供，不能从五个公开信号分支推断。'];
 if(p.schemaVersion!==1||p.scope!==(publication?'original-listed-publication-pattern-execution':'original-public-sub-batch-pattern-execution')||p.evaluated!==m.evaluated||p.reused!==m.reused||
    p.verifiedLive!==false||p.sourceAndFinalityCertified!==false||p.canTrade!==false||p.canNotify!==false||
    !Array.isArray(p.patterns)||p.patterns.length!==patternDefinitions.length)return unknown;
 const lines=[publication?'六类形态 · 本次名册批次，按证券计数，与量化六条件分开统计。':'六类形态 · 本公开子批所供日线识别；实验定义与原条件分别列示。'];
 const h=p.adjustedHistory;
 if(h!==undefined){
  if(h?.priceBasis!=='qfq'||!count(h.evaluated)||!count(h.reused)||h.evaluated>m.evaluated||h.reused>m.reused||
     !day(h.earliestEnd)||!day(h.latestEnd)||h.earliestEnd>h.latestEnd||!h.evaluated&&!h.reused)return unknown;
  lines.push('前复权日线 · 实算 '+h.evaluated+' 只 · 缓存 '+h.reused+' 只 · 窗口末日 '+h.earliestEnd+
    (h.latestEnd!==h.earliestEnd?' 至 '+h.latestEnd:'')+' · 不与未复权现价拼接');
 }
 const fields=['matched','checkedNoHit','notChecked','reusedMatched','reusedCheckedNoHit','reusedNotChecked','reusedUnknown'];
 for(const [id,version,kind,label]of patternDefinitions){
  const rows=p.patterns.filter(x=>x?.id===id),x=rows[0];
  if(rows.length!==1||x.version!==version||x.kind!==kind||!fields.every(k=>count(x[k]))||
     x.matched+x.checkedNoHit+x.notChecked!==m.evaluated||x.reusedMatched+x.reusedCheckedNoHit+x.reusedNotChecked+x.reusedUnknown!==m.reused||
     !Array.isArray(x.missingReasons)||x.missingReasons.length>Object.keys(patternReasonLabels).length)return unknown;
  let evaluatedMissing=0,reusedMissing=0;const reasons=[],seen=new Set();
  for(const reason of x.missingReasons){
   if(!Object.hasOwn(patternReasonLabels,reason?.reason)||seen.has(reason.reason)||!count(reason.evaluated)||!count(reason.reused)||reason.evaluated+reason.reused===0)return unknown;
   seen.add(reason.reason);evaluatedMissing+=reason.evaluated;reusedMissing+=reason.reused;
   reasons.push(patternReasonLabels[reason.reason]+'（实算 '+reason.evaluated+' / 缓存 '+reason.reused+'）');
  }
  if(evaluatedMissing!==x.notChecked||reusedMissing!==x.reusedNotChecked)return unknown;
  lines.push(label+'：实算 命中 '+x.matched+' / 未命中 '+x.checkedNoHit+' / 未检查 '+x.notChecked+'；缓存 命中 '+x.reusedMatched+' / 未命中 '+x.reusedCheckedNoHit+' / 未检查 '+x.reusedNotChecked+' / 回执未知 '+x.reusedUnknown);
  if(reasons.length)lines.push(label+' · 缺项：'+reasons.join('、'));
 }
 return [...lines,'形态识别不改变原信号、排名、推送或交易准入；日线来源与定稿仍按原证据核验。'];
}
function executionLines(b){
 const r=b.ruleExecution,m=r?.modes,ks=['evaluated','reused','duplicate','quote-blocked','older-quote'];
 const fields=['matched','checkedNoHit','notChecked','reusedMatched','reusedCheckedNoHit','reusedNotChecked','reusedUnknown'];
 const unknown=['逐策略原执行回执待核验'];
 const baseOnly=r?.baseOnly===undefined?0:r.baseOnly;
 if(!count(baseOnly)||baseOnly+b.qualified>b.received||r?.scope!=='original-public-sub-batch-rule-execution'||r.receivedRows!==b.received||!count(r.distinctSecurities)||!ks.every(k=>count(m?.[k]))||ks.reduce((s,k)=>s+m[k],0)!==r.distinctSecurities||r.distinctSecurities+m.duplicate!==b.received||m.evaluated+m.reused+m['older-quote']!==b.qualified+baseOnly||!Array.isArray(r.rules)||r.rules.length!==5)return unknown;
 const lines=['实算 '+m.evaluated+' 只 · 缓存 '+m.reused+' 只 · 重复 '+m.duplicate+' · 报价门禁 '+m['quote-blocked']+' · 旧报价 '+m['older-quote']];
 if(baseOnly)lines.push('其中仅基础筛选 '+baseOnly+' 行，规则命中不表示即时确认。');
 for(const [id,name]of Object.entries(names)){
  const rows=r.rules.filter(x=>x?.id===id),x=rows[0];
  if(rows.length!==1||!fields.every(k=>count(x[k]))||x.matched+x.checkedNoHit+x.notChecked!==m.evaluated||x.reusedMatched+x.reusedCheckedNoHit+x.reusedNotChecked+x.reusedUnknown!==m.reused)return unknown;
  lines.push(name+'：实算 命中 '+x.matched+' / 未产生信号 '+x.checkedNoHit+' / 未执行 '+x.notChecked+'；缓存 命中 '+x.reusedMatched+' / 未产生信号 '+x.reusedCheckedNoHit+' / 未执行 '+x.reusedNotChecked+' / 未知 '+x.reusedUnknown);
 }
 return [...lines,...patternExecutionLines(r)];
}

function publicationCoverageLines(c,d,at,now){
 const unknown=['交易所名册分母或同批扫描覆盖待核验'];
 if(c?.schemaVersion!==1||c.scope!=='original-market-publication-dated-listing'||c.day!==d||chinaDay(now)!==d||
   !hash(c.snapshotVersion)||!hash(c.rosterSha256)||![c.rosterReceivedAt,c.receivedAt,c.checkedAt].every(t=>time(t)&&t<=at&&chinaDay(t)===d)||
   c.rosterReceivedAt>c.receivedAt||c.receivedAt>c.checkedAt||!count(c.listed)||c.listed===0||c.listed>6500||
   !count(c.receivedListed)||c.receivedListed>c.listed||!count(c.outsideRoster)||c.receivedListed+c.outsideRoster>6500||
   c.missingListed!==c.listed-c.receivedListed||c.fullMarketCertified!==false||c.allRulesCertified!==false||
   c.canTrade!==false||c.tradablePopulation!==null)return unknown;
 const modes=['evaluated','reused','duplicate','quote-blocked','older-quote'],keys=['pending',...modes,'superseded','abandoned'],m=c.counts;
 if(!keys.every(k=>count(m?.[k])&&m[k]<=6500)||keys.reduce((n,k)=>n+m[k],0)!==c.receivedListed)return unknown;
 const processed=modes.reduce((n,k)=>n+m[k],0),evaluated=m.evaluated,accounted=evaluated+m.reused;
 const ratio=n=>+(100*n/c.listed).toFixed(2),status=m.pending?'pending':accounted===c.listed?'settled-received-scope':'settled-with-gaps';
 if(c.processedListed!==processed||c.evaluatedListed!==evaluated||c.evaluationAccountedListed!==accounted||
   c.processedPct!==ratio(processed)||c.evaluatedPct!==ratio(evaluated)||c.evaluationAccountedPct!==ratio(accounted)||c.status!==status)return unknown;
 const b=c.branches;
 if(b!==undefined&&(!['checked','notChecked','missing','withMatch'].every(k=>count(b?.[k]))||
    b.checked+b.notChecked+b.missing!==accounted||b.withMatch>b.checked))return unknown;
 const freshness=recent(c.receivedAt,now)?'本次行情发布批次':'上次行情发布批次（历史进度，非实时行情）';
 return [freshness+' · '+dateTime(c.receivedAt)+' · 批次 '+c.snapshotVersion.slice(0,12),
  '交易所挂牌名册 '+c.listed+' 只 · 本批收到 '+c.receivedListed+' 只 · 名册内未收到 '+c.missingListed+' 只 · 名册外 '+c.outsideRoster+' 只',
  (b?'入口筛选实算覆盖 ':'名册实算覆盖 ')+evaluated+'/'+c.listed+' · '+format(c.evaluatedPct,2)+'% · 原缓存复用 '+m.reused+' 只 · 实算或缓存覆盖 '+format(c.evaluationAccountedPct,2)+'%',
  ...(b?['五条公开规则中至少核对一条 '+b.checked+' 只 · 均未检查 '+b.notChecked+' 只 · 缺回执 '+b.missing+' 只',
   '核对范围内至少一条匹配 '+b.withMatch+' 只 · 含缓存，不代表即时确认或全规则命中']:[]),
  '实际经过原队列处理 '+processed+'/'+c.listed+' · '+format(c.processedPct,2)+'% · 待处理 '+m.pending+' 只',
  '重复 '+m.duplicate+' · 报价门禁 '+m['quote-blocked']+' · 旧报价 '+m['older-quote']+' · 被新报价替换 '+m.superseded+' · 中止 '+m.abandoned,
  (status==='pending'?'原发布批次仍有待处理证券':status==='settled-with-gaps'?'原批次处理结束，仍有未评价缺口':'原挂牌成员均有实算或缓存记录')+' · '+dateTime(c.checkedAt),
  '名册证据 '+c.rosterSha256.slice(0,12)+' · '+dateTime(c.rosterReceivedAt)+' · 挂牌分母非可交易总数，不认证全部策略、行情真实性或交易许可。',
  ...(!m.pending&&c.patternExecution?patternExecutionLines({patternExecution:c.patternExecution,modes:m},true):[])];
}
export function scanReadout(radar,now){
 const p=radar?.scanProgress,d=radar?.day,at=radar?.asOf;
 if(p?.schemaVersion!==1||p.scope!=='original-public-radar-readout'||!day(d)||p.day!==d||!time(at)||!time(now)||at>now||p.fullMarketCertified!==false||p.progressPercent!==null||p.canTrade!==false)return ['公开扫描回执待核验','不以旧合并回执或空列表推断全市场完成。'];
 const same=v=>time(v)&&v<=at&&chinaDay(v)===d,w=p.work;
 let status='原公开队列状态未知';
 if(p.currentDay===true&&chinaDay(now)===d&&count(w?.pending)&&w.pending<=6500&&same(w.reportedAt)){
  if(w.status==='failed'&&['capacity-exceeded','observation-failed'].includes(w.failure))status=(recent(w.reportedAt,now)?'原公开队列报告失败':'原公开队列上次报告失败')+' · '+(w.failure==='capacity-exceeded'?'容量超限':'观察失败');
  else if(w.pending===0&&w.status==='queue-empty-reported')status='原队列曾报告为空，非全市场扫描完成';
  else if(w.pending>0&&['pending-reported','pending-unconfirmed'].includes(w.status))status=(w.status==='pending-reported'&&recent(w.reportedAt,now)?'原队列报告待处理 ':'上次报告待处理（时效待核验） ')+w.pending+' 只';
  if(status!=='原公开队列状态未知')status+=' · '+dateTime(w.reportedAt);
 }
 const lines=[status,...publicationCoverageLines(p.publicationCoverage,d,at,now)],b=p.lastBatch;
 if(b?.scope==='last-public-observation-batch'&&same(b.checkedAt)&&count(b.received)&&count(b.qualified)&&b.qualified<=b.received){
  lines.push('上次公开子批：'+b.qualified+'/'+b.received+(b.ruleExecution?.baseOnly?' 行满足即时门槛 · ':' 行合格 · ')+dateTime(b.checkedAt));
  if(b.qualified>0&&same(b.firstQuoteAt)&&same(b.lastQuoteAt)&&b.firstQuoteAt<=b.lastQuoteAt&&b.lastQuoteAt<=b.checkedAt&&b.spanMs===b.lastQuoteAt-b.firstQuoteAt)lines.push('原报价 '+dateTime(b.firstQuoteAt)+' 至 '+dateTime(b.lastQuoteAt)+' · '+b.spanMs+' 毫秒');
  lines.push(...executionLines(b));
 }else lines.push('上次公开子批回执未知');
 const a=p.archive;
 if(a?.scope==='public-archive-observed-strategies'&&a.available===true&&count(a.securitiesWithVerifiedHits)&&count(a.securitiesWithMissingEvidence)&&Array.isArray(a.strategies)){
  lines.push('公开归档：有规则证据 '+a.securitiesWithVerifiedHits+' 只 · 缺证据 '+a.securitiesWithMissingEvidence+' 只（可重叠）');
  if(a.strategies.every(x=>text(x?.id)&&text(x.version)&&count(x.archivedSecurities)&&x.archivedSecurities<=a.securitiesWithVerifiedHits)&&new Set(a.strategies.map(x=>JSON.stringify([x.id,x.version]))).size===a.strategies.length){
   for(const x of a.strategies.slice(0,12))lines.push('归档 '+(names[x.id]||x.id)+' · '+x.version+' · '+x.archivedSecurities+' 只');
   if(a.strategies.length>12)lines.push('仅展示前12个规则版本');
  }else lines.push('归档明细异常，暂不展示');
 }else lines.push('公开归档统计未知，不按零计');
 return [...lines,'子批、缓存及归档观察不是全市场覆盖率、当前命中总量或策略收益。'];
}
// Only validated original events; no client-side timers or fabricated progress.
export function runtimeLogReadout(radar,now){
 const d=radar?.day,at=radar?.asOf,p=radar?.scanProgress,l=p?.runtimeLog;
 const unavailable=['公开运行日志不可用；本进程不提供历史日志。'];
 if(!day(d)||chinaDay(now)!==d||!time(at)||at>now||p?.schemaVersion!==1||p.day!==d||p.scope!=='original-public-radar-readout'||p.canTrade!==false||
    p.currentDay!==true||p.fullMarketCertified!==false||p.progressPercent!==null||
    l?.schemaVersion!==1||l.scope!=='original-public-runtime-log'||l.day!==d||l.persistent!==false||l.canTrade!==false||
    typeof l.truncated!=='boolean'||!Array.isArray(l.entries)||l.entries.length>48||l.truncated&&l.entries.length!==48)return unavailable;
 const rows=[];let last=0;
 for(const e of l.entries){
  if(!time(e?.at)||e.at<last||e.at>at||chinaDay(e.at)!==d)return unavailable;
  last=e.at;
  if(e.kind==='queue'){
   if(!count(e.pending)||e.pending>6500||![null,'capacity-exceeded','observation-failed'].includes(e.failure))return unavailable;
   let line=dateTime(e.at)+' · '+(e.failure==='capacity-exceeded'?'队列容量超限':e.failure==='observation-failed'?'观察失败':'原公开队列待处理 '+e.pending+' 只');
   const c=e.publication;
   if(c!==null){
    if(!hash(c?.snapshotVersion)||!count(c.listed)||c.listed<1||c.listed>6500||!count(c.processed)||!count(c.evaluated)||c.evaluated>c.processed||c.processed>c.listed)return unavailable;
    line+=' · 批次 '+c.snapshotVersion.slice(0,12)+' · 原名册实算 '+c.evaluated+'/'+c.listed+' · 已处理 '+c.processed+'/'+c.listed;
   }
   rows.push(line);
  }else if(e.kind==='public-batch'){
   const baseOnly=e.baseOnly===undefined?0:e.baseOnly;
   if(!count(e.received)||!count(e.qualified)||!count(baseOnly)||baseOnly+e.qualified>e.received||
      !(e.evaluated===null&&e.reused===null||count(e.evaluated)&&count(e.reused)&&e.evaluated+e.reused<=e.qualified+baseOnly))return unavailable;
   rows.push(dateTime(e.at)+' · 公开子批 '+e.qualified+'/'+e.received+(baseOnly?' 行满足即时门槛 · 仅基础筛选 '+baseOnly+' 行 · ':' 行合格 · ')+(e.evaluated===null?'实算/缓存待核验':'实算 '+e.evaluated+' · 缓存 '+e.reused));
  }else return unavailable;
 }
 return ['仅本进程当日公开事件；'+(l.truncated?'已截断，仅最近48条。':'不代表完整历史。'),...(rows.length?rows.reverse():['本进程尚未记录公开事件。']),'原队列为空不等于全市场扫描完成。'];
}
export function publicationProgress(radar,now){
 const p=radar?.scanProgress,d=radar?.day,at=radar?.asOf,c=p?.publicationCoverage;
 if(!day(d)||!time(at)||!time(now)||at>now||p?.schemaVersion!==1||p.scope!=='original-public-radar-readout'||p.day!==d||
    p.fullMarketCertified!==false||p.progressPercent!==null||p.canTrade!==false||publicationCoverageLines(c,d,at,now).length<=1)return null;
 return {listed:c.listed,processed:c.processedListed,evaluated:c.evaluatedListed,...(c.branches?{checked:c.branches.checked}:{}),historical:!recent(c.receivedAt,now)};
}
// A receipt's channel and the original signal's visibility are separate facts.
export function notificationReceiptLines(row,role,now){
 if(role!=='edit')return [];
 const unavailable=['原通知回执待核验；缺失不等于未发送。'];
 if(!time(now)||!Array.isArray(row?.notifications)||!Array.isArray(row.signalIds)||!row.signalIds.length||
    !row.signalIds.every(hash)||new Set(row.signalIds).size!==row.signalIds.length)return unavailable;
 const channels={'feishu-public':'历史飞书公共','feishu-private':'飞书私密','legacy-public-fallback':'历史公共退回记录',email:'历史邮箱',unknown:'原通道未知'};
 const states={'gateway-accepted':'网关受理 · 接收端未确认',queued:'已排队 · 接收端未确认','not-sent':'本次未外发',unconfirmed:'投递未确认',unknown:'投递状态未知'};
 const reasons={replica:'副本实例拦截',subscription:'股票订阅未通过',quota:'条数限制',quiet:'夜间静默',
  evidence:'推荐证据未通过','private-only':'私密通道未外发'};
 const rows=[],ids=new Set(row.signalIds),matched=new Set(),accepted=new Set();
 for(const n of row.notifications){
  if(!time(n?.at)||n.at>now||typeof n.channel!=='string'||typeof n.deliveryStatus!=='string'||
     !Object.hasOwn(channels,n.channel)||!Object.hasOwn(states,n.deliveryStatus)||
     n.receiverConfirmed!==false||n.gatewayAccepted!==({ 'gateway-accepted':true,'not-sent':false }[n.deliveryStatus]??null)||
     typeof n.attemptFailed!=='boolean'||n.attemptFailed&&n.deliveryStatus!=='unconfirmed'||!Array.isArray(n.signals)||!n.signals.length||n.signals.length>1000||
     n.signals.some(s=>!hash(s?.id)||!ids.has(s.id)||!['public','private'].includes(s.scope))||
     new Set(n.signals.map(s=>s.id)).size!==n.signals.length)continue;
  const warn=n.signals.some(s=>s.scope==='private')&&['feishu-public','legacy-public-fallback','email'].includes(n.channel);
  if(n.scopeWarning!==(warn?'private-signal-nonprivate-channel':'none'))continue;
  const clocks=n.triggerTimes;
  if(clocks!==undefined&&(!Array.isArray(clocks)||clocks.length!==n.signals.length||
     clocks.some(t=>t!==null&&(!time(t)||t>n.at))))continue;
  if(n.stopReason!==undefined&&(n.deliveryStatus!=='not-sent'||typeof n.stopReason!=='string'||!Object.hasOwn(reasons,n.stopReason)))continue;
  for(const s of n.signals){
   matched.add(s.id);
   if(!warn&&n.gatewayAccepted===true&&['feishu-public','feishu-private'].includes(n.channel))accepted.add(s.id);
  }
  const refs=n.signals.slice(0,8).map((s,i)=>(s.scope==='public'?'公开':'私密')+' '+s.id.slice(0,12)+
   (time(clocks?.[i])?'（触发至登记 '+(n.at-clocks[i])+' 毫秒）':'（触发时间待核）')).join('、');
  rows.push(dateTime(n.at)+' · '+channels[n.channel]+' · '+(n.attemptFailed?'通道失败记录 · 接收端未确认':states[n.deliveryStatus])+
   (n.stopReason?' · '+reasons[n.stopReason]:'')+
   ' · 原信号 '+refs+(n.signals.length>8?'（另有 '+(n.signals.length-8)+' 项）':'')+(warn?' · 历史通道范围不一致，待安全核对':''));
 }
 if(!rows.length&&row.notifications.length)return unavailable;
 const missing=row.signalIds.filter(id=>!matched.has(id));
 return ['本页流水已关联 '+matched.size+'/'+ids.size+' 项同股信号 · 范围一致的飞书网关受理 '+accepted.size+' 项（按信号去重）',
  ...(missing.length?['未匹配 '+missing.length+' 项 · '+missing.slice(0,8).map(id=>id.slice(0,12)).join('、')+
    (missing.length>8?' 等':'')+'。缺失不等于未发送。']:[]),
  ...rows.slice(0,24),...(rows.length>24?['仅展示原流水前24条匹配回执']:[]),
  '时间差只计到原流水登记。飞书网关受理不代表手机收到或用户查看；本页仅核对原流水，不触发重发。'];
}
const grades={'risk-review':'风险审查','evidence-review':'证据审查','confirmed-observation':'原确认时点对齐','waiting-observation':'等待原确认','archive-review':'仅归档观察',unknown:'待核验'};
// The first rule hit can be much older than the current revision.
// A cached rule confirmation must still have been observable at display time.
// Independently rederive the public classification in radar-rule-execution.
// Neither a stored aggregate nor a display label can define a new family.
const radarFamilies=Object.freeze({'radar/market-discovery':'intraday','radar/prior-high':'trend',
 'radar/small-up':'latent','radar/flow-trend':'funds','radar/limit-observation':'relay'});
const nativeFamilies=[[/竞价/,'auction'],[/连板|涨停|反包/,'relay'],[/龙头/,'leader'],[/资金|大单|流入/,'funds'],
 [/回踩|修复|弱转强/,'repair'],[/趋势|突破/,'trend'],[/板块|轮动/,'sector'],[/公告|事件|业绩/,'event']];
function publicFamily(id){
 if(Object.hasOwn(radarFamilies,id))return radarFamilies[id];
 if(!id.startsWith('native/'))return null;
 return nativeFamilies.find(([expression])=>expression.test(id.slice(7)))?.[1]??null;
}
const adverseRuleStatus=/^(?:withdrawn|retracted|revoked|superseded|invalidated|expired|conflict(?:ing)?|unavailable|partial|stale|simulated|synthetic|fixture|mock)$/i;
const ruleClocks=['publishedAt','firstKnownAt','knownAt','availableAt','firstObservedAt','receivedAt','retrievedAt',
 'capturedAt','recordedAt','observedAt','revisedAt','sourceTimestamp','quoteAt','vendorQuoteAt','quoteAvailableAt','priceKnownAt','amountKnownAt'];
function ruleReceiptKnown(hit,at,depth=0){
 if(!hit||typeof hit!=='object'||Array.isArray(hit)||depth>4||rowRejection(hit))return false;
 if(['status','state','evidenceStatus','feedStatus','quoteStatus'].some(k=>typeof hit[k]==='string'&&adverseRuleStatus.test(hit[k].trim()))||
    ['withdrawn','revoked','retracted','invalidated','superseded','expired','conflict','sourceConflict','quoteConflict',
     'quoteSourceConflict','partial','stale','simulated','synthetic','fixture','mock','testSample'].some(k=>Object.hasOwn(hit,k)&&hit[k]!==false)||
    ['withdrawnAt','revokedAt','retractedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>hit[k]!=null)||
    ['complete','isClosed','closed','final','finalized','valid','usable','ok'].some(k=>Object.hasOwn(hit,k)&&hit[k]!==true))return false;
 for(const k of ruleClocks){
  if(!Object.hasOwn(hit,k)||hit[k]===null&&(k==='sourceTimestamp'||k==='quoteAt'))continue;
  if(!time(hit[k])||hit[k]>at)return false;
 }
 if(hit.firstKnownAt>hit.knownAt)return false;
 return ['quality','feed','sourceReceipt','provenance'].every(k=>hit[k]==null||ruleReceiptKnown(hit[k],at,depth+1));
}
function publicRevisionKnown(row,d,now){
 const parts=Array.isArray(row?.sourceConclusions)?row.sourceConclusions.filter(x=>x?.scope==='public'):[];
 if(parts.length!==1||!time(now))return false;
 const p=parts[0];
 const single=row.sourceConclusions.length===1;
 const observed=p.observedAt??(single?row.observedAt:null)??now;
 const known=(t,limit)=>time(t)&&t<=limit&&chinaDay(t)===d;
 if(single&&Object.hasOwn(row,'observedAt')&&
    (!known(row.observedAt,now)||Object.hasOwn(p,'observedAt')&&row.observedAt!==p.observedAt))return false;
 if(Object.hasOwn(p,'observedAt')&&!known(p.observedAt,now)||
    Object.hasOwn(p,'firstDiscoveredAt')&&!known(p.firstDiscoveredAt,observed)||
    Object.hasOwn(p,'firstQuoteAt')&&!known(p.firstQuoteAt,p.firstDiscoveredAt??observed))return false;
 // A projected confirmation cannot override the source evidence still in the same receipt.
 const rules=row?.publicStrategyReview?.rules;
 if(!ruleReceiptKnown(p,observed))return false;
 if(!Object.hasOwn(p,'strategyEvidence')||!Array.isArray(rules))return true;
 if(!Array.isArray(p.strategyEvidence)||p.strategyEvidence.length>24||rules.length>24)return false;
 return rules.every(x=>{
  if(x?.state!=='current-source-time-aligned')return true;
  const hits=p.strategyEvidence.filter(h=>h?.id===x.id);
  if(!hits.length||p.strategyVersion!==x.version||Object.hasOwn(p,'kind')&&p.kind!=='observed')return false;
  // Merged headers can belong to a private watch. Compare public hits only
  // with the public projection, never an unrelated private confirmation.
  if(single&&(Object.hasOwn(row,'currentValid')&&row.currentValid!==true||
     Object.hasOwn(row,'strategyVersion')&&row.strategyVersion!==x.version||
     Object.hasOwn(row,'currentPrice')&&x.price!=null&&row.currentPrice!==x.price||
     Object.hasOwn(row,'currentQuoteAt')&&row.currentQuoteAt!==x.quoteAt||
     Object.hasOwn(row,'currentQuoteSource')&&row.currentQuoteSource!==x.source))return false;
  return hits.every(h=>ruleReceiptKnown(h,observed)&&h.version===x.version&&h.source===x.source&&h.quoteAt===x.quoteAt&&
   known(h.quoteAt,observed)&&known(h.firstSeenAt,observed)&&
   (x.price==null||x.price===h.price)&&['code','symbol'].every(k=>!Object.hasOwn(h,k)||h[k]===row.code));
 });
}
export function strategyReadout(row,d,now){
 if(!Array.isArray(row?.sourceConclusions)||!row.sourceConclusions.some(x=>x?.scope==='public'))return [];
 const r=row.publicStrategyReview,unknown=['公开策略证据待核验'];
 if(!publicRevisionKnown(row,d,now)||r?.schemaVersion!==1||r.scope!=='original-public-journal-strategy-review'||r.day!==d||!day(d)||r.available!==true||r.canTrade!==false||r.rankingModified!==false||r.independentEvidenceCount!==null||r.combinedScore!==null||r.probability!==null||!Object.hasOwn(grades,r.priority)||!['archivedRuleCount','currentAlignedRuleCount','archivedOnlyRuleCount','missingEvidenceCount'].every(k=>count(r[k]))||!Array.isArray(r.rules)||r.rules.length!==r.archivedRuleCount||r.rules.length>24||!Array.isArray(r.conflicts))return unknown;
 const keys=new Set(),aligned=[];
 for(const x of r.rules){
  if(!text(x?.id)||!text(x.version)||!['current-source-time-aligned','archive-only','conflict'].includes(x.state))return unknown;
  const key=JSON.stringify([x.id,x.version]);if(keys.has(key))return unknown;keys.add(key);
  if(x.state==='current-source-time-aligned'){if(!time(x.quoteAt)||chinaDay(x.quoteAt)!==d||!text(x.source))return unknown;aligned.push(x);}
 }
 if(aligned.length!==r.currentAlignedRuleCount||r.rules.filter(x=>x.state==='archive-only').length!==r.archivedOnlyRuleCount)return unknown;
 const current=x=>chinaDay(now)===d&&recent(x.quoteAt,now),n=aligned.filter(current).length;
 const grade=r.priority==='confirmed-observation'&&!n?'archive-review':r.priority;
 const c=r.confluence;let confluence='同股同价共振：原价格证据尚未提供';
 if(c!==undefined&&c!==null){
  const priced=aligned.filter(x=>positive(x.price)),missing=aligned.filter(x=>x.price===null).length;
  if(!aligned.every(x=>x.price===null||positive(x.price))||c.scope!=='original-public-same-quote-price-v1'||
   c.independentEvidenceCount!==null||c.canTrade!==false||!count(c.ruleCount)||!count(c.missingPriceCount)||
   c.ruleCount!==priced.length||c.missingPriceCount!==missing||
   priced.some(x=>x.price!==c.price||x.source!==c.source||x.quoteAt!==c.quoteAt)||
   (!priced.length&&(c.price!==null||c.source!==null||c.quoteAt!==null)))return unknown;
  const blocked=r.priority==='risk-review'||r.conflicts.length>0||r.missingEvidenceCount>0;
  const expected=blocked?'blocked':priced.length>=2?'multiple-same-quote':missing?'price-evidence-incomplete':priced.length===1?'single-rule':'no-current-confirmation';
  if(c.status!==expected)return unknown;
  confluence=blocked?'同股同价共振：证据冲突或缺失，暂停确认':
   !n?'同股同价共振：无时效内原确认':
   c.status==='multiple-same-quote'?'同股同价共振：'+priced.length+' 条原规则 · '+format(c.price)+' 元 · '+c.source+' · '+dateTime(c.quoteAt):
   c.status==='price-evidence-incomplete'?'同股同价共振：原价格证据不完整':
   '同股同价共振：'+priced.length+' 条已核对规则，不构成多策略共振';
  if(c.missingPriceCount)confluence+=' · 缺原价 '+c.missingPriceCount+' 条';
 }
 const f=r.familyReview;
 const lines=[];
 if(Object.hasOwn(r,'versionState')){
  const source=row.sourceConclusions.find(x=>x.scope==='public');
  const full=v=>typeof v==='string'&&/^live-signal-v3:complete:[a-f0-9]{64}$/.test(v);
  const original=source?.strategyVersion,loaded=r.activeVersion;
  const same=full(original)&&full(loaded)?(original===loaded?'same':'different'):'unknown';
  if(r.versionState!==same||same!=='same'&&aligned.length)return unknown;
  const tag=v=>full(v)?v.slice(-64,-52):'待核验';
  lines.push('留档策略 '+tag(original)+' · 运行策略 '+tag(loaded)+' · '+
    (same==='same'?'版本一致':same==='different'?'版本不同，仅查原档':'版本待核验'));
 }
 if(f!=null){
  const first=r.rules[0];
  const families=new Set(r.rules.map(x=>publicFamily(x.id)));
  if(families.has(null)||families.size!==f.distinctFamilies)return unknown;
  if(f.rankingModified!==false||f.ruleCount!==r.rules.length||f.ruleCount<2||!count(f.distinctFamilies)||
     f.distinctFamilies<1||f.distinctFamilies>f.ruleCount||r.conflicts.length||r.missingEvidenceCount||
     !['current-source-time-aligned','archive-only'].includes(f.scope)||
     r.rules.some(x=>x.state!==f.scope||!positive(x.price)||x.price!==first.price||!text(x.source)||
       x.source!==first.source||!time(x.quoteAt)||chinaDay(x.quoteAt)!==d||x.quoteAt>now||
       x.quoteAt!==first.quoteAt||x.version!==first.version))return unknown;
  const scope=n===f.ruleCount?'本次确认':'历史归档';
  lines.push(scope+' · 同版同报价 '+f.ruleCount+' 条规则 · '+f.distinctFamilies+' 类策略 · 同类不重复计票');
  if(f.distinctFamilies===1)confluence='同一类策略，不构成多策略共振';
 }else if(c?.status==='multiple-same-quote'&&n){
  confluence+=' · 策略分类或同版证据不足，不计多策略共振';
 }
 return ['公开证据审查等级：'+grades[grade]+'（非收益评级）','原归档规则 '+r.archivedRuleCount+' · 时效内原确认对齐 '+n+' · 缺证据 '+r.missingEvidenceCount,
  ...lines,confluence,'同报价不构成独立验证；不输出上涨概率。',...(r.conflicts.length?['原证据冲突 '+r.conflicts.length+' 类']:[]),
  ...r.rules.map(x=>(names[x.id]||x.id)+' · '+x.version+' · '+(x.state==='conflict'?'证据冲突':x.state==='current-source-time-aligned'&&current(x)?'原确认时点对齐':'归档观察'))];
}
export function publicReadoutClocks(radar,now){
 const p=radar?.scanProgress,out=[];
 if(p?.scope==='original-public-radar-readout'&&p.day===radar.day&&p.currentDay===true&&recent(p.work?.reportedAt,now))out.push(p.work.reportedAt);
 if(p?.scope==='original-public-radar-readout'&&p.day===radar.day&&p.currentDay===true&&p.publicationCoverage&&recent(p.publicationCoverage.receivedAt,now)&&publicationCoverageLines(p.publicationCoverage,radar.day,radar.asOf,now).length>1)out.push(p.publicationCoverage.receivedAt);
 for(const row of Array.isArray(radar?.items)?radar.items:[]){const r=row?.publicStrategyReview;if(chinaDay(now)===radar.day&&publicRevisionKnown(row,radar.day,Math.min(now,radar.asOf))&&r?.scope==='original-public-journal-strategy-review'&&r.day===radar.day&&r.available===true&&Array.isArray(r.rules)&&r.rules.length<=24)for(const x of r.rules)if(x?.state==='current-source-time-aligned'&&recent(x.quoteAt,now))out.push(x.quoteAt);}
 return out;
}

export function radarSourceRules(source,selectedDay,asOf){
 if(!day(selectedDay)||!time(asOf)||!Array.isArray(source?.strategyEvidence))return [];
 // First seen belongs to the rule version. A later revision may carry a later quote.
 const observed=source.observedAt;
 if(observed!=null&&(!time(observed)||observed>asOf||chinaDay(observed)!==selectedDay))return [];
 if(!ruleReceiptKnown(source,observed??asOf))return [];
 const rules=new Map();
 for(const hit of source.strategyEvidence){
  if(!ruleReceiptKnown(hit,observed??asOf)||!text(hit?.id)||!text(hit.version)||!text(hit.source)||!time(hit.firstSeenAt)||!time(hit.quoteAt)||
     hit.quoteAt>(observed??hit.firstSeenAt)||hit.firstSeenAt>(observed??asOf)||chinaDay(hit.quoteAt)!==selectedDay||
     chinaDay(hit.firstSeenAt)!==selectedDay)continue;
  const key=JSON.stringify([hit.id,hit.version]),old=rules.get(key);
  if(!old||hit.firstSeenAt<old.firstSeenAt)rules.set(key,hit);
 }
 return [...rules.values()];
}
const statuses={'pending-close':'下一交易日待收盘','calendar-unknown':'交易日历未知','archive-incomplete':'原档案不完整','original-anchor-unknown':'首次原价口径待核验','awaiting-root-bound-outcome':'待原根绑定回执','outcome-archive-unavailable':'结果档案不可用','missing-bar':'原日线缺失','awaiting-review':'待复盘','invalid-bar':'原日线异常','conflict':'日线来源冲突','suspended-or-no-volume':'停牌或无成交量','basis-unknown':'复权口径未知','volume-unknown':'成交量未知','corporate-action-present':'原档声明发生公司行为，未计入表现','corporate-action-unknown':'公司行为证据未知','invalid-return':'价格变化不可计算','invalid-outcome':'结果身份待核验','observed-price-change':'已取得原价格变化'};
function sessionRangeLine(x,a){
 // A pre-upgrade server can provide a valid close but no OHLC evidence.
 if(x.ohlc===undefined&&x.sessionRange===undefined)return ' · 开高低及次日区间波动未提供';
 const b=x.ohlc,m=x.sessionRange;
 if(!['open','high','low','close'].every(k=>positive(b?.[k]))||b.close!==x.close||
  b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)||!m)return null;
 const o=(b.open/a.price-1)*100,h=(b.high/a.price-1)*100,l=(b.low/a.price-1)*100;
 const pairs={openChangePct:o,highChangePct:h,lowChangePct:l,favorableExcursionPct:Math.max(0,h),adverseExcursionPct:Math.max(0,-l)};
 if(!Object.entries(pairs).every(([k,v])=>finite(v)&&finite(m[k])&&Math.abs(v-m[k])<=1e-8))return null;
 return ' · 原开/高/低/收 '+[b.open,b.high,b.low,b.close].map(v=>format(v)).join('/')+' 元'+
  ' · 开盘/最高/最低相对首次价 '+[o,h,l].map(v=>percent(v)).join('/')+
  ' · 次日最大有利/不利幅度 '+format(pairs.favorableExcursionPct,2)+'%/'+format(pairs.adverseExcursionPct,2)+'%（不利为正幅度）';
}
function priceObservationLine(x,r,code,d){
 const p=x.priceObservation;if(p==null)return '';
 const a=x.anchor,b=p.binding,ohlc=p.ohlc;
 if(r.status!=='available'||!['volume-unknown','corporate-action-present','corporate-action-unknown'].includes(x.status)||
  a?.rootSignalId!==x.rootSignalId||a.code!==code||a.day!==d||a.priceBasis!=='unadjusted'||!positive(a.price)||
  p.scope!=='original-target-session-ohlc'||p.code!==code||p.targetDay!==x.targetDay||!day(p.targetDay)||
  !text(p.source)||p.source!==a.source||p.priceBasis!=='unadjusted'||!time(p.receivedAt)||
  p.receivedAt<Date.parse(p.targetDay+'T15:10:00+08:00')||p.receivedAt>r.asOf||
  b?.rootSignalId!==x.rootSignalId||!['anchorArchiveId','targetBarArchiveHash','observationHash','calendarHash'].every(k=>hash(b[k]))||
  b.calendarHash!==x.calendarHash||!['open','high','low','close'].every(k=>positive(ohlc?.[k]))||
  ohlc.high<Math.max(ohlc.open,ohlc.close,ohlc.low)||ohlc.low>Math.min(ohlc.open,ohlc.close))return null;
 return ' · 原开/高/低/收 '+[ohlc.open,ohlc.high,ohlc.low,ohlc.close].map(v=>format(v)).join('/')+' 元'+
  ' · 原供应商 '+p.source+' · '+dateTime(p.receivedAt)+' · 仅展示原日线，不计入价格变化战绩';
}
function knownOriginalAnchor(x,r,code,d){
 const a=x.anchor;
 // Legacy close-only observations lack these clocks. A declared anchor must
 // keep the original confirmation order even when attribution is unavailable.
 if(x.status!=='pending-close'&&!['schemaVersion','scope','receivedAt','discoveredAt','quoteAt'].some(k=>a&&Object.hasOwn(a,k)))return true;
 return a?.scope==='public-first-confirmed-discovery'&&a.schemaVersion===1&&a.code===code&&a.day===d&&
  a.rootSignalId===x.rootSignalId&&positive(a.price)&&a.priceBasis==='unadjusted'&&text(a.source)&&
  time(a.receivedAt)&&recent(a.quoteAt,a.discoveredAt)&&a.quoteAt<=a.receivedAt&&a.receivedAt<=a.discoveredAt&&
  chinaDay(a.quoteAt)===d&&chinaDay(a.discoveredAt)===d&&a.discoveredAt<=r.asOf;
}
function attributionMatchesRoots(r){
 // Earlier receipts omitted the per-root rules. Preserve their original
 // count checks, but never join an explicit new breakdown to a legacy row.
 if(!r.rows.some(x=>Object.hasOwn(x,'rules')))return true;
 const groups=new Map();
 let unattributed=0;
 for(const row of r.rows){
  if(row.rules===null){unattributed++;continue;}
  if(!Array.isArray(row.rules)||row.rules.length>24)return false;
  if(!row.rules.length)unattributed++;
  if(row.rules.length&&!row.anchor)return false;
  const seen=new Set();
  for(const rule of row.rules){
   if(!text(rule?.id)||!text(rule.version)||rule.version!==row.rules[0].version||seen.has(rule.id))return false;
   seen.add(rule.id);
   const key=JSON.stringify([rule.id,rule.version]),g=groups.get(key)||{samples:0,observed:0,pending:0,positive:0,negative:0,sum:0};
   g.samples++;
   if(row.status==='observed-price-change'){
    g.observed++;g.sum+=row.changePct;
    if(row.changePct>0)g.positive++;else if(row.changePct<0)g.negative++;
   }else if(row.status==='pending-close')g.pending++;
   groups.set(key,g);
  }
 }
 const a=r.attribution;
 return unattributed===a.unattributedRoots&&groups.size===a.strategies.length&&a.strategies.every(s=>{
  const g=groups.get(JSON.stringify([s?.id,s?.version]));
  return g&&['samples','observed','pending','positive','negative'].every(k=>s[k]===g[k])&&
   (!g.observed||finite(s.averagePriceChangePct)&&Math.abs(g.sum/g.observed-s.averagePriceChangePct)<=1e-8);
 });
}
export function nextSessionReadout(r,{day:d,code,origin}={}){
 const unknown=['次日复盘结果待核验'];
 if(r?.schemaVersion!==1||r.scope!=='editor-original-radar-next-session'||r.day!==d||r.code!==code||!day(d)||!codeOk(code)||!time(r.asOf)||r.asOf>Date.now()||chinaDay(r.asOf)<d||r.basis!=='first-discovery-to-next-session-close-gross-price-change'||r.canTrade!==false||r.rankingModified!==false||r.returnPct!==null||r.netReturn!==null||r.realizedProfit!==null||!['available','partial','no-public-records'].includes(r.status)||!count(r.rootCount)||!Array.isArray(r.rows)||r.rows.length!==r.rootCount||r.rows.length>2000||!count(r.observedCount))return unknown;
 const ids=new Set(),rows=[];
 for(const x of r.rows){
  if(!hash(x?.rootSignalId)||ids.has(x.rootSignalId)||!knownOriginalAnchor(x,r,code,d)||!Object.hasOwn(statuses,x.status)||x.targetDay!==null&&(!day(x.targetDay)||x.targetDay<=d||radarWeekend(x.targetDay)))return unknown;
  // Match only the selected public root. Other retained roots for this
  // security can legitimately have different original providers.
  if(x.anchor&&origin?.rootSignalId===x.rootSignalId&&
     (origin.firstSource!==x.anchor.source||origin.firstQuoteAt!==x.anchor.quoteAt||
      origin.firstDiscoveredAt!==x.anchor.discoveredAt))return unknown;
  ids.add(x.rootSignalId);let line='原根 '+x.rootSignalId.slice(0,12)+' · '+(x.targetDay||'目标日未知')+' · ';
  if(x.status==='observed-price-change'){
   if(x.priceObservation!=null)return unknown;
   const a=x.anchor,b=x.binding;
   if(b&&(Object.hasOwn(b,'targetDay')&&b.targetDay!==x.targetDay||
      Object.hasOwn(b,'source')&&b.source!==a?.source))return unknown;
   if(r.status!=='available'||a?.rootSignalId!==x.rootSignalId||a.code!==code||a.day!==d||a.priceBasis!=='unadjusted'||!positive(a.price)||!positive(x.close)||!finite(x.changePct)||Math.abs((x.close/a.price-1)*100-x.changePct)>1e-8||!day(x.targetDay)||!time(x.receivedAt)||x.receivedAt<Date.parse(x.targetDay+'T15:10:00+08:00')||x.receivedAt>r.asOf||b?.rootSignalId!==x.rootSignalId||!['anchorArchiveId','targetBarArchiveHash','observationHash','calendarHash'].every(k=>hash(b[k]))||b.calendarHash!==x.calendarHash)return unknown;
   const range=sessionRangeLine(x,a);if(range===null)return unknown;
   line+='首次 '+format(a.price)+' 元 → 收盘 '+format(x.close)+' 元 · '+percent(x.changePct)+' · '+dateTime(x.receivedAt)+range;
  }else{if(x.changePct!==null||x.close!==null||x.binding!==null||x.ohlc!=null||x.sessionRange!=null)return unknown;
   if(x.status==='pending-close'){
    const a=x.anchor;
    if(!day(x.targetDay)||
       r.asOf>=Date.parse(x.targetDay+'T15:10:00+08:00')||!hash(x.calendarHash)||x.priceObservation!=null)return unknown;
    line+='首次确认 '+dateTime(a.discoveredAt)+' · 未复权原价 '+a.price+' 元 · '+a.source+
     ' 报价 '+dateTime(a.quoteAt)+' · 接收 '+dateTime(a.receivedAt)+' · 非成交或送达凭据 · ';
   }
   const prices=priceObservationLine(x,r,code,d);if(prices===null)return unknown;line+=statuses[x.status]+prices;}
  rows.push(line);
 }
 if((r.status==='no-public-records')!==(r.rootCount===0)&&r.status!=='partial'||
    r.rows.filter(x=>x.status==='observed-price-change').length!==r.observedCount)return unknown;
 const lines=[code+' · '+d+' · 原公开根 '+r.rootCount+'，已取得价格变化 '+r.observedCount+(r.status==='partial'?' · 档案部分可用':''),...rows.slice(0,24)];
 if(rows.length>24)lines.push('仅展示前24个原根');
 const a=r.attribution,keys=new Set(),stats=[];
 if(a?.scope==='requested-code-day-original-first-discovery-rules'&&a.performanceCertified===false&&a.independentEvidenceCount===null&&a.realizedProfit===null&&a.winRate===null&&Array.isArray(a.strategies)){
  let valid=attributionMatchesRoots(r);for(const x of a.strategies){const k=JSON.stringify([x?.id,x?.version]);
   if(keys.has(k)||!text(x?.id)||!text(x.version)||!['samples','observed','pending','unknown','positive','negative','flat'].every(k=>count(x[k]))||x.samples>r.rootCount||x.observed>r.observedCount||x.observed+x.pending+x.unknown!==x.samples||x.positive+x.negative+x.flat!==x.observed||(x.observed?!finite(x.averagePriceChangePct)||!finite(x.positiveRatePct)||Math.abs(100*x.positive/x.observed-x.positiveRatePct)>1e-8:x.averagePriceChangePct!==null||x.positiveRatePct!==null)){valid=false;break;}
   keys.add(k);stats.push((names[x.id]||x.id)+' · '+x.version+'：已观察 '+x.observed+'/'+x.samples+' · 待收盘 '+x.pending+' · 未知 '+x.unknown+' · 平均价格变化 '+percent(x.averagePriceChangePct)+' · 正向比例 '+percent(x.positiveRatePct));
  }
  if(valid)lines.push('本股本日规则版本描述统计（样本可重叠）',...stats.slice(0,24),...(stats.length>24?['仅展示前24个规则版本']:[]));else lines.push('策略统计回执异常，暂不展示');
 }
 return [...lines,'首次发现价至下一交易日收盘的毛价格变化，不是成交、实际盈亏或策略胜率。次日最高/最低相对首次价仅为原日线区间观察，不代表日内先后、实际可成交价格或最大回撤。'];
}
export function createNextSessionReader(ctx,emit){
 let scope=null,ticket=0,stopped=false;
 const allowed=()=>!stopped&&!ctx.signal?.aborted&&ctx.role==='edit';
 function sync(d,loading=false){const next=allowed()&&!loading&&day(d)?d:null;if(next===scope)return;scope=next;ticket++;emit({status:'idle',lines:['选择原公开机会读取次日复盘；未发起请求。']});}
 function stop(){if(stopped)return;stopped=true;scope=null;ticket++;emit({status:'idle',lines:[]});}
 ctx.signal?.addEventListener?.('abort',stop,{once:true});
 async function load(code,d,origin){
  if(!allowed()||!scope||scope!==d||!codeOk(code))return false;
  const mine=++ticket,active=()=>allowed()&&scope===d&&ticket===mine;
  emit({status:'loading',lines:[code+' · '+d+' · 正在读取原复盘']});
  try{const params=new URLSearchParams({view:'next-session-review',day:d,code});const reply=await ctx.api('/api/opportunity-radar?'+params,{method:'GET',signal:ctx.signal});
   if(!active())return false;if(reply?.ok!==true||reply.result?.day!==d||reply.result?.code!==code)throw Error('receipt');
   const lines=nextSessionReadout(reply.result,{day:d,code,origin});
   if(lines[0]==='次日复盘结果待核验'){emit({status:'unavailable',lines});return false;}
   emit({status:'received',lines});return true;
  }catch{if(active())emit({status:'unavailable',lines:[code+' · '+d+' · 原复盘暂不可用；不保留上次结果。']});return false;}
 }
 return {sync,load,stop};
}
export function createRadarReceiptPanel(ctx,{preview=false}={}){
 const title=h('summary',{},'公开扫描回执'),body=h('div',{class:'fy-stack'}),scan=h('details',{class:'fy-details'},title,body);
 const output=h('div',{class:'fy-stack','aria-live':'polite'},h('p',{class:'fy-muted'},'选择原公开机会读取次日复盘；未发起请求。'));
 const review=!preview?h('details',{class:'fy-details',hidden:ctx.role!=='edit'},h('summary',{},'雷达次日复盘 · 原始价格与策略版本'),output):null;
 const cohort=!preview?createRadarCohortPanel(ctx):null;
 const logBody=h('div',{class:'fy-stack'}),logPanel=h('details',{class:'fy-details','data-radar-runtime-log':true},h('summary',{},'公开运行日志 · 原始事件'),logBody);
 const progressRows=h('div',{class:'fy-stack'});
 const progressBody=h('section',{class:'fy-stack','aria-label':'策略扫描进度','data-radar-publication-progress':true},
   h('h3',{},'策略扫描进度'),progressRows);
 const host=h('div',{class:'fy-stack','data-radar-receipt-panel':true},scan,progressBody,logPanel,review,cohort?.host),paint=(node,lines)=>node.replaceChildren(...lines.map(x=>h('p',{class:'fy-muted'},x)));
 let frame=null,previous=null,previousLog=null,previousProgress=null;const reader=review?createNextSessionReader(ctx,({lines})=>paint(output,lines)):null;
 function sync(radar,now,loading){const lines=loading?['正在切换归档日期，原公开回执暂不显示']:scanReadout(radar,now),key=JSON.stringify(lines);
  if(previous!==key){previous=key;title.textContent='公开扫描 · '+lines[0];paint(body,lines.slice(1));}
  const events=loading?['正在切换日期，原运行日志暂不显示']:runtimeLogReadout(radar,now),logKey=JSON.stringify(events);
  if(previousLog!==logKey){previousLog=logKey;paint(logBody,events);}
  const progress=loading?null:publicationProgress(radar,now);
  const unknown=loading?'正在核对目标日期的扫描回执':radar?.scanProgress?.currentDay===false?
   '该归档日期未保留扫描进度回执。':'挂牌名册批次进度未知，待原回执。';
  const batch=progress&&radar.scanProgress.publicationCoverage;
  const queue=batch?.counts;
  const progressKey=JSON.stringify([progress,unknown,batch?.snapshotVersion,queue]);
  if(previousProgress!==progressKey){previousProgress=progressKey;
   progressRows.replaceChildren(...(progress?[h('p',{class:'fy-muted'},(progress.historical?'历史批次':'原发布批次')+' · 挂牌名册范围，非全市场策略认证'),
    h('p',{'data-radar-queue':batch.snapshotVersion,role:'status'},
     '批次 '+batch.snapshotVersion.slice(0,12)+' · '+(queue.pending?'处理中':'本批待处理已清空')+
     ' · 待处理 '+queue.pending+' 只 · 替换 '+queue.superseded+' 只 · 中止 '+queue.abandoned+' 只'),
    h('p',{class:'fy-muted'},(count(progress.checked)?'入口筛选实算 ':'实算 ')+progress.evaluated+'/'+progress.listed),
    ...(count(progress.checked)?[h('p',{class:'fy-muted'},'至少核对一条公开规则（含缓存） '+progress.checked+'/'+progress.listed)]:[]),
    h('progress',{max:progress.listed,value:progress.evaluated,'aria-label':'名册实算覆盖'}),
    h('p',{class:'fy-muted'},'已处理 '+progress.processed+'/'+progress.listed),
    h('progress',{max:progress.listed,value:progress.processed,'aria-label':'名册原队列处理覆盖'})]:
    [h('p',{class:'fy-muted'},unknown)]));}
  if(review){
   review.hidden=ctx.role!=='edit'||ctx.signal?.aborted===true;
   frame=review.hidden||loading?null:radar;
   reader.sync(radar?.day,loading);
  }
  cohort?.sync(radar?.day,loading);}
 function load(code,d){
  if(!review||ctx.role!=='edit'||ctx.signal?.aborted)return;
  const row=frame?.day===d&&Array.isArray(frame.items)?frame.items.find(x=>x?.code===code):null;
  const origin=Array.isArray(row?.sourceConclusions)?row.sourceConclusions.find(x=>x?.scope==='public'):null;
  review.open=true;
  return reader.load(code,d,origin);
 }
 ctx.signal?.addEventListener?.('abort',()=>{frame=null;host.hidden=true;body.replaceChildren();logBody.replaceChildren();progressRows.replaceChildren();title.textContent='公开扫描回执待核验';},{once:true});
 return {host,sync,load};
}

// Merging public and private observations preserves the earliest price, but
// the row-level rule and root can belong to a different observation.
export function firstRadarOrigin(row,d,now){
 if(!day(d)||!time(now)||!codeOk(row?.code)||chinaDay(row.firstQuoteAt)!==d||
    chinaDay(row.firstDiscoveredAt)!==d||row.firstQuoteAt>row.firstDiscoveredAt||
    row.firstDiscoveredAt>now||!text(row.firstSource)||!Array.isArray(row.sourceConclusions))return null;
 const matches=row.sourceConclusions.filter(s=>s?.firstSource===row.firstSource&&
  s.firstQuoteAt===row.firstQuoteAt&&s.firstDiscoveredAt===row.firstDiscoveredAt);
 if(matches.length!==1||!hash(matches[0].rootSignalId))return null;
 const source=matches[0];
 return {radar:true,code:row.code,poolDay:d,poolSource:source.firstSource,fromPool:'机会雷达',
  price:positive(row.firstPrice)?row.firstPrice:null,sector:row.sector,quoteAt:source.firstQuoteAt,
  signalId:source.rootSignalId,strategyVersion:source.strategyVersion,
  stage:row.rootSignalId===source.rootSignalId?row.stage:null,firstDiscoveredAt:source.firstDiscoveredAt};
}
