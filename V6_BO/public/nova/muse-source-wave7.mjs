// Wave7 source registry: field/scenario complement, pending never primary.
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
export const WAVE7_SOURCES = [
  { id:'ths-kline-amount', field:'kline', scenario:'focus+bj-history', upstream:'ths', status:'pending', independent:true },
  { id:'ths-hot-reason', field:'theme-evidence', scenario:'evidence-only', upstream:'ths', status:'pending', independent:true },
  { id:'tencent-tick', field:'tick', scenario:'focus', upstream:'tencent', status:'pending', independent:false },
  { id:'full-snapshot-5580', field:'batch-quote', scenario:'market-10min', upstream:'public-channel', status:'pending', independent:false },
  { id:'tdx-official-postpack', field:'daily', scenario:'post-market', upstream:'tdx', status:'pending', independent:true },
  { id:'baidu-kline-ma', field:'kline-ma', scenario:'daily', upstream:'baidu', status:'pending', independent:true },
  { id:'tickdb-free', field:'depth-tick', scenario:'focus-check', upstream:'tickdb', status:'pending-key', independent:true },
  { id:'broker-skills', field:'mixed', scenario:'manual-entry', upstream:'broker', status:'pending-entry', independent:true },
];
export function wave7Primary(field){
  const c = WAVE7_SOURCES.filter(s=>s.field===field && s.status==='verified');
  return c.length ? c[0] : null; // pending never primary
}
export function wave7EvidenceGuard(item){
  if(!item || item.field!=='theme-evidence') return { usable:false, reason:'not-evidence' };
  const env={}; for(const k of ['ok','success','error']) if(k in item) env[k]=item[k];
  if(payloadRejection(env)) return { usable:false, reason:'envelope-rejected' };
  return { usable:true, asSignal:false, label:'theme-evidence-only' };
}
