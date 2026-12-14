'use strict';

// Derived observations of the original manual execution journal. This module
// never creates a fill, an order, a portfolio weight, or a market quote.
const fs = require('node:fs');
const path = require('node:path');
const {privateRoot, canonical, digest} = require('./research-workspace-store');
const {withAccountLock} = require('./account-process-lock');
const {atomicWrite} = require('./market-data-center');
const {quoteUseEligibility} = require('./quote-observation-view');
const {aShareCalendarDate} = require('./a-share-calendar');
const list = x => Array.isArray(x) ? x : [];
const positive = x => typeof x === 'number' && Number.isFinite(x) && x > 0;
const instant = x => Number.isSafeInteger(x) && x > 0;
const at = x => typeof x === 'string' ? Date.parse(x) : x;
const copy = x => structuredClone(x);
const MAX_BYTES = 8 * 1024 * 1024;
const SCHEMA = 'fayo-participation-monitor/v1';
const keyOk = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);

function emptyState() {
  return {schema: SCHEMA, revision: 0, updatedAt: null, positions: {}, planStates: {},
    preferences: {}, preferenceHistory: [], signalUpdates: {}, signalUpdateHistory: [], settings: {}, settingsHistory: [],candidatePlans:{},deliveryAdmissions:{}};
}
function conflict(message) {
  return Object.assign(Error(message), {code:'PARTICIPATION_CONFLICT', httpStatus:409});
}
function createParticipationMonitorStore({root, clock = Date.now, canWrite = () => false} = {}) {
  const base = privateRoot(root), file = path.join(base, 'participation-monitor.json');
  function read() {
    privateRoot(base);
    let fd;
    try {
      fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.mode & 0o077 || stat.size > MAX_BYTES) throw Error('参与监测档案权限或容量无效');
      const envelope = JSON.parse(fs.readFileSync(fd, 'utf8')), state = envelope.state;
      if (!state || envelope.checksum !== digest(state) || state.schema !== SCHEMA ||
        !Number.isSafeInteger(state.revision) || state.revision < 0 ||
        state.updatedAt !== null && (!instant(state.updatedAt) || state.updatedAt > clock()) ||
        !state.positions || !state.preferences || !state.planStates || !state.signalUpdates ||
        !Array.isArray(state.preferenceHistory) || !Array.isArray(state.settingsHistory)) throw Error('参与监测档案损坏，保留原件并停止判断');
      for (const [id, row] of Object.entries(state.positions)) {
        if (!keyOk(id) || row.positionId !== id || !instant(row.openedAt) ||
          ['highWater','protectionLine','initialRiskLine'].some(k => row[k] !== null && !positive(row[k])) ||
          !row.triggers || !Number.isSafeInteger(row.priceAdjustmentRevision) || !positive(row.currentPriceFactor))
          throw Error('持仓监测基准损坏，不能重新建立较宽风险线');
      }
      return copy(state);
    } catch (error) { if (error.code === 'ENOENT') return emptyState(); throw error; }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  function update(change, {expectedRevision, authorize = () => true} = {}) {
    const allowed = () => canWrite() === true && authorize() === true;
    if (!allowed()) throw Object.assign(Error('当前实例或编辑授权不允许保存'), {httpStatus:403});
    privateRoot(base, true);
    return withAccountLock(file, () => {
      const state = read(), now = clock();
      if (state.updatedAt !== null && now < state.updatedAt) throw Error('监测时钟回退，原风险基准保留');
      if (expectedRevision !== undefined && expectedRevision !== state.revision) throw conflict('监测设置已由另一端更新，请重新读取');
      const before = digest(state), result = change(state, now);
      if (digest(state) === before) return {state, result, changed:false};
      if (Object.keys(state.positions).length > 2000 || state.preferenceHistory.length > 5000 ||
        state.settingsHistory.length > 5000 || (state.signalUpdateHistory||[]).length > 5000 || Object.keys(state.signalUpdates).length > 5000 ||Object.keys(state.candidatePlans||{}).length>5000||Object.keys(state.deliveryAdmissions||{}).length>20000)
        throw Error('参与档案达到容量，保留历史并等待受控归档');
      state.revision++; state.updatedAt = now;
      const raw = JSON.stringify({state:canonical(state), checksum:digest(state)});
      if (Buffer.byteLength(raw) > MAX_BYTES) throw Error('参与监测档案超过容量');
      atomicWrite(file, raw, {beforeRename:() => { if (!allowed()) throw Error('保存前授权已变化'); }});
      return {state:copy(state), result, changed:true};
    });
  }
  function preferences(input, authorize) {
    if (!keyOk(input.positionId) || !Number.isSafeInteger(input.expectedRevision) ||
      typeof input.requestId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(input.requestId) ||
      !['muted','locked'].some(k => Object.hasOwn(input,k)) ||
      ['muted','locked'].some(k => Object.hasOwn(input,k) && typeof input[k] !== 'boolean')) throw Error('持仓偏好格式无效');
    const command = canonical(Object.fromEntries(['positionId','requestId','expectedRevision','muted','locked'].filter(k=>input[k]!==undefined).map(k=>[k,input[k]])));
    // Check the exact request before CAS so an uncertain client retry is safe.
    const old = read().preferenceHistory.find(e => e.requestId === input.requestId);
    if (old) { if (old.commandHash !== digest(command)) throw conflict('同请求编号内容冲突'); return {state:read(), reused:true}; }
    return update((state, now) => {
      if (!state.positions[input.positionId]) throw Error('未找到已确认持仓期次');
      const prior = state.preferences[input.positionId] || {}, next = {...prior};
      for (const k of ['muted','locked']) if (Object.hasOwn(input,k)) next[k] = input[k];
      state.preferences[input.positionId] = next;
      state.preferenceHistory.push({requestId:input.requestId,commandHash:digest(command),positionId:input.positionId,at:now,before:prior,after:next});
    }, {expectedRevision:input.expectedRevision, authorize});
  }
  function signalUpdate(signal, authorize) {
    if (!signal || typeof signal.signalId!=='string'||!signal.signalId.trim()||signal.signalId.length>180 || !['withdrawn','invalid','superseded','active'].includes(signal.status) ||
      !instant(at(signal.dataAt)) || !instant(at(signal.knownAt)) || at(signal.knownAt) > clock() || at(signal.dataAt) > at(signal.knownAt) ||
      !String(signal.version || '') || !String(signal.reason || '').trim() || !list(signal.evidence).length) throw Error('信号更新缺少身份、时点、版本或证据');
    return update(state => {
      const prior=state.signalUpdates[signal.signalId];
      if (prior && at(prior.knownAt) > at(signal.knownAt)) throw conflict('不能用较早信号覆盖当前撤回结论');
      if (prior && at(prior.knownAt) === at(signal.knownAt) && digest(prior) !== digest(signal)) throw conflict('同一信号时点的更新内容冲突');
      state.signalUpdates[signal.signalId] = canonical(signal);
    }, {authorize});
  }
  function settings(input,authorize) {
    if(!Number.isSafeInteger(input.expectedRevision)||typeof input.requestId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(input.requestId))throw Error('保存参数需要请求编号及当前修订号');
    const commandHash=digest(input),old=read().settingsHistory.find(e=>e.requestId===input.requestId);
    if(old){if(old.commandHash!==commandHash)throw conflict('同请求编号内容冲突');return {state:read(),reused:true};}
    return update((state,now)=>{
      const before=copy(state.settings),after=require('./participation-plan').validateParticipationSettings({...before,...input.settings});
      state.settings=after;state.settingsHistory.push({at:now,requestId:input.requestId,commandHash,before,after,reason:input.reason||'用户修改后续计划计算参数；已冻结计划不变'});
    },{expectedRevision:input.expectedRevision,authorize});
  }
  function withdraw(input,candidate,authorize) {
    if(!Number.isSafeInteger(input.expectedRevision)||typeof input.requestId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(input.requestId)||
      typeof input.reason!=='string'||input.reason.trim().length<4||input.reason.length>500)throw Error('撤回需要当前修订号、请求编号和明确理由');
    const commandHash=digest({candidateKey:input.candidateKey,signalId:candidate.signalId,signalVersion:candidate.signalVersion,
      reason:input.reason,requestId:input.requestId,expectedRevision:input.expectedRevision});
    const prior=(read().signalUpdateHistory||[]).find(e=>e.requestId===input.requestId);
    if(prior){if(prior.commandHash!==commandHash)throw conflict('同请求编号内容冲突');return {state:read(),reused:true};}
    return update((state,now)=>{
      const signal={...candidate.signal,signalId:candidate.signalId,code:candidate.code,version:candidate.signalVersion,
        status:'withdrawn',dataAt:candidate.dataAt,knownAt:now,reason:input.reason,source:'authenticated-user-plan-withdrawal',
        evidence:[{requestId:input.requestId,kind:'explicit-user-withdrawal'}]};
      state.signalUpdates[candidate.signalId]=signal;
      state.signalUpdateHistory||=[];
      state.signalUpdateHistory.push({requestId:input.requestId,commandHash,signalId:candidate.signalId,at:now,reason:input.reason,source:signal.source});
    },{expectedRevision:input.expectedRevision,authorize});
  }
  return {read, update, preferences, signalUpdate,settings,withdraw};
}

