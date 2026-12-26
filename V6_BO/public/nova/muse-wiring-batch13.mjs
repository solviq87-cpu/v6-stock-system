import {isSensitiveKey,redactText,maskSensitiveValue,stripSensitive} from './muse-wiring-sensitive.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import {validateFieldValue,validateFieldValues,validateFieldSet} from './muse-wiring-field-semantics.mjs';
import {permissionFor,normalizeRole} from './muse-wiring-permissions.mjs';
export {fieldSemantic,validateFieldValue,validateFieldSet,semanticFieldView,fieldSemanticSummary} from './muse-wiring-field-semantics.mjs';
function isMissing(value) {
  return value === undefined || value === null ||
    (typeof value === 'number' && Number.isNaN(value));
}

function objectText(value, seen) {
  if (isMissing(value)) return '';

  if (Array.isArray(value)) {
    if (value.length === 0) return '0 行（真实空）';
    return value
      .map(item => objectText(item, seen))
      .filter(text => text !== '')
      .join('；') || '—';
  }

  if (typeof value !== 'object') return value === '' ? '（空字符串）' : String(value);

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '—' : value.toISOString();
  }

  if (seen.has(value)) return '（循环引用）';
  seen.add(value);

  const parts = Object.entries(value).slice(0, 20)
    .map(([key, item]) => {
      if (isMissing(item)) return '';
      if (isSensitiveKey(key) && !(typeof item === 'boolean' && /^(has|is)[A-Z_]/.test(key))) return `${key}：${maskSensitiveValue(item)}`;
      const text = objectText(item, seen);
      return text === '' || text === '—' ? '' : `${key}：${text}`;
    })
    .filter(Boolean);

  seen.delete(value);
  return parts.join('；') || '—';
}

export function safeText(value, keyHint = null) {
  if (keyHint != null && isSensitiveKey(keyHint) &&
      !(typeof value === 'boolean' && /^(has|is)[A-Z_]/.test(String(keyHint)))) {
    return maskSensitiveValue(value);
  }
  if (isMissing(value)) return '—';
  if (typeof value !== 'object') return value === '' ? '（空字符串）' : redactText(String(value));
  return objectText(value, new WeakSet());
}

function parsePath(path) {
  if (typeof path !== 'string' || path.trim() === '') return [];
  return path.split('.').map(part => ({
    key: part.endsWith('[]') ? part.slice(0, -2) : part,
    spread: part.endsWith('[]')
  }));
}

function readPath(current, tokens, index) {
  if (index >= tokens.length) return current;
  if (current === undefined || current === null) return undefined;

  const { key, spread } = tokens[index];
  const next = key === '' ? current : current[key];

  if (!spread) return readPath(next, tokens, index + 1);
  if (next === undefined || next === null) return undefined;
  if (!Array.isArray(next)) return undefined;

  return next.flatMap(item => {
    const value = readPath(item, tokens, index + 1);
    return Array.isArray(value) ? value : [value];
  });
}

export function getPath(obj, path) {
  const tokens = parsePath(path);
  if (tokens.length === 0) return obj;
  return readPath(obj, tokens, 0);
}

export function fieldView(payload, specs, ctx = {}) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const setCheck = validateFieldSet(source, Array.isArray(specs) ? specs : [], ctx);

  return (Array.isArray(specs) ? specs : []).map(spec => {
    const value = getPath(source, spec.path);
    const present = value !== undefined && value !== null;
    const tailKey = String(spec.path ?? '').split('.').pop()?.replace(/\[\]$/, '') ?? null;
    const sensitive = isSensitiveKey(tailKey) &&
      !(typeof value === 'boolean' && /^(has|is)[A-Z_]/.test(String(tailKey)));
    // 语义校验：类型/值域/单位/时效；异常不展示原值冒充正常
    // batch69 P2-A: rows[].volume 等数组标量逐值校验, 不整体送数值分支误判
    const isArrScalar = Array.isArray(value) && String(spec.path??'').includes('[]') && !String(spec.path??'').endsWith('[]');
    let v = isArrScalar ? validateFieldValues(spec, value, ctx)
      : validateFieldValue(spec, value, ctx);
    // batch70 整包矛盾/终态传播：count/items 矛盾相关行提升 invalid，
    // locked/freeze/boardFallback 等降级终态附机器字段，默认不报成功。
    const setBadFields = new Set((setCheck.issues||[]).flatMap(i=>i.fields||[]));
    if (Object.is(setCheck.valid, false) && (setBadFields.has(spec.path) ||
        ['count','items'].includes(tailKey) || setBadFields.size===0))
      v = { ...v, state:'invalid', valid:false,
        issues:[...(v.issues||[]), ...(setCheck.issues||[]).map(i=>i.message||i.detail||i.rule||String(i))] };
    let text = sensitive ? maskSensitiveValue(value)
      : v.state === 'invalid' ? `⚠异常（${v.issues[0]}）`
      : present && value === '' ? '（空字符串）' : safeText(value);
    if (v.state === 'stale') text += '（已过期）';
    if (v.state === 'future') text += '（时点异常）';

    return {
      id: spec.id,
      path: spec.path,
      label: spec.label,
      present: v.present !== undefined ? v.present : present,
      nullValue: v.nullValue === true,
      // 不携带原 value：敏感字段只显脱敏标记，其余只给脱敏后文本
      text,
      state: v.state, valid: v.valid, issues: v.issues,
      terminal: setCheck.terminal ?? null, terminalState: setCheck.terminal?.state ?? setCheck.terminalState ?? null,
      success: setCheck.success === true && v.valid === true,
      setOk: setCheck.ok === true, setValid: setCheck.valid === true,
      unit: v.meta.unit, meaning: v.meta.meaning, source: v.meta.source,
      calc: v.meta.calc, type: v.meta.type, freshness: v.meta.freshness,
      level: v.meta.level, setIssues: setCheck.issues,
    };
  });
}

