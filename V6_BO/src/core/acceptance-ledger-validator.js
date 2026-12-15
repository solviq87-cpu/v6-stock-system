'use strict';
/**
 * DTL 80 台账增量校验（收缩版）。
 * 原验收校验器是 V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py
 * （80/452 分母、签认链、投影一致性均由它负责，本模块不重复实现）。
 * 本模块只保留原校验器确实缺失的增量：acceptance-80 未验收集合与
 * MUSE_REMAINING_96 清单的差集核对。只读，永不自动改 accepted，
 * 不把阶段性进度写成固定条件。
 *
 * Fail-closed: an empty/malformed ledger or remaining list is NEVER
 * "consistent". Two empty inputs agreeing with each other proves nothing;
 * structural defects (missing arrays, empty items/conditions, missing or
 * duplicate ids, missing verification) are reported in `issues` and force
 * consistent=false. A legitimately empty remaining list is only consistent
 * against a non-empty ledger whose conditions are all accepted.
 */
const isRecord = x => x && typeof x === 'object' && !Array.isArray(x);
const validId = x => typeof x === 'string' && x.trim().length > 0;

function remainingLedgerDiff(ledger, remaining) {
  const issues = [];
  const unaccepted = [];
  const seenConditionIds = new Set();
  let totalConditions = 0;
  if (!isRecord(ledger) || !Array.isArray(ledger.items) || ledger.items.length === 0) {
    issues.push('ledger-items-missing-or-empty');
  } else {
    ledger.items.forEach((item, itemIndex) => {
      if (!isRecord(item) || !Array.isArray(item.acceptanceConditions) ||
          item.acceptanceConditions.length === 0) {
        issues.push(`ledger-item-${itemIndex}-conditions-missing-or-empty`);
        return;
      }
      for (const c of item.acceptanceConditions) {
        totalConditions++;
        if (!isRecord(c) || !validId(c.id) ||
            typeof c.verification !== 'string' || !c.verification.trim()) {
          issues.push(`ledger-condition-malformed:${validId(c?.id) ? c.id : itemIndex}`);
          continue;
        }
        if (seenConditionIds.has(c.id)) {
          issues.push(`ledger-condition-duplicate-id:${c.id}`);
          continue;
        }
        seenConditionIds.add(c.id);
        if (c.verification !== '已验收') unaccepted.push(c.id);
      }
    });
    if (totalConditions === 0) issues.push('ledger-conditions-empty');
  }
  const rows = [];
  const seenRowIds = new Set();
  if (!isRecord(remaining) || !Array.isArray(remaining.rows)) {
    issues.push('remaining-rows-missing');
  } else {
    for (const row of remaining.rows) {
      if (!isRecord(row) || !validId(row.id)) {
        issues.push('remaining-row-malformed');
        continue;
      }
      if (seenRowIds.has(row.id)) {
        issues.push(`remaining-row-duplicate-id:${row.id}`);
        continue;
      }
      seenRowIds.add(row.id);
      rows.push(row.id);
    }
  }
  const rowSet = new Set(rows), unacceptedSet = new Set(unaccepted);
  const missingFromRemaining = unaccepted.filter(id => !rowSet.has(id));
  const extraInRemaining = rows.filter(id => !unacceptedSet.has(id));
  return {
    schemaVersion: 1,
    kind: 'dtl-remaining-ledger-diff',
    canonicalValidator: 'V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py',
    totalConditions,
    unacceptedConditions: unaccepted.length,
    remainingRows: rows.length,
    missingFromRemaining, extraInRemaining,
    issues,
    consistent: issues.length === 0 &&
      missingFromRemaining.length === 0 && extraInRemaining.length === 0,
    autoModified: false, canTrade: false,
  };
}
/**
 * Original-ledger consumption entry: read the two canonical files under
 * docs/validation/digital-twin-20261211 (acceptance-80.json +
 * MUSE_REMAINING_96_20261213.json) and project their diff read-only.
 * Missing/unparseable/oversized files fail closed (consistent=false with
 * an issue code); nothing is written and accepted is never modified.
 * CLI: node acceptance-ledger-validator.js [ledgerDir] -> JSON, exit 0
 * only when consistent.
 */
const fs = require('node:fs');
const path = require('node:path');
const LEDGER_FILES = { ledger: 'acceptance-80.json',
  remaining: 'MUSE_REMAINING_96_20261213.json' };
