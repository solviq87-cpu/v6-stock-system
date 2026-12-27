// P1-B handler169 新方式：简单56条补齐至代码完整（离线纯判定/复算/状态机）。
// 独占文件：不改共享派发/正式入口；中等63/复杂50不在本文件冒充完成，
// 清单见 docs/validation/fayo-p1b-handler169-20261219.md。
// codeComplete=true 只表示给定结构化输入时标题语义可由本代码完全判定；
// acceptance 恒 not-formally-accepted，真实回包/后端执行/真机/签收归外部。
import {payloadRejection} from './muse-wiring-state.mjs';
import {MOD060302_SPECS} from './muse-semantics-mod060302.mjs';
import {quotaGate} from './takeover-01.mjs';
import {validateBars,receiptTransition} from './takeover-02.mjs';
import {screenSources,cacheGet,sectorMove,scheduleDue} from './takeover-03.mjs';
import {concentration,sellableQty,tradeCost,regressionVerdict} from './takeover-04.mjs';
import {noLookahead} from './takeover-05.mjs';
import {maskSensitive,auditRecord,backupManifest,configConflict,idempotency} from './takeover-06.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const str=v=>typeof v==='string'&&v.trim()!=='';
const code6=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const arr=v=>Array.isArray(v)?v:null;
const ts=v=>fin(v)?v:(typeof v==='string'?Date.parse(v):NaN);
const eq=(a,b,tol=0.01)=>fin(a)&&fin(b)&&Math.abs(a-b)<=tol;
function out(id,state,evidence={},missing=[]){
  return {id,state,codeComplete:true,acceptance:'not-formally-accepted',
    evidence,missing,externalRemainder:'真实回包/正式入口集成/签收'};
}
const ok=(id,ev)=>out(id,'code-complete',ev);
const bad=(id,ev,missing)=>out(id,'rejected',ev,missing);
const unk=(id,missing,ev={})=>out(id,'unknown',ev,missing);

// Both the candidate hub and the research review must use the same
// time-ordered evidence. Offline review cannot certify a trading signal.
function intradayReview(id,p){
  const check=MOD060302_SPECS[id].check({id},p);
  if(check.state==='missing'){
    if(id==='15.a'&&!Object.keys(p).length)return bad(id,{},['index','sector','stock']);
    return unk(id,check.computed?.missingFields??[check.reason]);
  }
  if(check.state!=='partial')return bad(id,{},[check.reason]);
  return {...out(id,'partial',check.computed),codeComplete:false,level:'partial',canTrade:false,canNotify:false};
}

// FLOW 全链标识：逐编号阶段对写死，样本/代码/冻结哈希三键同源、时序不倒退
const FLOW_STAGES={
  FLOW01:['market-analysis','full-scan'],FLOW02:['scan','strategy-judgement'],
  FLOW03:['judgement','pool-entry'],FLOW04:['pool-entry','detail'],
  FLOW05:['detail','evidence'],FLOW06:['evidence','risk'],
  FLOW07:['risk','notify'],FLOW08:['notify','tracking'],
  FLOW09:['tracking','auto-review'],FLOW10:['review','effect-eval']};
function flowChain(id,p){
  const [from,to]=FLOW_STAGES[id];const a=p?.from,b=p?.to;
  if(!a||!b)return unk(id,['from','to']);
  const miss=[];
  if(a.stage!==from||b.stage!==to)miss.push('stage-pair');
  for(const k of ['sampleId','code','freezeHash'])
    if(!str(a[k])||a[k]!==b[k])miss.push(k);
  if(!code6(a.code))miss.push('code6');
  if(!fin(ts(a.at))||!fin(ts(b.at))||ts(b.at)<ts(a.at))miss.push('time-order');
  return miss.length?bad(id,{from,to},miss)
    :ok(id,{from,to,sampleId:a.sampleId,code:a.code,freezeHash:a.freezeHash});
}

