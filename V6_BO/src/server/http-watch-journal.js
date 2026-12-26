'use strict';
// User ruling 2026-12-25 item 4=A: persist the HTTP-side watch journal in the
// SAME private volume used by the original user settings authority. No client
// payload can choose a path; opt-in is server-side only. Same strict gate and
// same read-only receipt as the original offline eight-point-closure CLI.
const crypto=require('node:crypto'),path=require('node:path');
const {userSettingsFile}=require('./settings-paths');
const {readWatchJournal,commitWatchJournal}=require('../core/research-watch-journal');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const FORBIDDEN_CLIENT_KEYS=['watchJournal','watchStateFile','privateRoot','watchStatePath',
 'V6_USER_SETTINGS_DIR','holdingWatchFile','token','apiKey','password','brokerAccount'];
function privateWatchJournalFile(env=process.env){
 if(env.V6_USER_SETTINGS_DIR===undefined)return null;
 // Reuse the original authority's absolute/private/non-public/non-symlink checks.
 const settings=userSettingsFile('', 'config.json', env);
 return path.join(path.dirname(settings),'research-watch-journal.json');
}
function assertCleanPayload(payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('研究输入必须是对象');
 for(const key of FORBIDDEN_CLIENT_KEYS)if(Object.hasOwn(payload,key))
  throw Error('HTTP 研究不接受客户端私有路径或凭据字段');
}
function watchJournalOptions(payload,env=process.env){
 assertCleanPayload(payload);
 const file=privateWatchJournalFile(env);
 if(!file)return {};
 const previous=readWatchJournal(file);
 return {previousWatchStates:previous?.states||[]};
}
function journalCommitGate(flow,payload){
 return payload?.history?.source==='imported'&&!!payload.history.provider&&
  !!payload.history.datasetId&&flow?.asOf===payload.history.asOf&&
  flow.dimensions?.testing?.marketDataReviewReady===true&&
  flow.dimensions?.testing?.accountReconciled===true&&
  flow.dimensions?.stock?.status==='historical-research-only';
}
/** Commit only after a complete original run; return the read-only receipt. */
function commitHttpWatchJournal(payload,flow,env=process.env){
 const file=privateWatchJournalFile(env);
 if(!file||!journalCommitGate(flow,payload))return null;
 const previous=readWatchJournal(file);
 const saved=commitWatchJournal(file,{date:flow.asOf,
  inputFingerprint:hash(payload),states:flow.dimensions.stock.watchStates,
  expectedDigest:previous?.digest??null});
 return {journal:{status:saved.reused?'same-day-reused':'local-private-saved',
   revision:saved.revision,date:saved.date,digest:saved.digest,
   sourceVerifiedExternally:false,canNotify:false},states:saved.states};
}
module.exports={privateWatchJournalFile,watchJournalOptions,commitHttpWatchJournal,
 journalCommitGate,assertCleanPayload};