export const MODULE05_FIELDS = [
  { id: 'FD024', method: 'GET', route: '/api/kline', path: 'rows[].volume', label: 'FD024 rows[].volume' },
  { id: 'FD027', method: 'GET', route: '/api/kline', path: 'hasMore', label: 'FD027 hasMore' },
  { id: 'FD028', method: 'GET', route: '/api/kline', path: 'nextEnd', label: 'FD028 nextEnd' },
  { id: 'FD030', method: 'GET', route: '/api/kline', path: 'dataQuality.learningEligible', label: 'FD030 dataQuality.learningEligible' },
  { id: 'FD032', method: 'GET', route: '/api/kline', path: 'dataQuality.amountMethod', label: 'FD032 dataQuality.amountMethod' },
  { id: 'FD025', method: 'GET', route: '/api/kline', path: 'rows[].amount', label: 'FD025 rows[].amount' },
  { id: 'FD046', method: 'GET', route: '/api/analyze', path: 'flowWhy', label: 'FD046 flowWhy' },
  { id: 'FD090', method: 'GET', route: '/api/research/evidence-workbench', path: 'ok', label: 'FD090 ok' },
  { id: 'FD091', method: 'GET', route: '/api/research/evidence-workbench', path: 'result', label: 'FD091 result' },
  { id: 'FD092', method: 'GET', route: '/api/research/evidence-workbench', path: 'result.templates[]', label: 'FD092 result.templates[]' },
  { id: 'FD093', method: 'POST', route: '/api/research/evidence-workbench', path: 'ok', label: 'FD093 ok' },
  { id: 'FD094', method: 'POST', route: '/api/research/evidence-workbench', path: 'result', label: 'FD094 result' },
  { id: 'FD095', method: 'POST', route: '/api/research/evidence-workbench', path: 'result.templates[]', label: 'FD095 result.templates[]' }
];

