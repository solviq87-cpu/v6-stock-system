// Present only the bounded original archive summary, never account reports.
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=2000?x:null;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null;
const instant=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const authority=x=>object(x)&&x.researchOnly===true&&x.canTrade===false&&x.canNotify===false&&x.productionWeightsChanged===false&&
 ['accountMutated','rankingAuthorized','autoPromotion','verifiedLive'].every(k=>!Object.hasOwn(x,k)||x[k]===false);
const states={
 'registered-no-terminal-evidence':'仅见登记',
 'archived-result-not-recomputed':'已归档，未认证',
 'failed-stop-and-review':'失败，待复核',
 'invalid-registration-identity':'登记身份待核验',
 'ambiguous-experiment-identity':'实验身份冲突',
 'registration-scope-unknown':'原证券范围未知',
 'contradictory-research-authority':'研究权限声明冲突',
 'conflicting-terminal-evidence':'完成与失败记录冲突',
 'stored-result-unavailable-or-contradictory':'原报告待核验'
};
export function projectNativeExperimentSummary(input,asOf){
 const unavailable={status:'unavailable',asOf:null,total:null,offset:null,limit:null,rows:[],hasMore:null,canPage:false,
  orphanTerminalCount:null,unsupportedRecordCount:null,unresolvedScopeCount:null,requestedSymbol:null};
 if(!authority(input)||input.schemaVersion!==1||input.mode!=='native-experiment-history-readonly'||
  input.historicalOnly!==true||input.rankingAuthorized!==false||input.autoPromotion!==false||input.verifiedLive!==false||
  !instant(asOf)||input.asOf!==asOf||count(input.total)===null||count(input.offset)===null||
  !Number.isSafeInteger(input.limit)||input.limit<1||input.limit>50||!Array.isArray(input.rows)||input.rows.length>input.limit||
  input.rows.length&&input.offset+input.rows.length>input.total||
  input.requestedSymbol!==null&&!(typeof input.requestedSymbol==='string'&&/^\d{6}$/.test(input.requestedSymbol)))return unavailable;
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
 const unresolved=[input.orphanTerminalCount,input.unsupportedRecordCount,input.unresolvedScopeCount].some(x=>count(x)!==null&&x>0);
 return {status:input.total?'observed':unresolved?'unresolved':'empty',asOf,total:input.total,offset:input.offset,limit:input.limit,rows,
  hasMore:input.offset+rows.length<input.total,canPage:input.pagingSupported===true&&input.limit===20,
  orphanTerminalCount:count(input.orphanTerminalCount),unsupportedRecordCount:count(input.unsupportedRecordCount),
  unresolvedScopeCount:count(input.unresolvedScopeCount),
  requestedSymbol:typeof input.requestedSymbol==='string'&&/^\d{6}$/.test(input.requestedSymbol)?input.requestedSymbol:null};
}
