// Present only the bounded original archive summary, never account reports.
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=2000?x:null;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null;
const instant=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const authority=x=>object(x)&&x.researchOnly===true&&x.canTrade===false&&x.canNotify===false&&x.productionWeightsChanged===false&&
 ['accountMutated','rankingAuthorized','autoPromotion','verifiedLive'].every(k=>!Object.hasOwn(x,k)||x[k]===false);
const states={
 'registered-no-terminal-evidence':'仅见登记',
 'paused-before-replay':'已暂停，尚未回放',
 'resumed-no-terminal-evidence':'已恢复，结果待核验',
 'archived-result-not-recomputed':'已归档，未认证',
 'failed-stop-and-review':'失败，待复核',
 'invalid-registration-identity':'登记身份待核验',
 'ambiguous-experiment-identity':'实验身份冲突',
 'registration-scope-unknown':'原证券范围未知',
 'contradictory-research-authority':'研究权限声明冲突',
 'conflicting-terminal-evidence':'完成与失败记录冲突',
 'conflicting-lifecycle-evidence':'暂停与恢复记录冲突',
 'stored-result-unavailable-or-contradictory':'原报告待核验'
};
export function projectNativeExperimentSummary(input,asOf){
 const unavailable={status:'unavailable',asOf:null,total:null,offset:null,limit:null,rows:[],hasMore:null,canPage:false,
  orphanTerminalCount:null,orphanLifecycleCount:null,unsupportedRecordCount:null,unresolvedScopeCount:null,requestedSymbol:null,storageAvailability:null};
 if(!authority(input)||input.schemaVersion!==1||input.mode!=='native-experiment-history-readonly'||
  input.historicalOnly!==true||input.rankingAuthorized!==false||input.autoPromotion!==false||input.verifiedLive!==false||
  !instant(asOf)||input.asOf!==asOf||count(input.total)===null||count(input.offset)===null||
  !Number.isSafeInteger(input.limit)||input.limit<1||input.limit>50||!Array.isArray(input.rows)||input.rows.length>input.limit||
  input.rows.length&&input.offset+input.rows.length>input.total||
  input.requestedSymbol!==null&&!(typeof input.requestedSymbol==='string'&&/^\d{6}$/.test(input.requestedSymbol)))return unavailable;
 // Distinguish a missing original journal from a verified empty one.
 // Reject incomplete pages and contradictory metadata before reading rows.
 if(input.rows.length!==Math.min(input.limit,Math.max(0,input.total-input.offset))||
  Object.hasOwn(input,'hasMore')&&input.hasMore!==(input.offset+input.rows.length<input.total))return unavailable;
 // Older archives predate pause/resume receipts. A supplied invalid count is
 // still unknown; only absence on the older protocol means no such evidence.
 const orphanLifecycleCount=Object.hasOwn(input,'orphanLifecycleCount')?count(input.orphanLifecycleCount):0;
 const issues=[input.orphanTerminalCount,input.unsupportedRecordCount,input.unresolvedScopeCount].map(count);issues.push(orphanLifecycleCount);
 if(Object.hasOwn(input,'storageAvailability')&&input.storageAvailability!=='verified'){
  return input.storageAvailability==='not-present'&&input.total===0&&issues.every(x=>x===0)?
   {...unavailable,storageAvailability:'not-present'}:unavailable;
 }
 const storageAvailability=input.storageAvailability==='verified'?'verified':null;
 // Legacy nonempty summaries and explicit orphan evidence remain readable.
 // An uncertified empty response is not proof of a verified empty journal.
 if(input.total===0&&storageAvailability===null&&!issues.some(x=>x!==null&&x>0))return unavailable;
 const rows=input.rows.map(row=>{
  const readable=authority(row)&&instant(row.recordedAt)&&row.recordedAt<=asOf;
  const status=readable&&Object.hasOwn(states,row.status)?row.status:'unknown-evidence-state';
  return {status,label:states[status]||'原记录待核验',
   experimentId:readable&&typeof row.experimentId==='string'&&/^\w[\w-]{0,47}$/.test(row.experimentId)?row.experimentId:null,
   recordedAt:readable?row.recordedAt:null,
   initialCash:readable&&typeof row.initialCash==='number'&&Number.isFinite(row.initialCash)&&row.initialCash>0&&row.initialCash<=1e15?row.initialCash:null,
   registrationId:readable?hash(row.registrationId):null,
   resultId:status==='archived-result-not-recomputed'?hash(row.resultId):null,
   programFingerprint:readable?hash(row.programFingerprint):null,
   completedCount:readable?count(row.terminalCounts?.completed):null,
   failedCount:readable?count(row.terminalCounts?.failed):null,
   reason:readable&&typeof row.reason==='string'?row.reason.slice(0,600):'原字段或研究权限无法核对'};
 });
 const unresolved=issues.some(x=>x===null||x>0);
 return {status:input.total?'observed':unresolved?'unresolved':'empty',asOf,storageAvailability,total:input.total,offset:input.offset,limit:input.limit,rows,
  hasMore:input.offset+rows.length<input.total,canPage:input.pagingSupported===true&&input.limit===20,
  orphanTerminalCount:count(input.orphanTerminalCount),orphanLifecycleCount,unsupportedRecordCount:count(input.unsupportedRecordCount),
  unresolvedScopeCount:count(input.unresolvedScopeCount),
  requestedSymbol:typeof input.requestedSymbol==='string'&&/^\d{6}$/.test(input.requestedSymbol)?input.requestedSymbol:null};
}