export const MODULE03_FIELDS = [
  { id: 'FD116', method: 'GET', route: '/api/shortline', path: 'candidates[]', label: 'FD116 candidates[]' },
  { id: 'FD117', method: 'GET', route: '/api/shortline', path: 'generatedAt', label: 'FD117 generatedAt' },
  { id: 'FD118', method: 'GET', route: '/api/shortline', path: 'timing', label: 'FD118 timing' },
  { id: 'FD119', method: 'GET', route: '/api/shortline', path: 'cycle', label: 'FD119 cycle' },
  { id: 'FD120', method: 'GET', route: '/api/shortline', path: 'marketFrozen', label: 'FD120 marketFrozen' },
  { id: 'FD121', method: 'GET', route: '/api/shortline', path: 'freezeUnavailable', label: 'FD121 freezeUnavailable' },
  { id: 'FD122', method: 'GET', route: '/api/shortline', path: 'snapshotRetained', label: 'FD122 snapshotRetained' },
  { id: 'FD123', method: 'GET', route: '/api/shortline', path: 'snapshotDay', label: 'FD123 snapshotDay' },
  { id: 'FD167', method: 'GET', route: '/api/v6/matches', path: 'snapshotId', label: 'FD167 snapshotId' },
  { id: 'FD168', method: 'GET', route: '/api/v6/matches', path: 'totalScanned', label: 'FD168 totalScanned' },
  { id: 'FD169', method: 'GET', route: '/api/v6/matches', path: 'totalStocks', label: 'FD169 totalStocks' },
  { id: 'FD170', method: 'GET', route: '/api/v6/matches', path: 'totalSignals', label: 'FD170 totalSignals' },
  { id: 'FD171', method: 'GET', route: '/api/v6/matches', path: 'hasMore', label: 'FD171 hasMore' },
  { id: 'FD172', method: 'GET', route: '/api/v6/matches', path: 'nextCursor', label: 'FD172 nextCursor' },
  { id: 'FD173', method: 'GET', route: '/api/v6/matches', path: 'items[]', label: 'FD173 items[]' },
  { id: 'FD174', method: 'GET', route: '/api/v6/matches', path: 'items[].hit[].id', label: 'FD174 items[].hit[].id' },
  { id: 'FD175', method: 'GET', route: '/api/v6/matches', path: 'items[].hit[].text', label: 'FD175 items[].hit[].text' },
  { id: 'FD176', method: 'GET', route: '/api/v6/matches', path: 'completeForScope', label: 'FD176 completeForScope' },
  { id: 'FD177', method: 'GET', route: '/api/v6/matches', path: 'liveCertified', label: 'FD177 liveCertified' },
  { id: 'FD178', method: 'GET', route: '/api/quant-picks', path: 'items[]', label: 'FD178 items[]' },
  { id: 'FD179', method: 'GET', route: '/api/quant-picks', path: 'count', label: 'FD179 count' },
  { id: 'FD180', method: 'GET', route: '/api/quant-picks', path: 'boardFallback', label: 'FD180 boardFallback' },
  { id: 'FD181', method: 'GET', route: '/api/quant-picks', path: 'note', label: 'FD181 note' },
  { id: 'FD182', method: 'GET', route: '/api/quant-picks', path: 'items[].currentCardObservation.quote', label: 'FD182 items[].currentCardObservation.quote' },
  { id: 'FD183', method: 'GET', route: '/api/quant-picks', path: 'marketFrozen', label: 'FD183 marketFrozen' },
  { id: 'FD184', method: 'GET', route: '/api/quant-picks', path: 'freezeUnavailable', label: 'FD184 freezeUnavailable' },
  { id: 'FD185', method: 'GET', route: '/api/quant-picks', path: 'snapshotRetained', label: 'FD185 snapshotRetained' },
  { id: 'FD186', method: 'GET', route: '/api/quant-picks', path: 'snapshotDay', label: 'FD186 snapshotDay' },
  { id: 'FD187', method: 'POST', route: '/api/quant-picks', path: 'items[]', label: 'FD187 items[]' },
  { id: 'FD188', method: 'POST', route: '/api/quant-picks', path: 'count', label: 'FD188 count' },
  { id: 'FD189', method: 'POST', route: '/api/quant-picks', path: 'boardFallback', label: 'FD189 boardFallback' },
  { id: 'FD190', method: 'POST', route: '/api/quant-picks', path: 'note', label: 'FD190 note' },
  { id: 'FD191', method: 'POST', route: '/api/quant-picks', path: 'items[].currentCardObservation.quote', label: 'FD191 items[].currentCardObservation.quote' },
  { id: 'FD192', method: 'POST', route: '/api/quant-picks', path: 'marketFrozen', label: 'FD192 marketFrozen' },
  { id: 'FD193', method: 'POST', route: '/api/quant-picks', path: 'freezeUnavailable', label: 'FD193 freezeUnavailable' },
  { id: 'FD194', method: 'POST', route: '/api/quant-picks', path: 'snapshotRetained', label: 'FD194 snapshotRetained' },
  { id: 'FD195', method: 'POST', route: '/api/quant-picks', path: 'snapshotDay', label: 'FD195 snapshotDay' },
  { id: 'FD196', method: 'GET', route: '/api/auction-resonance', path: 'items[]', label: 'FD196 items[]' },
  { id: 'FD197', method: 'GET', route: '/api/auction-resonance', path: 'count', label: 'FD197 count' },
  { id: 'FD198', method: 'GET', route: '/api/auction-resonance', path: 'boardFallback', label: 'FD198 boardFallback' },
  { id: 'FD199', method: 'GET', route: '/api/auction-resonance', path: 'note', label: 'FD199 note' },
  { id: 'FD200', method: 'GET', route: '/api/auction-resonance', path: 'items[].currentCardObservation.quote', label: 'FD200 items[].currentCardObservation.quote' },
  { id: 'FD201', method: 'GET', route: '/api/auction-resonance', path: 'marketFrozen', label: 'FD201 marketFrozen' },
  { id: 'FD202', method: 'GET', route: '/api/auction-resonance', path: 'freezeUnavailable', label: 'FD202 freezeUnavailable' },
  { id: 'FD203', method: 'GET', route: '/api/auction-resonance', path: 'snapshotRetained', label: 'FD203 snapshotRetained' },
  { id: 'FD204', method: 'GET', route: '/api/auction-resonance', path: 'snapshotDay', label: 'FD204 snapshotDay' },
  { id: 'FD205', method: 'POST', route: '/api/auction-resonance', path: 'items[]', label: 'FD205 items[]' },
  { id: 'FD206', method: 'POST', route: '/api/auction-resonance', path: 'count', label: 'FD206 count' },
  { id: 'FD207', method: 'POST', route: '/api/auction-resonance', path: 'boardFallback', label: 'FD207 boardFallback' },
  { id: 'FD208', method: 'POST', route: '/api/auction-resonance', path: 'note', label: 'FD208 note' },
  { id: 'FD209', method: 'POST', route: '/api/auction-resonance', path: 'items[].currentCardObservation.quote', label: 'FD209 items[].currentCardObservation.quote' },
  { id: 'FD210', method: 'POST', route: '/api/auction-resonance', path: 'marketFrozen', label: 'FD210 marketFrozen' },
  { id: 'FD211', method: 'POST', route: '/api/auction-resonance', path: 'freezeUnavailable', label: 'FD211 freezeUnavailable' },
  { id: 'FD212', method: 'POST', route: '/api/auction-resonance', path: 'snapshotRetained', label: 'FD212 snapshotRetained' },
  { id: 'FD213', method: 'POST', route: '/api/auction-resonance', path: 'snapshotDay', label: 'FD213 snapshotDay' },
  { id: 'FD214', method: 'GET', route: '/api/preseal', path: 'day', label: 'FD214 day' },
  { id: 'FD215', method: 'GET', route: '/api/preseal', path: 'sealedN', label: 'FD215 sealedN' },
  { id: 'FD216', method: 'GET', route: '/api/preseal', path: 'preN', label: 'FD216 preN' },
  { id: 'FD217', method: 'GET', route: '/api/preseal', path: 'preRate', label: 'FD217 preRate' },
  { id: 'FD218', method: 'GET', route: '/api/preseal', path: 'items[].code', label: 'FD218 items[].code' },
  { id: 'FD219', method: 'GET', route: '/api/preseal', path: 'items[].via', label: 'FD219 items[].via' },
  { id: 'FD220', method: 'GET', route: '/api/preseal', path: 'items[].result', label: 'FD220 items[].result' },
  { id: 'FD221', method: 'GET', route: '/api/preseal', path: 'marketFrozen', label: 'FD221 marketFrozen' },
  { id: 'FD222', method: 'GET', route: '/api/preseal', path: 'freezeUnavailable', label: 'FD222 freezeUnavailable' },
  { id: 'FD223', method: 'GET', route: '/api/preseal', path: 'snapshotRetained', label: 'FD223 snapshotRetained' },
  { id: 'FD224', method: 'GET', route: '/api/preseal', path: 'snapshotDay', label: 'FD224 snapshotDay' },
  { id: 'FD225', method: 'GET', route: '/api/intraday-strong', path: 'items[]', label: 'FD225 items[]' },
  { id: 'FD226', method: 'GET', route: '/api/intraday-strong', path: 'count', label: 'FD226 count' },
  { id: 'FD227', method: 'GET', route: '/api/intraday-strong', path: 'boardFallback', label: 'FD227 boardFallback' },
  { id: 'FD228', method: 'GET', route: '/api/intraday-strong', path: 'note', label: 'FD228 note' },
  { id: 'FD229', method: 'GET', route: '/api/intraday-strong', path: 'items[].currentCardObservation.quote', label: 'FD229 items[].currentCardObservation.quote' },
  { id: 'FD230', method: 'GET', route: '/api/intraday-strong', path: 'marketFrozen', label: 'FD230 marketFrozen' },
  { id: 'FD231', method: 'GET', route: '/api/intraday-strong', path: 'freezeUnavailable', label: 'FD231 freezeUnavailable' },
  { id: 'FD232', method: 'GET', route: '/api/intraday-strong', path: 'snapshotRetained', label: 'FD232 snapshotRetained' },
  { id: 'FD233', method: 'GET', route: '/api/intraday-strong', path: 'snapshotDay', label: 'FD233 snapshotDay' },
  { id: 'FD234', method: 'POST', route: '/api/intraday-strong', path: 'items[]', label: 'FD234 items[]' },
  { id: 'FD235', method: 'POST', route: '/api/intraday-strong', path: 'count', label: 'FD235 count' },
  { id: 'FD236', method: 'POST', route: '/api/intraday-strong', path: 'boardFallback', label: 'FD236 boardFallback' },
  { id: 'FD237', method: 'POST', route: '/api/intraday-strong', path: 'note', label: 'FD237 note' },
  { id: 'FD238', method: 'POST', route: '/api/intraday-strong', path: 'items[].currentCardObservation.quote', label: 'FD238 items[].currentCardObservation.quote' },
  { id: 'FD239', method: 'POST', route: '/api/intraday-strong', path: 'marketFrozen', label: 'FD239 marketFrozen' },
  { id: 'FD240', method: 'POST', route: '/api/intraday-strong', path: 'freezeUnavailable', label: 'FD240 freezeUnavailable' },
  { id: 'FD241', method: 'POST', route: '/api/intraday-strong', path: 'snapshotRetained', label: 'FD241 snapshotRetained' },
  { id: 'FD242', method: 'POST', route: '/api/intraday-strong', path: 'snapshotDay', label: 'FD242 snapshotDay' },
  { id: 'FD243', method: 'GET', route: '/api/wash-trend', path: 'items[]', label: 'FD243 items[]' },
  { id: 'FD244', method: 'GET', route: '/api/wash-trend', path: 'count', label: 'FD244 count' },
  { id: 'FD245', method: 'GET', route: '/api/wash-trend', path: 'boardFallback', label: 'FD245 boardFallback' },
  { id: 'FD246', method: 'GET', route: '/api/wash-trend', path: 'note', label: 'FD246 note' },
  { id: 'FD247', method: 'GET', route: '/api/wash-trend', path: 'marketFrozen', label: 'FD247 marketFrozen' },
  { id: 'FD248', method: 'GET', route: '/api/wash-trend', path: 'freezeUnavailable', label: 'FD248 freezeUnavailable' },
  { id: 'FD249', method: 'GET', route: '/api/wash-trend', path: 'snapshotRetained', label: 'FD249 snapshotRetained' },
  { id: 'FD250', method: 'GET', route: '/api/wash-trend', path: 'snapshotDay', label: 'FD250 snapshotDay' },
  { id: 'FD251', method: 'POST', route: '/api/wash-trend', path: 'items[]', label: 'FD251 items[]' },
  { id: 'FD252', method: 'POST', route: '/api/wash-trend', path: 'count', label: 'FD252 count' },
  { id: 'FD253', method: 'POST', route: '/api/wash-trend', path: 'boardFallback', label: 'FD253 boardFallback' },
  { id: 'FD254', method: 'POST', route: '/api/wash-trend', path: 'note', label: 'FD254 note' },
  { id: 'FD255', method: 'POST', route: '/api/wash-trend', path: 'marketFrozen', label: 'FD255 marketFrozen' },
  { id: 'FD256', method: 'POST', route: '/api/wash-trend', path: 'freezeUnavailable', label: 'FD256 freezeUnavailable' },
  { id: 'FD257', method: 'POST', route: '/api/wash-trend', path: 'snapshotRetained', label: 'FD257 snapshotRetained' },
  { id: 'FD258', method: 'POST', route: '/api/wash-trend', path: 'snapshotDay', label: 'FD258 snapshotDay' }
];

