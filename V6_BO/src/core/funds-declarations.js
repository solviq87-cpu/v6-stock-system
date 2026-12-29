'use strict';
// Omitted legacy flags remain unknown. Explicit malformed declarations must
// neither grant use nor disappear when their observation is projected.
const invalidBooleanFlags=(row,flags)=>flags.some(flag=>row?.[flag]!==undefined&&typeof row[flag]!=='boolean');
const delayLabel=value=>typeof value==='string'&&/(?:^|[-_:/\.\s])(?:delay|delayed)(?:$|[-_:/\.\s])/i.test(value.trim());
const explicitlyOfflineLabel=value=>typeof value==='string'&&/(?:^|[-_:/.\s])(?:demo|paper|backtest|replay(?:ed)?|cached|cache-only)(?:$|[-_:/.\s])/i.test(value);
// Validate supplier declarations before an adapter discards the original flags.
// Clock and amount checks remain specific to each authorised use.
function fundsSourceDeclarations(row,source){
 // An explicitly withdrawn/invalidated funds record is not a supplier
 // estimate, including the receipt-only monitor path. Price-only conflict
 // and status aliases remain separate from the independent funds stream.
 const invalidationFlags=['retracted','withdrawn','revoked','invalidated','superseded','expired',
  'fundsRetracted','fundsWithdrawn','fundsRevoked','fundsInvalidated','fundsSuperseded','fundsExpired'];
 const invalidated=invalidBooleanFlags(row,invalidationFlags)||invalidationFlags.some(k=>row?.[k]===true)||
  ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','fundsRetractedAt','fundsWithdrawnAt','fundsRevokedAt','fundsInvalidatedAt','fundsSupersededAt','fundsExpiredAt'].some(k=>row?.[k]!=null)||
  ['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|simulat(?:ed|ion)|synthetic|mock|fixture)$/i.test(row[k].trim()));
 // Provider-declared stale/unknown/future data cannot be revived by a fresh receipt.
 const declaredStale=[source,row?.fundsMode,row?.fundsEvidenceStatus,row?.fundsStatus,row?.fundsFreshness].some(delayLabel)||
  ['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:stale|historical|dated|not-realtime)$/i.test(row[k].trim()));
 const declaredUnknown=['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:unknown|future|unavailable|missing|invalid)$/i.test(row[k].trim()));
 const unsupportedSource=invalidBooleanFlags(row,['simulated','mock','fixture','synthetic','imported','fundsSynthetic'])||
  !!source&&(/simulat|mock|fixture|synthetic|(?:^|[-_:/\.\s])(?:test|import(?:ed)?|demo)(?:$|[-_:/\.\s])/i.test(source)||explicitlyOfflineLabel(source))||
  [row?.fundsMode,row?.fundsEvidenceStatus,row?.fundsStatus,row?.fundsFreshness].some(explicitlyOfflineLabel)||
  (row?.fundsMode!=null&&(typeof row.fundsMode!=='string'||/simulat|mock|fixture|synthetic|(?:^|[-_:/\.\s])(?:test|import(?:ed)?|demo)(?:$|[-_:/\.\s])/i.test(row.fundsMode)))||
  ['simulated','mock','fixture','synthetic','imported','fundsSynthetic'].some(k=>row?.[k]===true);
 return {invalidated,declaredStale,declaredUnknown,unsupportedSource};
}
module.exports={delayLabel,explicitlyOfflineLabel,invalidBooleanFlags,fundsSourceDeclarations};