function holdingDays(position, now, calendar) {
  if (!calendar || typeof calendar.isOpen !== 'function') return null;
  const first = aShareCalendarDate(position.openedAt), last = aShareCalendarDate(now);
  let d = Date.parse(first + 'T00:00:00Z'), count = 0, steps = 0;
  try {
    while (true) {
      d += 86400000; const date = new Date(d).toISOString().slice(0,10);
      if (date > last) return count;
      if (++steps > 3660) return null;
      const open = calendar.isOpen(date); if (typeof open !== 'boolean') return null;
      if (open) count++;
    }
  } catch { return null; }
}
function planOfRecord(record) { return record?.participationPlan || record?.snapshot?.participationPlan || null; }
function plansFor(position, records) {
  const refs = new Set(list(position.planRefs).flatMap(r => typeof r === 'string' ? [r] : [r.planId,r.recordId,r.id,r.businessPlanId]).filter(Boolean));
  return records.filter(r => refs.has(r.id) || refs.has(r.planId) || refs.has(planOfRecord(r)?.planId));
}
function restrictionsFor(position, quote, gate, continuous) {
  const reasons=[];
  if (!continuous) reasons.push('非连续交易时段，当前不能确认可执行价格');
  if (!gate.canNotify) reasons.push('行情缺失、过期、来源受限或冲突，价格判断已暂停');
  if (position.availableToSell === null || position.availableToSell === undefined) reasons.push('证券品种、交易日或批次可卖数量未核实');
  else if (position.availableToSell <= 0) reasons.push('当前批次可卖数量为0；当日买入的A股不能据本提醒当日卖出');
  if (quote?.suspended === true) reasons.push('停牌中，风险触发不代表可以成交');
  if (quote?.limitDown === true || positive(quote?.lowerLimit) && quote.price <= quote.lowerLimit) reasons.push('处于跌停价，卖出成交不确定');
  if (quote?.limitUp === true || positive(quote?.upperLimit) && quote.price >= quote.upperLimit) reasons.push('处于涨停价，买入成交不确定');
  if (quote?.liquidityInsufficient === true || quote?.volume === 0) reasons.push('流动性不足，不能假定按提醒价成交');
  if (quote?.liquidityInsufficient === undefined && quote?.volume === undefined && quote?.amount === undefined) reasons.push('缺少当前流动性证据，成交能力未确认');
  return reasons;
}