export const MODULE01_FIELDS = [
  { id: 'ts', method: 'GET', route: '/api/diag', path: 'ts', label: 'FD003 ts' },
  { id: 'financial', method: 'GET', route: '/api/diag', path: 'financial', label: 'FD006 financial' },
  { id: 'receiverDeliveryCertified', method: 'GET', route: '/api/diag', path: 'notificationArchive.receiverDeliveryCertified', label: 'FD007 notificationArchive.receiverDeliveryCertified' },
  { id: 'FD132', method: 'GET', route: '/api/state', path: 'snapshotSchemaVersion', label: 'FD132 snapshotSchemaVersion' },
  { id: 'FD133', method: 'GET', route: '/api/state', path: 'sessionRole', label: 'FD133 sessionRole' },
  { id: 'FD134', method: 'GET', route: '/api/state', path: 'marketClock.day', label: 'FD134 marketClock.day' },
  { id: 'FD135', method: 'GET', route: '/api/state', path: 'marketClock.trading', label: 'FD135 marketClock.trading' },
  { id: 'FD136', method: 'GET', route: '/api/state', path: 'snapshotDay', label: 'FD136 snapshotDay' },
  { id: 'FD137', method: 'GET', route: '/api/state', path: 'dashboard.observedAt', label: 'FD137 dashboard.observedAt' },
  { id: 'ok', method: 'GET', route: '/api/diag', path: 'ok', label: 'FD001 ok' },
  { id: 'at', method: 'GET', route: '/api/diag', path: 'at', label: 'FD002 at' },
  { id: 'backoff', method: 'GET', route: '/api/diag', path: 'backoff', label: 'FD004 backoff' },
  { id: 'dayGuard', method: 'GET', route: '/api/diag', path: 'dayGuard', label: 'FD005 dayGuard' },
  { id: 'FD138', method: 'GET', route: '/api/state', path: 'dashboard.indices[]', label: 'FD138 dashboard.indices[]' },
  { id: 'FD139', method: 'GET', route: '/api/state', path: 'dashboard.mood.upRatio', label: 'FD139 dashboard.mood.upRatio' },
  { id: 'FD140', method: 'GET', route: '/api/state', path: 'dashboard.rows[]', label: 'FD140 dashboard.rows[]' },
  { id: 'FD141', method: 'GET', route: '/api/state', path: 'opportunityRadar.items[]', label: 'FD141 opportunityRadar.items[]' },
  { id: 'FD142', method: 'GET', route: '/api/state', path: 'external.items.margin.note', label: 'FD142 external.items.margin.note' },
  { id: 'FD143', method: 'GET', route: '/api/state', path: 'external.items.margin.rzBalance', label: 'FD143 external.items.margin.rzBalance' },
  { id: 'FD144', method: 'GET', route: '/api/state', path: 'external.items.margin.rqBalance', label: 'FD144 external.items.margin.rqBalance' },
  { id: 'FD145', method: 'GET', route: '/api/state', path: 'external.items.margin.totalBalance', label: 'FD145 external.items.margin.totalBalance' },
  { id: 'FD146', method: 'GET', route: '/api/state', path: 'external.items.margin.date', label: 'FD146 external.items.margin.date' },
  { id: 'FD147', method: 'GET', route: '/api/state', path: 'external.items.margin.partial', label: 'FD147 external.items.margin.partial' },
  { id: 'FD148', method: 'GET', route: '/api/state', path: 'external.items.margin.sourceQuoteAt', label: 'FD148 external.items.margin.sourceQuoteAt' },
  { id: 'FD149', method: 'GET', route: '/api/state', path: 'closeSession', label: 'FD149 closeSession' },
  { id: 'FD150', method: 'GET', route: '/api/state', path: 'closeSession.cards', label: 'FD150 closeSession.cards' },
  { id: 'FD151', method: 'GET', route: '/api/state', path: 'configRevisionHint', label: 'FD151 configRevisionHint' }
];