const HANDLERS={
  ...Object.fromEntries(Object.keys(FLOW_STAGES).map(id=>[id,p=>flowChain(id,p)])),
  SYS39(p){ // 影子因子不得自动改策略
    if(!p||typeof p!=='object')return unk('SYS39',['proposal']);
    const miss=[];
    if(!Object.is(p.autoApply, false))miss.push('autoApply-must-false');
    if(p.approved!==true&&p.strategyVersionAfter!==p.strategyVersionBefore)
      miss.push('unapproved-version-change');
    if(!str(p.strategyVersionBefore))miss.push('strategyVersionBefore');
    return miss.length?bad('SYS39',{},miss):ok('SYS39',{applied:p.approved===true});
  },
  STR08(p){ const r=noLookahead(p?.features,p?.decisionTime);
    return r.ok?ok('STR08',{features:p.features.length})
      :bad('STR08',r,['future-or-untimed-feature']); },
  STR10(p){ // 冻结参数+试验记录，见结果改阈值拒绝
    const miss=[];
    if(!str(p?.paramVersion)||!str(p?.paramHash))miss.push('frozen-params');
    if(!arr(p?.trials)||!p.trials.length)miss.push('trials');
    if(p?.thresholdChangedAfterResults===true)miss.push('threshold-after-results');
    if(arr(p?.trials)&&p.trials.some(t=>!str(t?.paramHash)||!fin(ts(t?.at))))
      miss.push('trial-record');
    return miss.length?bad('STR10',{},miss)
      :ok('STR10',{paramVersion:p.paramVersion,trials:p.trials.length});
  },
  SYS05(p){ // 同输入+参数版+代码版复现同输出
    const miss=[];
    for(const k of ['inputHash','paramVersion','codeVersion','outputHash','replayOutputHash'])
      if(!str(p?.[k]))miss.push(k);
    if(!miss.length&&p.outputHash!==p.replayOutputHash)miss.push('replay-mismatch');
    return miss.length?bad('SYS05',{},miss):ok('SYS05',{outputHash:p.outputHash});
  },
  SYS06(p){ const miss=[];
    for(const k of ['hitCriteria','excludeCriteria','riskCriteria','notifyCriteria','freezeHash'])
      if(!str(p?.[k]))miss.push(k);
    if(!fin(ts(p?.frozenAt))||(p?.notifiedAt!=null&&ts(p.notifiedAt)<ts(p.frozenAt)))
      miss.push('freeze-before-notify');
    return miss.length?bad('SYS06',{},miss):ok('SYS06',{freezeHash:p.freezeHash});
  },
  EV01(p){ // 六形态与量化六条件分开核验，不许合并分替代
    const miss=[];
    if(!arr(p?.patterns)||p.patterns.length!==6)miss.push('patterns6');
    if(!arr(p?.conditions)||p.conditions.length!==6)miss.push('conditions6');
    const verdicts=v=>arr(v)&&v.every(x=>['hit','miss','unknown'].includes(x?.verdict));
    if(!verdicts(p?.patterns)||!verdicts(p?.conditions))miss.push('verdict-domain');
    if(p?.mergedScoreOnly===true)miss.push('merged-score-only');
    return miss.length?bad('EV01',{},miss):ok('EV01',{
      patternHits:p.patterns.filter(x=>x.verdict==='hit').length,
      conditionHits:p.conditions.filter(x=>x.verdict==='hit').length});
  },
  EV05(p){ const items=arr(p?.items);if(!items?.length)return unk('EV05',['items']);
    const miss=[];
    for(const it of items){
      if(!code6(it?.code)||!str(it?.source)||!fin(ts(it?.quoteAt))||!fin(ts(it?.calcAt)))
        miss.push('binding');else if(ts(it.calcAt)<ts(it.quoteAt))miss.push('calc-before-quote');
      else if(fin(p.maxAgeMs)&&ts(it.calcAt)-ts(it.quoteAt)>p.maxAgeMs)miss.push('stale');
    }
    return miss.length?bad('EV05',{},[...new Set(miss)]):ok('EV05',{items:items.length});
  },
  EV15(p){ const items=arr(p?.items);if(!items?.length||!fin(ts(p?.decisionAt)))
      return unk('EV15',['items','decisionAt']);
    const miss=items.filter(it=>!str(it?.source)||!fin(ts(it?.firstKnownAt))
      ||ts(it.firstKnownAt)>ts(p.decisionAt));
    return miss.length?bad('EV15',{violations:miss.length},['first-known-after-decision'])
      :ok('EV15',{items:items.length});
  },
  C09(p){ const miss=[];
    if(typeof p?.mutedSet!=='boolean'||p.mutedReadback!==p.mutedSet)miss.push('muted-readback');
    if(p?.riskEvidencePresent!==true&&p?.reportedSafe===true)miss.push('safe-without-evidence');
    if(!str(p?.patrolState)||!str(p?.notifyState))miss.push('patrol-notify-separate');
    return miss.length?bad('C09',{},miss)
      :ok('C09',{muted:p.mutedSet,safe:p.riskEvidencePresent===true&&p.reportedSafe===true});
  },
  C27(p){ const ledgers=arr(p?.ledgers);if(!ledgers?.length)return unk('C27',['ledgers']);
    const miss=[];const kinds=new Set(),accounts=new Set();
    for(const l of ledgers){
      if(!['paper','declared','broker','research'].includes(l?.kind))miss.push('kind');
      if(kinds.has(l?.kind))miss.push('kind-duplicate');kinds.add(l?.kind);
      if(!str(l?.account)||accounts.has(l.account))miss.push('account-splice');
      accounts.add(l?.account);
      if(l?.crossWrite===true||l?.spliced===true)miss.push('cross-write');
    }
    return miss.length?bad('C27',{},[...new Set(miss)]):ok('C27',{kinds:[...kinds]});
  },
  SYS29(p){ const miss=[];
    if(!fin(p?.cash)||!fin(p?.marketValue)||!fin(p?.equity))miss.push('amounts');
    else if(!eq(p.cash+p.marketValue,p.equity,0.02))miss.push('conservation');
    if(fin(p?.positionPct)&&fin(p?.marketValue)&&fin(p?.equity)&&p.equity>0
      &&!eq(p.positionPct,p.marketValue/p.equity*100,0.1))miss.push('positionPct-recalc');
    for(const pos of arr(p?.positions)??[])
      if(fin(pos?.sellable)&&fin(pos?.qty)&&pos.sellable>pos.qty)miss.push('sellable-gt-qty');
    return miss.length?bad('SYS29',{},[...new Set(miss)])
      :ok('SYS29',{equity:p.equity,positionPct:p.equity>0?p.marketValue/p.equity*100:null});
  },
  MD11(p){ const snaps=arr(p?.snapshots);if(!snaps||snaps.length<2)return unk('MD11',['snapshots>=2']);
    const [a,...rest]=snaps;const miss=[];
    for(const s of rest)for(const k of ['code','asOf','caliber','snapshotHash'])
      if(s?.[k]!==a?.[k])miss.push(k);
    if(!code6(a?.code))miss.push('code6');
    return miss.length?bad('MD11',{},[...new Set(miss)])
      :ok('MD11',{devices:snaps.length,code:a.code,asOf:a.asOf});
  },
  MD27(p){ const nodes=arr(p?.indicators);if(!nodes?.length)return unk('MD27',['indicators']);
    const ids=new Set(nodes.map(n=>n?.id));const miss=[];
    for(const n of nodes){if(!str(n?.id))miss.push('id');
      for(const d of arr(n?.dependsOn)??[])if(!ids.has(d))miss.push('dep-missing:'+d);
      if(!str(n?.interface)||!str(n?.anomalyImpact))miss.push('interface-impact:'+n?.id);}
    // 环检测
    const graph=new Map(nodes.map(n=>[n.id,arr(n.dependsOn)??[]]));
    const visit=(id,stack)=>stack.includes(id)||(graph.get(id)??[]).some(d=>visit(d,[...stack,id]));
    if(nodes.some(n=>visit(n.id,[])))miss.push('cycle');
    const impact={};for(const n of nodes)for(const d of arr(n.dependsOn)??[])
      (impact[d]??=[]).push(n.id);
    return miss.length?bad('MD27',{},[...new Set(miss)]):ok('MD27',{indicators:nodes.length,impact});
  },
  SYS03(p){ const rows=arr(p?.securities);if(!rows?.length)return unk('SYS03',['securities']);
    const miss=[];const seen=new Set(),names=new Map();
    for(const r of rows){
      const key=r?.code+'|'+r?.exchange;
      if(!code6(r?.code)||!str(r?.exchange)||seen.has(key))miss.push('identity');
      seen.add(key);
      if(str(r?.name)){const prev=names.get(r.name);
        if(prev&&prev!==key&&r.disambiguated!==true)miss.push('name-collision');
        names.set(r.name,key);}
      const hist=arr(r?.sectorHistory)??[];
      for(let i=1;i<hist.length;i++)
        if(ts(hist[i]?.from)<ts(hist[i-1]?.to))miss.push('sector-overlap');
    }
    return miss.length?bad('SYS03',{},[...new Set(miss)]):ok('SYS03',{securities:rows.length});
  },
  SYS13(p){ const items=arr(p?.items);if(!items?.length||!fin(ts(p?.now)))
      return unk('SYS13',['items','now']);
    const classified=items.map(it=>{
      const kind=!fin(ts(it?.at))?'missing':ts(it.at)>ts(p.now)?'future'
        :fin(p.maxAgeMs)&&ts(p.now)-ts(it.at)>p.maxAgeMs?'stale'
        :it?.conflict===true?'conflict':'ok';
      return {id:it?.id??null,kind,isolated:kind!=='ok'&&it?.isolated===true};});
    const unisolated=classified.filter(c=>c.kind!=='ok'&&!c.isolated);
    return unisolated.length?bad('SYS13',{classified},['anomaly-not-isolated'])
      :ok('SYS13',{classified});
  },
  C25(p){ const miss=[];
    if(!str(p?.publicChannel)||!str(p?.privateChannel)||p.publicChannel===p.privateChannel)
      miss.push('channel-separation');
    if(p?.edit){if(!fin(p.edit.version)||p.edit.verified!==true)miss.push('edit-version-verify');}
    if(['failed','timeout'].includes(p?.lastResult)
      &&(p.autoResend===true||p.autoSwitchChannel===true))miss.push('auto-resend-or-switch');
    return miss.length?bad('C25',{},miss):ok('C25',{channels:2});
  },
  SYS14(p){ const miss=[];
    if(!fin(p?.failedCount)||!fin(p?.queueDepth))miss.push('counts');
    if(fin(p?.queueDepth)&&fin(p?.queueLimit)&&p.queueDepth>p.queueLimit&&p.alarm!==true)
      miss.push('queue-alarm');
    if(fin(p?.failedCount)&&p.failedCount>0&&!str(p?.selfHealRecord))miss.push('self-heal-record');
    if(p?.resourceAlarm===true&&!str(p?.alarmRecord))miss.push('resource-alarm-record');
    return miss.length?bad('SYS14',{},miss):ok('SYS14',{failed:p.failedCount,queue:p.queueDepth});
  },
  SYS23(p){ const rows=arr(p?.pending);if(!rows)return unk('SYS23',['pending']);
    const miss=[];const seen=new Set();
    for(const r of rows){
      if(!str(r?.idempotencyKey)||seen.has(r.idempotencyKey))miss.push('duplicate-after-restart');
      seen.add(r?.idempotencyKey);
      if(!str(r?.recipient)||r.recipient!==r?.intendedRecipient)miss.push('recipient');
      if(r?.compensate===true&&r?.sent===true)miss.push('compensate-sent');
    }
    return miss.length?bad('SYS23',{},[...new Set(miss)]):ok('SYS23',{pending:rows.length});
  },
  UI12(p){ const rows=arr(p?.receipts);if(!rows?.length)return unk('UI12',['receipts']);
    const need=['C07','C08','C09','C10','C11','C25','risk-patrol'];
    const have=new Set(rows.map(r=>r?.scope));const miss=need.filter(s=>!have.has(s));
    for(const r of rows)if(!['pending','sent','delivered','read','failed','expired','unknown']
      .includes(r?.state))miss.push('state:'+r?.scope);
    return miss.length?bad('UI12',{},miss):ok('UI12',{receipts:rows.length});
  },
  SYS37(p){ const miss=[];
    if(p?.mode!=='readonly')miss.push('mode');
    if(p?.triggeredScan===true||p?.triggeredNotify===true)miss.push('readonly-side-effect');
    return miss.length?bad('SYS37',{},miss):ok('SYS37',{sideEffects:0});
  },
  EV04(p){ const universe=arr(p?.universe),selected=arr(p?.selected),excluded=arr(p?.excluded);
    if(!universe||!selected||!excluded)return unk('EV04',['universe','selected','excluded']);
    const u=new Set(universe),s=new Set(selected),e=new Set(excluded);const miss=[];
    if(s.size!==selected.length||e.size!==excluded.length)miss.push('duplicate');
    if([...s].some(c=>e.has(c)))miss.push('overlap');
    if([...u].some(c=>!s.has(c)&&!e.has(c)))miss.push('omission');
    if([...s,...e].some(c=>!u.has(c)||!code6(c)))miss.push('outside-universe');
    return miss.length?bad('EV04',{universe:u.size,selected:s.size,excluded:e.size},miss)
      :ok('EV04',{universe:u.size,selected:s.size,excluded:e.size});
  },
  MD02(p){ const rows=arr(p?.sources);if(!rows?.length)return unk('MD02',['sources']);
    const miss=[];
    for(const s of rows)for(const k of ['id','market','instruments','fields','exchanges','coverage'])
      if(s?.[k]==null||(arr(s[k])&&!s[k].length))miss.push(k+':'+(s?.id??'?'));
    const screened=screenSources(rows);
    return miss.length?bad('MD02',{screened:screened.accepted.length},miss)
      :ok('MD02',{sources:rows.length});
  },
  MD03(p){ const rows=arr(p?.sources);if(!rows?.length)return unk('MD03',['sources']);
    const health=rows.map(s=>{
      const total=fin(s?.total)&&s.total>0?s.total:null;
      const successRate=total&&fin(s.success)?s.success/total:null;
      return {id:s?.id??null,freqMs:fin(s?.freqMs)&&s.freqMs>0?s.freqMs:null,
        successRate,consecutiveFailures:fin(s?.consecutiveFailures)?s.consecutiveFailures:null,
        healthy:successRate!=null&&successRate>=0.9&&(s.consecutiveFailures??99)<3};});
    const miss=health.filter(h=>h.freqMs==null||h.successRate==null
      ||h.consecutiveFailures==null).map(h=>'incomplete:'+h.id);
    return miss.length?bad('MD03',{health},miss):ok('MD03',{health});
  },
  OUT02(p){ const rows=arr(p?.sources);if(!rows?.length)return unk('OUT02',['sources']);
    const miss=[];const compared=rows.map(s=>{
      if(!fin(s?.coveragePct)||s.coveragePct<0||s.coveragePct>100||!fin(s?.qualityScore))
        miss.push('metrics:'+(s?.id??'?'));
      if(fin(s?.coveragePct)&&s.coveragePct<100&&!str(s?.gapSolution))
        miss.push('gap-solution:'+(s?.id??'?'));
      return {id:s?.id??null,gapPct:fin(s?.coveragePct)?100-s.coveragePct:null};});
    return miss.length?bad('OUT02',{compared},miss):ok('OUT02',{compared});
  },
  C28(p){ const miss=[];
    const {total,accepted,rejected,duplicate}=p??{};
    if(![total,accepted,rejected,duplicate].every(v=>Number.isSafeInteger(v)&&v>=0))
      miss.push('counts');
    else if(accepted+rejected+duplicate!==total)miss.push('count-sum');
    if(p?.connected!==true&&p?.reportedSuccess===true)miss.push('success-without-connection');
    return miss.length?bad('C28',{},miss):ok('C28',{total,accepted,rejected,duplicate});
  },
  SYS09(p){ const tasks=arr(p?.tasks);if(!tasks?.length)return unk('SYS09',['tasks']);
    const miss=[];const byKey=new Map();
    for(const t of tasks){
      if(!str(t?.key))miss.push('key');
      const prev=byKey.get(t?.key);
      if(prev&&prev.merged!==true&&t.merged!==true)miss.push('unmerged-duplicate');
      byKey.set(t?.key,t);
      if(t?.cancelled===true&&t?.executed===true)miss.push('cancelled-executed');
      if(fin(t?.retries)&&fin(p.maxRetries)&&t.retries>p.maxRetries)miss.push('retry-bound');
      if(t?.timedOut===true&&t?.retriedWithoutKey===true)miss.push('timeout-retry-no-key');
    }
    return miss.length?bad('SYS09',{},[...new Set(miss)]):ok('SYS09',{tasks:tasks.length});
  },
  REPORT05(p){ const miss=[];
    if(!fin(p?.rosterCount)||p.rosterCount<=0||!fin(p?.scannedCount))miss.push('counts');
    if(!fin(ts(p?.scanAt))||!fin(ts(p?.now)))miss.push('times');
    const coverage=fin(p?.rosterCount)&&p.rosterCount>0?p.scannedCount/p.rosterCount:null;
    const ageMs=fin(ts(p?.scanAt))&&fin(ts(p?.now))?ts(p.now)-ts(p.scanAt):null;
    if(ageMs!=null&&(ageMs<0||ageMs>600000))miss.push('full-market-10min');
    if(coverage!=null&&coverage<1&&p?.reportedComplete===true)miss.push('complete-overclaim');
    return miss.length?bad('REPORT05',{coverage,ageMs},miss):ok('REPORT05',{coverage,ageMs});
  },
  SYS38(p){ const miss=[];
    if(p?.backendVersion!==p?.cacheVersion)miss.push('version-changed');
    const cached=cacheGet(p?.entry,p?.now,p?.ttlMs);
    if(cached.kind==='missing')miss.push('cache-missing-or-stale');
    if(p?.sourceAnomaly===true&&p?.reusedWithoutFlag===true)miss.push('anomaly-unflagged-reuse');
    return miss.length?bad('SYS38',{cached},miss):ok('SYS38',{cached});
  },
  FN112(p){ const rows=arr(p?.members);
    if(rows?.length){const r=sectorMove(rows,p.minCoverage??0.7);
      const adv=rows.filter(m=>fin(m?.pct)&&m.pct>0).length;
      const dec=rows.filter(m=>fin(m?.pct)&&m.pct<0).length;
      const flat=rows.filter(m=>m?.pct===0).length;
      return r.kind==='missing'?bad('FN112',{r},['breadth-input'])
        :ok('FN112',{advancers:adv,decliners:dec,flat,breadth:adv+dec?adv/(adv+dec):null,sector:r});}
    const {advancers,decliners,flat,total}=p??{};
    if(![advancers,decliners,flat,total].every(v=>Number.isSafeInteger(v)&&v>=0)
      ||advancers+decliners+flat!==total)
      return bad('FN112',{},['breadth-count-sum']);
    return ok('FN112',{advancers,decliners,flat,
      breadth:advancers+decliners?advancers/(advancers+decliners):null});
  },
  '15.a'(p){return intradayReview('15.a',p);},
  MD33(p){ const r=validateBars(p?.bars,p?.code);const miss=[];
    if(!r.ok)miss.push('bars');
    if(!str(p?.source)||!str(p?.asOfDate))miss.push('source-date');
    if(p?.unknownNotice!==true&&p?.stale===true)miss.push('unknown-notice');
    return miss.length?bad('MD33',{bars:r.bars.length},miss)
      :ok('MD33',{bars:r.bars.length,source:p.source,asOfDate:p.asOfDate});
  },
  FN041(p){ const rows=arr(p?.records);if(!rows?.length)return unk('FN041',['records']);
    const miss=[];
    rows.forEach((r,i)=>{const a=auditRecord(r);
      if(!a.valid)miss.push('record:'+i);
      if(i>0&&r?.prevHash!==rows[i-1]?.hash)miss.push('hash-chain:'+i);
      if(!str(r?.hash))miss.push('hash:'+i);});
    return miss.length?bad('FN041',{},miss):ok('FN041',{records:rows.length});
  },
  SYS40(p){ const miss=[];
    if(!fin(ts(p?.registeredAt))||!fin(ts(p?.firstKnownAt)))miss.push('times');
    else if(ts(p.registeredAt)>=ts(p.firstKnownAt))miss.push('register-before-known');
    if(!str(p?.sampleHash)||!str(p?.auditor)||p?.independent!==true)miss.push('independent-audit');
    return miss.length?bad('SYS40',{},miss):ok('SYS40',{sampleHash:p.sampleHash});
  },
  UI13(p){ const rows=arr(p?.edits);if(!rows?.length)return unk('UI13',['edits']);
    const miss=[];const seen={};
    for(const e of rows){
      if(!str(e?.key)||!str(e?.digest)){miss.push('key-digest');continue;}
      const r=idempotency(seen,e.key,e.digest);
      if(r?.decision==='conflict')miss.push('digest-conflict:'+e.key);
      seen[e.key]=e.digest;}
    return miss.length?bad('UI13',{},miss):ok('UI13',{edits:rows.length});
  },
  SYS21(p){ const miss=[];
    if(p?.directoryEmpty!==true)miss.push('empty-directory-precondition');
    const manifest=arr(p?.manifestKeys),restored=arr(p?.restoredKeys);
    if(!manifest||!restored)miss.push('keys');
    else{
      if(new Set(restored).size!==restored.length)miss.push('duplicate-restored');
      if(manifest.some(k=>!restored.includes(k)))miss.push('missing-restored');
      if(restored.some(k=>!manifest.includes(k)))miss.push('extra-restored');}
    return miss.length?bad('SYS21',{},miss):ok('SYS21',{restored:restored.length});
  },
  C16(p){ const miss=[];
    if(p?.bound!==true)miss.push('not-bound');
    if(!str(p?.maskedPhone)||/\d{7,}/.test(p.maskedPhone))miss.push('mask');
    if(p?.realSent===true)miss.push('real-send-forbidden');
    for(const k of ['cancelTested','expireTested','wrongCodeTested'])
      if(p?.[k]!==true)miss.push(k);
    return miss.length?bad('C16',{},miss):ok('C16',{maskedPhone:p.maskedPhone});
  },
  SYS15(p){ const masked=maskSensitive(p?.log??{});const miss=[];
    if(masked.kind==='missing')miss.push('log');
    if(!fin(p?.retentionDays)||p.retentionDays<=0)miss.push('retention');
    if(!str(p?.faultContext))miss.push('fault-context');
    const text=JSON.stringify(masked.value??{});
    if(/1[3-9]\d{9}/.test(text))miss.push('phone-leak');
    return miss.length?bad('SYS15',{masked:masked.value},miss)
      :ok('SYS15',{masked:masked.value,retentionDays:p.retentionDays});
  },
  MD01(p){ const rows=arr(p?.sources);if(!rows?.length)return unk('MD01',['sources']);
    const miss=[];const gates=rows.map(s=>{
      const g=quotaGate({used:s?.used,limit:s?.limit});
      if(!str(s?.interface)||!str(s?.authorizedUse)||s?.freeQuotaVerified!==true)
        miss.push('verify:'+(s?.id??'?'));
      return {id:s?.id??null,...g};});
    return miss.length?bad('MD01',{gates},miss):ok('MD01',{gates});
  },
  MD13(p){ const due=scheduleDue(p?.lastAt,p?.now,'full');const miss=[];
    if(!fin(p?.rosterCount)||p.rosterCount<=0||!fin(p?.quotedCount))miss.push('roster');
    const coverage=fin(p?.rosterCount)&&p.rosterCount>0?p.quotedCount/p.rosterCount:null;
    if(coverage!=null&&coverage<1&&p?.reportedComplete===true)miss.push('coverage-overclaim');
    if(fin(p?.oldestQuoteAgeMs)&&p.oldestQuoteAgeMs>600000)miss.push('quote-10min');
    if(p?.fieldsComplete!==true)miss.push('fields-complete');
    return miss.length?bad('MD13',{due,coverage},miss):ok('MD13',{due,coverage});
  },
  '18.a'(p){return intradayReview('18.a',p);},
  SYS41(p){ const r=concentration(p?.positions,p?.netAssets);const miss=[];
    if(r.kind==='missing')miss.push('concentration-input');
    if(p?.hedgeWeightPct!=null&&(!fin(p.hedgeWeightPct)||p.hedgeWeightPct<0||p.hedgeWeightPct>100))miss.push('hedge-weight');
    const held=new Set((arr(p?.positions)??[]).filter(x=>x?.qty>0).map(x=>String(x.code)));
    if(p?.announcementRisks!=null&&!arr(p.announcementRisks))miss.push('announcement-link');
    for(const a of arr(p?.announcementRisks)??[])
      if(!code6(a?.code)||!held.has(a.code)||!str(a?.level))miss.push('announcement-link');
    return miss.length?bad('SYS41',{concentration:r},miss)
      :ok('SYS41',{concentration:r,hedgeWeightPct:p?.hedgeWeightPct??null,
        announcementRisks:(arr(p?.announcementRisks)??[]).length});
  },
  STR06(p){ const sellable=sellableQty(p?.position??{},p?.today);const miss=[];
    if(sellable==null)miss.push('sellable');
    if(p?.suspended===true||p?.limitLocked===true){
      if(p?.reportedTradable===true)miss.push('tradable-overclaim');}
    const cost=fin(p?.amount)?tradeCost(p.amount,p.side??'sell',p.rates??{}):null;
    if(fin(p?.amount)&&(!cost||cost.kind==='missing'))miss.push('cost');
    if(fin(p?.slippagePct)&&fin(p?.amount)&&fin(p?.netProceeds)&&cost?.kind!=='missing'){
      const expected=p.amount-(cost.value??0)-p.amount*p.slippagePct/100;
      if(!eq(p.netProceeds,expected,0.02))miss.push('net-proceeds-recalc');}
    return miss.length?bad('STR06',{sellable,cost},miss)
      :ok('STR06',{sellable,cost,tradable:p?.suspended!==true&&p?.limitLocked!==true});
  },
  C07(p){ const conflict=configConflict(p?.expectedVersion,p?.currentVersion);
    const miss=[];
    if(conflict?.conflict||conflict?.state==='conflict'){
      if(p?.reread!==true)miss.push('reread-on-conflict');}
    if(p?.sent===true&&p?.confirmed!==true)miss.push('send-without-confirm');
    if(!arr(p?.channels)||!p.channels.length)miss.push('channel-scope');
    return miss.length?bad('C07',{conflict},miss):ok('C07',{conflict,channels:p.channels});
  },
  STR13(p){ const miss=[];
    if(!fin(p?.baselineExpectancy)||!fin(p?.recentExpectancy))miss.push('expectancy');
    if(!fin(p?.recentSamples)||p.recentSamples<30)miss.push('min-samples-30');
    if(p?.autoPromoted===true||p?.autoChangedStrategy===true)miss.push('auto-promote-or-change');
    const decay=fin(p?.baselineExpectancy)&&fin(p?.recentExpectancy)
      ?p.recentExpectancy-p.baselineExpectancy:null;
    const alert=decay!=null&&decay<0;
    if(alert&&p?.alertRaised!==true)miss.push('alert-not-raised');
    return miss.length?bad('STR13',{decay,alert},miss):ok('STR13',{decay,alert});
  },
  SYS18(p){ const r=backupManifest(p??{});const miss=[];
    if(r?.recoverable!==true)miss.push(...(arr(r?.missing)??['manifest']));
    if(p?.encrypted!==true)miss.push('encryption');
    if(!fin(p?.rotationKeep)||p.rotationKeep<1)miss.push('rotation');
    return miss.length?bad('SYS18',{manifest:r},[...new Set(miss)])
      :ok('SYS18',{manifest:r,encrypted:true,rotationKeep:p.rotationKeep});
  },
  SYS49(p){ const r=regressionVerdict(p?.current??{},p?.baseline??{});const miss=[];
    if(p?.isolated!==true)miss.push('isolated-rerun');
    if(fin(p?.current?.cancelled)&&p.current.cancelled>0&&!str(p?.timeoutAttribution))
      miss.push('timeout-attribution');
    if(!r.pass)miss.push(r.reason??'regression-fail');
    return miss.length?bad('SYS49',{verdict:r},miss):ok('SYS49',{verdict:r});
  },
};

export const P1B_SIMPLE56_IDS=Object.freeze(Object.keys(HANDLERS).sort());
export function dispatchP1bSimple(id,payload={}){
  const fn=HANDLERS[id];
  if(!fn)return {id,state:'unknown',codeComplete:false,
    acceptance:'not-formally-accepted',missing:['not-in-simple56']};
  if(payload&&typeof payload==='object'&&payloadRejection(payload))
    return bad(id,{},['payload-rejected']);
  try{return fn(payload??{});}
  catch{return bad(id,{},['handler-exception']);}
}
export {receiptTransition};