const MAX_LEDGER_BYTES = 16 * 1024 * 1024;
function readLedgerProjection(dir) {
  const base = dir || path.join(__dirname, '..', '..', 'docs', 'validation',
    'digital-twin-20261211');
  const issues = [], parsed = {};
  for (const [key, name] of Object.entries(LEDGER_FILES)) {
    try {
      const file = path.join(base, name);
      if (fs.statSync(file).size > MAX_LEDGER_BYTES) throw Error('oversized');
      parsed[key] = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { issues.push(`ledger-file-unreadable:${name}`); }
  }
  if (issues.length) return { schemaVersion: 1,
    kind: 'dtl-remaining-ledger-diff', consistent: false, issues,
    missingFromRemaining: [], extraInRemaining: [],
    autoModified: false, canTrade: false };
  return { ...remainingLedgerDiff(parsed.ledger, parsed.remaining),
    sourceFiles: Object.values(LEDGER_FILES) };
}
if (require.main === module) {
  const r = readLedgerProjection(process.argv[2]);
  process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  process.exitCode = r.consistent ? 0 : 1;
}

/**
 * DTL 80.p preparation gate: per-condition run-evidence traceability.
 * A condition is traceable only with a real run identity, evidence hash,
 * scope and original entry point; report-only rows never count. Without a
 * caller-declared condition denominator completeness stays unknown. This
 * projection registers no acceptance and modifies no ledger.
 */
function projectRunEvidenceTraceability({declaredConditionIds=null,evidence=[],artifactRoot=require('node:path').resolve(__dirname,'../../..')}={}) {
  const declared=Array.isArray(declaredConditionIds)
    ?[...new Set(declaredConditionIds.filter(validId))]:null;
  const byId=new Map();let invalid=0;const dup=new Set();
  for(const e of Array.isArray(evidence)?evidence.slice(0,100000):[]){
    if(!isRecord(e)||!validId(e.conditionId)){invalid++;continue;}
    if(byId.has(e.conditionId)){dup.add(e.conditionId);continue;}
    byId.set(e.conditionId,e);}
  const hash64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  const assess=id=>{
    const e=byId.get(id);
    if(dup.has(id))return {conditionId:id,status:'unknown-duplicate-evidence'};
    if(!e)return {conditionId:id,status:'unknown-not-supplied'};
    const missing=[];
    if(!validId(e.runId))missing.push('runId');
    if(!hash64(e.evidenceHash))missing.push('evidenceHash');
    if(!validId(e.scope))missing.push('scope');
    if(!validId(e.entryPoint))missing.push('entryPoint');
    if(e.reportOnly===true)missing.push('actual-run-not-report-only');
    // The old projection only examined caller-supplied strings. Read the
    // original bounded archive and bind its execution identity to these refs.
    let artifactVerified=false;
    const safePath=typeof e.evidencePath==='string'&&/^[A-Za-z0-9_./-]+$/.test(e.evidencePath)&&
      e.evidencePath.startsWith('V6_BO/docs/validation/digital-twin-20261211/')&&
      !e.evidencePath.split('/').some(p=>!p||p==='..'||p==='.')&&e.evidencePath.endsWith('.json');
    if(safePath&&hash64(e.evidenceHash))try{
      const file=require('node:path').join(artifactRoot,e.evidencePath);
      const receipt=require('./bounded-evidence-json').readBoundedJsonEvidence(file,{maxBytes:8*1024*1024});
      const actualHash=require('node:crypto').createHash('sha256').update(receipt.raw).digest('hex');
      const d=receipt.data;
      artifactVerified=actualHash===e.evidenceHash&&isRecord(d)&&
        d.conditionId===id&&d.runId===e.runId&&d.scope===e.scope&&d.entryPoint===e.entryPoint&&
        d.reportOnly===false&&d.execution?.exitCode===0;
    }catch{/* An absent, changed or unreadable original remains unknown. */}
    if(!artifactVerified)missing.push('verified-original-artifact');
    return missing.length?{conditionId:id,status:'not-traceable',missing}
      :{conditionId:id,status:'traceable-descriptive',runId:e.runId,
        evidenceHash:e.evidenceHash,scope:e.scope,entryPoint:e.entryPoint,artifactVerified:true};};
  const ids=declared||[...byId.keys()];
  const rows=ids.map(assess);
  const traceable=rows.filter(r=>r.status==='traceable-descriptive').length;
  return {schemaVersion:1,kind:'dtl-run-evidence-traceability',
    originalConditions:['80.p'],
    status:traceable?'descriptive-only':'unknown',
    denominator:declared?declared.length:null,
    completeness:declared?(traceable===declared.length&&declared.length>0
      ?'all-declared-traceable-descriptive':'incomplete'):'unknown-denominator-not-declared',
    traceable,notTraceable:rows.length-traceable,invalidEvidenceRows:invalid,
    undeclaredEvidence:declared?[...byId.keys()].filter(id=>!declared.includes(id)):[],
    rows,acceptanceRegistered:false,autoModified:false,canTrade:false,
    limitations:['可追溯投影不等于独立验收通过；本层核原件字节及运行身份绑定；来源真实性、真实执行及独立效果仍须原验收证据',
      '只有报告、无实际运行身份的条目恒not-traceable']};
}
module.exports = { remainingLedgerDiff, readLedgerProjection, LEDGER_FILES, projectRunEvidenceTraceability };