export const MODULE02_FIELDS = [
  { id: 'FD162', method: 'GET', route: '/api/fast-stock-moves/watch', path: 'limit', label: 'FD162 limit' },
  { id: 'FD159', method: 'GET', route: '/api/fast-stock-moves/watch', path: 'items[].code', label: 'FD159 items[].code' },
  { id: 'FD160', method: 'GET', route: '/api/fast-stock-moves/watch', path: 'items[].name', label: 'FD160 items[].name' },
  { id: 'FD161', method: 'GET', route: '/api/fast-stock-moves/watch', path: 'items[].condition', label: 'FD161 items[].condition' },
  { id: 'FD163', method: 'POST', route: '/api/fast-stock-moves/watch', path: 'items[].code', label: 'FD163 items[].code' },
  { id: 'FD164', method: 'POST', route: '/api/fast-stock-moves/watch', path: 'items[].name', label: 'FD164 items[].name' },
  { id: 'FD165', method: 'POST', route: '/api/fast-stock-moves/watch', path: 'items[].condition', label: 'FD165 items[].condition' },
  { id: 'FD166', method: 'POST', route: '/api/fast-stock-moves/watch', path: 'limit', label: 'FD166 limit' }
];

function dedupeCodes(items) {
  const codes = [];
  const seen = new Set();
  let dupCount = 0;

  for (const item of Array.isArray(items) ? items : []) {
    const code = item && item.code;
    if (isMissing(code) || code === '') continue;

    const key = String(code);
    if (seen.has(key)) {
      dupCount += 1;
      continue;
    }

    seen.add(key);
    codes.push(code);
  }

  return { codes, dupCount };
}