function evaluatePosition(position, records, previous, {quote, now, calendar, continuous=false, preference={}, riskFacts=[], signals={}}) {
  const bound=new Map();
  for(const record of plansFor(position,records)) {
    const latest=planOfRecord(record);if(latest)bound.set(latest.planId+':'+latest.planVersion,latest);
    for(const ref of list(position.planRefs).filter(r=>r?.recordId===record.id))for(const version of list(record.planVersions)) {
      const p=version.plan;if(p&&String(p.planVersion)===String(ref.planVersion))bound.set(p.planId+':'+p.planVersion,p);
    }
  }
  const plans = [...bound.values()];
  const factor = positive(position.currentPriceFactor) ? position.currentPriceFactor : 1;
  const adjustmentRevision = position.priceAdjustmentRevision || 0;
  let current = previous ? copy(previous) : {positionId:position.positionId,symbol:position.symbol,openedAt:position.openedAt,
    highWater:positive(position.maxConfirmedPrice)?position.maxConfirmedPrice:positive(position.entryPrice)?position.entryPrice:null,
    protectionLine:null,initialRiskLine:null,stageReached:[],triggers:{},lastQuoteAt:null,lastQuoteFingerprint:null,
    priceAdjustmentRevision:adjustmentRevision,currentPriceFactor:factor};
  // Fee/quantity bookkeeping alone cannot invalidate an observed price peak.
  // Changing or removing the price/time evidence that established it can.
  const fillBasis=Object.fromEntries(list(position.fillRefs).map(f=>[f.id,digest({id:f.id,side:f.side,executedAt:f.executedAt,priceUnits:f.priceUnits})]));
  const changedFills=Object.keys(current.fillBasis||{}).filter(id=>current.fillBasis[id]!==fillBasis[id]);
  if(previous&&(current.openedAt!==position.openedAt||changedFills.length))current.holdingBasisDisputed||={
    noticedAt:now,originalOpenedAt:current.openedAt,correctedOpenedAt:position.openedAt,changedFills,
    reason:'实际成交更正或撤销改变了已观测持仓基准；原保护边界保留，需核对有效持仓价格记录'};
  if(!current.holdingBasisDisputed)current.fillBasis=fillBasis;
  current.evidenceRevision=position.evidenceRevision??null;
  const oldRevision = current.priceAdjustmentRevision;
  let basisOk = adjustmentRevision >= oldRevision;
  if (adjustmentRevision !== oldRevision) {
    const entries=list(position.adjustments).slice(oldRevision);
    basisOk = basisOk && entries.length === adjustmentRevision-oldRevision && positive(current.currentPriceFactor) && entries.every(a=>positive(a.priceFactor));
    // Late declarations can straddle already observed raw price regimes. The
    // retained peak alone cannot reconstruct missing post-adjustment samples.
    if(entries.some(a=>instant(current.lastQuoteAt)&&at(a.effectiveAt)<=current.lastQuoteAt))basisOk=false;
    if (basisOk) {
      const ratio=factor/current.currentPriceFactor;
      for(const k of ['highWater','protectionLine','initialRiskLine']) if(positive(current[k])) current[k]*=ratio;
      current.priceAdjustmentRevision=adjustmentRevision;current.currentPriceFactor=factor;
    }
  } else if (factor !== current.currentPriceFactor) basisOk=false;
  const adjusted = (price,plan) => {
    if(!positive(price)) return null;
    const priceBasisAt=at(plan.calculationEvidence?.priceBasisAt??plan.dataAt??plan.createdAt);
    return price*list(position.adjustments).filter(a=>at(a.effectiveAt)>=priceBasisAt).reduce((n,a)=>n*a.priceFactor,1);
  };
  const stops=plans.map(p=>adjusted(p.risk?.initialStop,p)).filter(positive);
  if(basisOk&&stops.length) current.initialRiskLine=Math.max(current.initialRiskLine||0,...stops);
  const gate=quoteUseEligibility(quote,now);
  const quoteId=digest({price:quote?.price??null,at:quote?.quoteAt??null,source:quote?.quoteSource??null});
  const identities=[quote?.code,quote?.symbol].filter(x=>x!==undefined&&x!==null);
  const identityOk=identities.length>0&&identities.every(x=>x===position.symbol);
  const usable=basisOk&&!current.holdingBasisDisputed&&continuous&&identityOk&&gate.canNotify&&quote.quoteAt>=Math.max(position.openedAt,position.lastFillAt||0)&&
    (current.lastQuoteAt===null||quote.quoteAt>=current.lastQuoteAt)&&
    !(quote.quoteAt===current.lastQuoteAt&&current.lastQuoteFingerprint&&current.lastQuoteFingerprint!==quoteId);
  const restrictions=restrictionsFor(position,quote,gate,continuous);
  if(!basisOk) restrictions.push('除权或价格基准换算记录未核实，暂停价格条件判断');
  if(current.holdingBasisDisputed)restrictions.push(current.holdingBasisDisputed.reason);
  if(!identityOk)restrictions.push('行情证券标识缺失或相互冲突，不能用于本持仓');
  const pref={muted:preference.muted===true,locked:preference.locked===true};
  if(pref.locked) restrictions.push('用户锁仓：保留全部风险事实，仅作提醒，不提交卖出操作');
  if(position.quantity<=0) return {...current,quantity:0,closedAt:position.closedAt,quoteStatus:'closed',alerts:[],restrictions:[],...pref};
  const alerts=[];
  function trigger(kind,{level='warning',description,threshold=null,priceDependent=true,sourceAt,source='confirmed-participation-monitor',permanent=false}) {
    const event=current.triggers[kind]||{id:digest([position.positionId,kind]),kind,at:now,sourceAt:sourceAt??(priceDependent?quote.quoteAt:now),
      price:priceDependent?quote.price:null,threshold,description,level,source,priceDependent};
    current.triggers[kind]=event;
    alerts.push({...event,sourceAt:priceDependent?quote.quoteAt:event.sourceAt,firstSourceAt:event.sourceAt,
      currentConditionConfirmedAt:priceDependent?quote.quoteAt:null,
      currentThreshold:threshold,permanent,positionId:position.positionId,symbol:position.symbol,
      restrictions:[...restrictions],planIds:plans.map(p=>p.planId),planVersions:plans.map(p=>String(p.planVersion))});
  }
  if(usable) {
    delete current.triggers['monitor-degraded'];
    current.highWater=Math.max(current.highWater||0,quote.price,positive(position.maxConfirmedPrice)?position.maxConfirmedPrice:0);
    current.lastQuoteAt=quote.quoteAt;current.lastQuoteFingerprint=quoteId;
    for(const p of plans) {
      const protection=p.profitProtection,activation=adjusted(protection?.activationPrice,p),distance=adjusted(protection?.trailingDistance,p);
      if(positive(activation)&&positive(distance)&&current.highWater>=activation) {
        let line=current.highWater-distance;
        if(protection.breakEvenAfterActivation&&positive(position.costPrice)) line=Math.max(line,position.costPrice);
        if(line>0) current.protectionLine=Math.max(current.protectionLine||0,line,current.initialRiskLine||0);
      }
      for(const target of list(p.targets)) {
        const low=adjusted(target.low,p),key='target-'+p.planId+'-v'+p.planVersion+'-'+target.stage;
        if(positive(low)&&quote.price>=low) {
          if(!current.stageReached.includes(key)) current.stageReached.push(key);
          trigger(key,{level:'info',description:'达到冻结计划第'+p.planVersion+'版、第'+target.stage+'阶段目标；余仓按原保护规则继续跟踪',threshold:low});
        } else if(positive(low)) delete current.triggers[key];
        // Non-permanent trigger explicitly cleared by a usable quote: drop
        // the retained first at/price so a later re-cross is a fresh trigger,
        // not a replay of the first episode. Unusable quotes never clear.
      }
    }
    if(positive(current.initialRiskLine)&&quote.price<=current.initialRiskLine) {
      trigger('stop',{level:'critical',description:'已触发原风险警戒/止损条件；本记录不代表已卖出，跳空可能越过警戒价',threshold:current.initialRiskLine,permanent:true});
      delete current.triggers['approaching-risk'];
    } else {
      const warning=Math.max(0,...plans.map(p=>adjusted(p.risk?.warningLine,p)).filter(positive));
      if(warning&&quote.price<=warning)trigger('approaching-risk',{description:'接近冻结风险线，风险正在增加',threshold:warning});
      else delete current.triggers['approaching-risk'];
    }
    if(positive(current.protectionLine)&&quote.price<=current.protectionLine) {
      trigger('profit-protection',{level:'critical',description:'实际建仓后的盈利回撤触发保护线；保护线不因下跌或洗盘判断放宽',threshold:current.protectionLine,permanent:true});
      delete current.triggers['profit-drawdown'];
    } else if(positive(current.protectionLine)&&positive(current.highWater)&&quote.price<current.highWater) {
      const distances=plans.map(p=>adjusted(p.profitProtection?.trailingDistance,p)).filter(positive);
      if(distances.length&&current.highWater-quote.price>=Math.min(...distances)/2)
        trigger('profit-drawdown',{description:'实际持仓建立后出现明显盈利回撤，尚未触发已冻结的保护线',threshold:current.protectionLine});
      else delete current.triggers['profit-drawdown'];
    } else delete current.triggers['profit-drawdown'];
  }
  const days=holdingDays(position,now,calendar);
  for(const p of plans) {
    if(Number.isSafeInteger(p.horizon?.tradingDays)&&days!==null&&days>=p.horizon.tradingDays)
      trigger('holding-expired-'+p.planId,{description:'持有已超过冻结计划周期，需重新评估；系统不会自动延长期限',priceDependent:false,sourceAt:now});
    else if(Number.isSafeInteger(p.horizon?.tradingDays)&&days!==null) delete current.triggers['holding-expired-'+p.planId];
    const signal=signals[p.signalId],signalVersion=signal?.signalVersion??signal?.version;
    const status=['withdrawn','invalid','superseded'].includes(signal?.status)?signal.status:
      signalVersion!=null&&String(signalVersion)!==String(p.signalVersion)?'superseded':signal?.status;
    if(signal&&['withdrawn','invalid','superseded'].includes(status)&&instant(at(signal.knownAt))&&at(signal.knownAt)<=now){
      const userWithdrawal=signal.source==='authenticated-user-plan-withdrawal';
      trigger('signal-'+p.signalId+'-'+status,{level:status==='superseded'?'warning':'critical',description:(userWithdrawal?'用户本人撤回参与计划':'原策略信号'+({withdrawn:'已撤回',invalid:'已失效',superseded:'被新版本替代'})[status])+'：'+(signal.reason||'信号版本由 '+p.signalVersion+' 更新为 '+signalVersion),
        priceDependent:false,sourceAt:at(signal.knownAt),source:userWithdrawal?signal.source:'versioned-strategy-signal',permanent:true});
    }
  }
  for(const fact of riskFacts) {
    if(!fact||!fact.id||!instant(at(fact.knownAt))||at(fact.knownAt)>now||
      !list(fact.evidence).length||!String(fact.description||'').trim()||
      !(fact.symbol===position.symbol||fact.code===position.symbol||list(fact.codes).includes(position.symbol)||fact.scope==='market'))continue;
    if(fact.expiresAt&&at(fact.expiresAt)<now){delete current.triggers['event-'+fact.id];continue;}
    trigger('event-'+fact.id,{level:fact.invalidates===true?'critical':'warning',description:fact.description,
      priceDependent:false,sourceAt:at(fact.knownAt),source:'original-company-sector-market-evidence',permanent:fact.invalidates===true});
  }
  // A repair/wash signal or a missing quote cannot clear an observed stop.
  for(const kind of ['stop','profit-protection']) if(current.triggers[kind]&&!alerts.some(a=>a.kind===kind)) {
    const event=current.triggers[kind];
    alerts.push({...event,priceDependent:false,historicalTrigger:true,positionId:position.positionId,symbol:position.symbol,
      description:event.description+'（此前已触发，仍待用户处理确认）',restrictions:[...restrictions],planIds:plans.map(p=>p.planId),planVersions:plans.map(p=>String(p.planVersion))});
  }
  if(!usable) trigger('monitor-degraded',{description:'监测降级：'+(current.holdingBasisDisputed?'实际成交基准更正待核对':!identityOk?'行情证券标识缺失或冲突':basisOk?gate.missingReason||(!continuous?'非连续交易时段':'报价早于本次建仓或时序冲突'):'价格基准未核实'),
    priceDependent:false,sourceAt:now,source:'original-quote-quality-gate'});
  return {...current,quantity:position.quantity,closedAt:null,holdingTradingDays:days,
    quoteStatus:usable?'current':'degraded',currentPrice:usable?quote.price:null,
    currentQuoteAt:usable?quote.quoteAt:null,valuationKind:usable?'current-valid-quote':'unknown',
    unrealizedPnlCents:usable&&Number.isSafeInteger(position.costCents)?Math.round(quote.price*position.quantity*100)-position.costCents:null,
    alerts,restrictions,...pref,canTrade:false,brokerVerified:false};
}

module.exports={createParticipationMonitorStore,evaluatePosition,plansFor,planOfRecord,holdingDays,restrictionsFor,SCHEMA};