export function poolStateView(pool) {
  const source = pool && typeof pool === 'object' ? pool : {};
  const { codes, dupCount } = dedupeCodes(source.items);
  const reportedTotal = Number.isFinite(source.total) && source.total >= 0
    ? source.total
    : null;

  const effectiveCount = codes.length > 0
    ? codes.length
    : (reportedTotal && reportedTotal > 0 ? reportedTotal : 0);

  let state;
  if (!!payloadRejection(source)) {
    state = 'error';
  } else if (
    source.snapshotDay !== undefined &&
    source.snapshotDay !== null &&
    source.day !== undefined &&
    source.day !== null &&
    String(source.snapshotDay) !== String(source.day)
  ) {
    state = 'dayMismatch';
  } else if (source.locked === true) {
    state = 'locked';
  } else if (source.freezeUnavailable === true) {
    state = 'freezeUnavailable';
  } else if (Object.is(source.ran, false)) {
    state = 'notRun';
  } else if (Object.is(source.judged, false)) {
    state = 'unjudged';
  } else if (source.ran !== true || source.judged !== true) {
    state = 'unknown';
  } else if (effectiveCount === 0) {
    state = 'zeroHit';
  } else {
    state = 'hit';
  }

  return {
    state,
    missing: [
      ...(source.snapshotDay == null && source.day == null ? ['day'] : []),
      ...(reportedTotal !== null && Array.isArray(source.items) &&
          reportedTotal !== source.items.length ? ['totalMismatch'] : []),
    ],
    count: state === 'zeroHit' ? 0 : state === 'hit' ? effectiveCount : null,
    codes: state === 'hit' ? codes : [],
    dupCount,
    reportedTotal,
    snapshotDay: source.snapshotDay,
    day: source.day
  };
}

const MATCH_FIELDS = [
  { id: 'snapshotId', path: 'snapshotId', label: '快照 ID' },
  { id: 'totalScanned', path: 'totalScanned', label: '扫描数' },
  { id: 'totalStocks', path: 'totalStocks', label: '股票总数' },
  { id: 'totalSignals', path: 'totalSignals', label: '信号总数' },
  { id: 'hasMore', path: 'hasMore', label: '是否还有更多' },
  { id: 'nextCursor', path: 'nextCursor', label: '下一游标' },
  { id: 'completeForScope', path: 'completeForScope', label: '范围内完整' },
  { id: 'liveCertified', path: 'liveCertified', label: '实时认证' }
];

function flattenValues(value, output = []) {
  if (Array.isArray(value)) {
    for (const item of value) flattenValues(item, output);
  } else if (value !== undefined && value !== null) {
    output.push(value);
  }
  return output;
}

export function matchesView(payload) {
  const bad = !!payloadRejection(payload);
  const source = payload && typeof payload === 'object' && !bad ? payload : {};
  const items = [];
  const seenCodes = new Set();
  const hitIds = [];
  let dupCount = 0;

  for (const raw of Array.isArray(source.items) ? source.items : []) {
    const item = raw && typeof raw === 'object' ? raw : { value: raw };
    const code = item.code;

    if (!isMissing(code) && code !== '') {
      const key = String(code);
      if (seenCodes.has(key)) {
        dupCount += 1;
        continue;
      }
      seenCodes.add(key);
    }

    const itemHitIds = flattenValues(getPath(item, 'hit[].id')); const itemHitTexts = flattenValues(getPath(item, 'hit[].text'));
    hitIds.push(...itemHitIds);
    items.push({ ...stripSensitive(item), hitIds: itemHitIds, hitTexts: itemHitTexts });
  }

  return {
    state: bad ? 'error' : Array.isArray(source.items) ? (items.length ? 'ready' : 'empty') : 'missing',
    rows: fieldView(source, MATCH_FIELDS),
    items,
    hitIds,
    dupCount
  };
}

const DIAG_FIELDS = [
  { id: 'ok', method:'GET', route:'/api/diag', path: 'ok', label: 'FD001 ok' },
  { id: 'ts', method:'GET', route:'/api/diag', path: 'ts', label: '时间戳' },
  { id: 'at', method:'GET', route:'/api/diag', path: 'at', label: '发生时间' },
  { id: 'backoff', method:'GET', route:'/api/diag', path: 'backoff', label: '退避状态' },
  { id: 'dayGuard', method:'GET', route:'/api/diag', path: 'dayGuard', label: '交易日守卫' },
  { id: 'financial', method:'GET', route:'/api/diag', path: 'financial', label: '财务数据' },
  {
    id: 'receiverDeliveryCertified', method:'GET', route:'/api/diag',
    path: 'notificationArchive.receiverDeliveryCertified',
    label: '接收交付认证'
  }
];

export function diagView(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const failed = !!payloadRejection(source);
  const financialError = getPath(source, 'financial.error');
  const partial = failed && financialError !== undefined && financialError !== null;
  const overallError = failed && !partial
    ? (source.error ?? source.message ?? true)
    : null;

  return {
    ok: source.ok === true && !financialError,
    state: Object.is(source.allowed, false) ? 'permission'
      : failed ? (partial ? 'partial' : 'error')
      : source.ok === true ? (financialError ? 'partial' : 'ready')
      : 'missing',
    partial: partial || (source.ok === true && !!financialError),
    overallError: typeof overallError === 'string' ? redactText(overallError) : overallError,
    error: source.error == null ? null : safeText(source.error),
    financialError: partial || financialError ? safeText(financialError) : null,
    rows: fieldView(source, DIAG_FIELDS),
    sections: {
      timing: fieldView(source, DIAG_FIELDS.slice(0, 5)),
      financial: fieldView(source, [DIAG_FIELDS[5]]),
      delivery: fieldView(source, [DIAG_FIELDS[6]])
    }
  };
}

const STATE_FIELDS = [
  { id: 'snapshotSchemaVersion', method:'GET', route:'/api/state', path: 'snapshotSchemaVersion', label: '快照结构版本' },
  { id: 'sessionRole', method:'GET', route:'/api/state', path: 'sessionRole', label: '会话角色' },
  { id: 'snapshotDay', method:'GET', route:'/api/state', path: 'snapshotDay', label: '快照日期' },
  { id: 'marketClockDay', method:'GET', route:'/api/state', path: 'marketClock.day', label: '市场时钟日期' },
  { id: 'marketClockTrading', method:'GET', route:'/api/state', path: 'marketClock.trading', label: '是否交易中' },
  { id: 'dashboardObservedAt', method:'GET', route:'/api/state', path: 'dashboard.observedAt', label: '看板观察时间' },
  { id: 'indices', method:'GET', route:'/api/state', path: 'dashboard.indices[]', label: '指数' },
  { id: 'moodUpRatio', method:'GET', route:'/api/state', path: 'dashboard.mood.upRatio', label: '上涨占比' },
  { id: 'rows', method:'GET', route:'/api/state', path: 'dashboard.rows[]', label: '数据行' },
  { id: 'opportunityRadarItems', method:'GET', route:'/api/state', path: 'opportunityRadar.items[]', label: '机会雷达' },
  { id: 'marginNote', method:'GET', route:'/api/state', path: 'external.items.margin.note', label: '两融说明' },
  { id: 'marginRzBalance', method:'GET', route:'/api/state', path: 'external.items.margin.rzBalance', label: '融资余额' },
  { id: 'marginRqBalance', method:'GET', route:'/api/state', path: 'external.items.margin.rqBalance', label: '融券余额' },
  { id: 'marginTotalBalance', method:'GET', route:'/api/state', path: 'external.items.margin.totalBalance', label: '两融余额' },
  { id: 'marginDate', method:'GET', route:'/api/state', path: 'external.items.margin.date', label: '两融日期' },
  { id: 'marginPartial', method:'GET', route:'/api/state', path: 'external.items.margin.partial', label: '两融是否部分数据' },
  { id: 'marginSourceQuoteAt', method:'GET', route:'/api/state', path: 'external.items.margin.sourceQuoteAt', label: '两融源报价时间' },
  { id: 'closeSession', method:'GET', route:'/api/state', path: 'closeSession', label: '收盘会话' },
  { id: 'closeSessionCards', method:'GET', route:'/api/state', path: 'closeSession.cards', label: '收盘卡片' },
  { id: 'configRevisionHint', method:'GET', route:'/api/state', path: 'configRevisionHint', label: '配置修订提示' }
];

function dateKey(value) {
  if (value === undefined || value === null || value === '') return null;

  if (typeof value === 'string') {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/) || value.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (match) {
      const key = `${match[1]}-${match[2]}-${match[3]}`;
      const date = new Date(`${key}T00:00:00Z`);
      if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === key) {
        return key;
      }
      return null;
    }
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export function stateView(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const tradeDay = getPath(source, 'marketClock.day');
  const observedAt = getPath(source, 'dashboard.observedAt');
  const snapshotDay = source.snapshotDay;
  const observedDate = dateKey(observedAt);
  const snapshotDate = dateKey(snapshotDay);

  const bad = !!payloadRejection(source);
  return {
    state: bad ? 'error' : tradeDay == null ? 'missing' : 'ok',
    rows: fieldView(source, STATE_FIELDS),
    clockSeparation: {
      tradeDay,
      observedAt,
      snapshotDay,
      stale: observedDate === null || snapshotDate === null
        ? null
        : observedDate !== snapshotDate
    }
  };
}

const FAST_MOVE_FIELDS = [
  { id: 'code', path: 'code', label: '股票代码' },
  { id: 'name', path: 'name', label: '股票名称' },
  { id: 'condition', path: 'condition', label: '触发条件' }
];

function timelinessView(source, opts) {
  const generatedAt = source.generatedAt;
  const observedAt = source.observedAt;
  const timeValue = generatedAt ?? observedAt;
  const maxAgeSec = opts.maxAgeSec;
  const validMaxAge = typeof maxAgeSec === 'number' &&
    Number.isFinite(maxAgeSec) &&
    maxAgeSec >= 0;

  if (timeValue === undefined || timeValue === null || timeValue === '') {
    return {
      generatedAt,
      observedAt,
      ageSec: null,
      maxAgeSec,
      status: 'unknown',
      stale: null,
      fresh: false
    };
  }

  const time = new Date(timeValue).getTime();
  const now = opts.now === undefined ? Date.now() : new Date(opts.now).getTime();

  if (Number.isNaN(time) || Number.isNaN(now) || !validMaxAge) {
    return {
      generatedAt,
      observedAt,
      ageSec: null,
      maxAgeSec,
      status: 'unknown',
      stale: null,
      fresh: false
    };
  }

  if (time > now) return { generatedAt, observedAt, ageSec: null, maxAgeSec, status: 'future', stale: null, fresh: false };
  const ageSec = (now - time) / 1000;
  const stale = ageSec > maxAgeSec;

  return {
    generatedAt,
    observedAt,
    ageSec,
    maxAgeSec,
    status: stale ? 'stale' : 'fresh',
    stale,
    fresh: !stale
  };
}

export function fastMovesView(payload, opts = {}) {
  const bad = !!payloadRejection(payload);
  const source = payload && typeof payload === 'object' && !bad ? payload : {};
  const limit = opts.limit;
  const limitValid = Number.isInteger(limit) && limit > 0;
  const deduped = [];
  const seen = new Set();
  let dupCount = 0;

  for (const raw of Array.isArray(source.items) ? source.items : []) {
    const item = raw && typeof raw === 'object' ? raw : { value: raw };
    const key = `${String(item.code ?? '')}\u0000${safeText(item.condition)}`;

    if (seen.has(key)) {
      dupCount += 1;
      continue;
    }

    seen.add(key);
    deduped.push({
      ...stripSensitive(item),
      rows: fieldView(item, FAST_MOVE_FIELDS)
    });
  }

  return {
    state: bad ? 'error' : Array.isArray(source.items) ? 'ready' : 'missing',
    items: limitValid ? deduped.slice(0, limit) : deduped,
    totalUnique: deduped.length,
    dupCount,
    limit,
    limitValid,
    invalidLimit: !limitValid,
    timeliness: timelinessView(source, opts)
  };
}

export const RESEARCH_ACTION_IDS={FN078:{action:'capture',method:'POST',route:'/api/research/observe-stock'},FN086:{action:'publicContext',method:'POST',route:'/api/research/public-context'},FN087:{action:'linkedIntelligence',method:'POST',route:'/api/research/linked-intelligence'},FN085:{action:'stockMemory',method:'GET',route:'/api/research/stock-memory'},FN079:{action:'captureRead',method:'GET',route:'/api/research/stock-observations'},FN080:{action:'captureStatus',method:'GET',route:'/api/research/stock-observation-status'},FN084:{action:'newsEvidence',method:'GET',route:'/api/research/news-evidence'}};
const EDIT_RESEARCH_ACTIONS = new Set([
  'capture',
  'publicContext',
  'linkedIntelligence',
  'stockMemory',
  'captureRead',
  'captureStatus',
  'newsEvidence'
]);

function normalizedRole(role) {
  const value = typeof role === 'string' ? role.trim().toLowerCase() : '';
  if (value === 'view' || value === 'v') return 'view';
  if (value === 'edit' || value === 'e' || value === 'm') return 'edit';
  return null;
}

export function researchActionGuard(action, role) {
  const knownRole = normalizedRole(role);
  let allowed = false;
  let reason = null;

  if (!knownRole) {
    reason = 'unknownRole';
  } else if (!EDIT_RESEARCH_ACTIONS.has(action)) {
    reason = 'unknownAction';
  } else if (knownRole !== 'edit') {
    reason = 'editRequired';
  } else {
    allowed = true;
  }

  return { allowed, reason, auto: false };
}

export const RT_ROUTES = [
  { id: 'RT022', path: '/api/kline', method: 'GET', requiredRole: 'V' },
  { id: 'RT076', path: '/api/research/news-evidence', method: 'GET', requiredRole: 'E' },
  { id: 'RT084', path: '/api/research/stock-memory', method: 'GET', requiredRole: 'E' },
  { id: 'RT085', path: '/api/research/stock-observation-status', method: 'GET', requiredRole: 'E' },
  { id: 'RT086', path: '/api/research/stock-observations', method: 'GET', requiredRole: 'E' },
  { id: 'RT096', path: '/api/signals/evidence', method: 'GET', requiredRole: 'E' },
  { id: 'RT047', path: '/api/preseal', method: 'GET', requiredRole: 'E' },
  { id: 'RT095', path: '/api/shortline', method: 'GET', requiredRole: 'V' },
  { id: 'RT104', path: '/api/v6/matches', method: 'GET', requiredRole: 'V' },
  { id: 'RT015', path: '/api/fast-stock-moves', method: 'GET', requiredRole: 'M' }
];

function resolveRoute(route) {
  // batch70：只接受 id 查真源 RT_ROUTES；对象入参仅当与真源条目逐字段
  // 完全一致时按其 id 解析（自定义对象自报 requiredRole='V'/未知路由一律拒绝，
  // 不再有第二真源）。裸 path 字符串亦不接受。
  if (typeof route === 'string') {
    return RT_ROUTES.find(entry => entry.id === route) ?? null;
  }
  if (route && typeof route === 'object' && !Array.isArray(route)) {
    const entry = RT_ROUTES.find(e => e.id === route.id);
    if (entry && entry.path === route.path && entry.method === route.method &&
        entry.requiredRole === route.requiredRole) return entry;
  }
  return null;
}

export function routeGuard(route, role, method) {
  const definition = resolveRoute(route);
  // batch70：角色口径与 normalizeRole 一致（精确 edit/view，别名 e/m/v/
  // EDIT/带空格一律 unknown）；判定复用 permissionFor 单一真源，
  // M 类 view 可达、E 类 view 拒绝、RT095 不擅自放开（真源 edit-only）。
  const knownRole = normalizeRole(role) === 'unknown' ? null : normalizeRole(role);

  if (!definition) {
    return { allowed: false, reason: 'unknownRoute' };
  }

  if (!knownRole) {
    return { allowed: false, reason: 'unknownRole' };
  }

  const expectedMethods = Array.isArray(definition.methods)
    ? definition.methods
    : [definition.method];

  const normalizedMethods = expectedMethods
    .filter(Boolean)
    .map(value => String(value).toUpperCase());

  if (
    normalizedMethods.length === 0 ||
    typeof method !== 'string' ||
    !normalizedMethods.includes(method.trim().toUpperCase())
  ) {
    return {
      allowed: false,
      reason: 'methodMismatch',
      expectedMethods: normalizedMethods
    };
  }

  const requiredRole = String(definition.requiredRole).toUpperCase();
  const allowed = permissionFor(knownRole, method, definition.path).allow;

  return {
    allowed,
    reason: allowed ? null : 'editRequired',
    requiredRole
  };
}