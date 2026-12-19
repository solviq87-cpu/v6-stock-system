// 中央集成4：P1-B 回读裁决的 server handler 注入点。
// 把 muse-p1b-recon-health-readback（31 条样本双读）与
// muse-p1b-recon2（双账首读+回读）注册为 createServerHandler 的
// readHandlers 裁决形态条目；真实导出由主工程注入，本层不读
// 生产库、不造样本/账本、不监听端口。
//
// 路由（权限真源 muse-wiring-permissions 已登记 edit-only）：
//   GET /api/research/recon-health-readback?id=<31条编号>
//   GET /api/paper/ledger-recon-readback
// 未注入对应导出时不注册该路由，handler 如实 501；view 角色 403
// 且导出函数零调用（权限判定在 handler 调用之前）。
// 裁决 ok:true→200，ok:false→422 带裁决详情（漂移组件/停显
// amounts:null/manifest 状态），acceptance 恒 not-formally-accepted。
import { createReconHealthReadbackHandler }
  from '../public/nova/muse-p1b-recon-health-readback.mjs';
import { createLedgerReconReadbackHandler }
  from '../public/nova/muse-p1b-recon2.mjs';
import { validateThresholdOptsShape }
  from '../public/nova/muse-p1b-threshold-contract.mjs';
// 导出方签发严格 manifest 与注入点同处暴露：loadRows 返回
// {rows,manifest:buildSampleManifest(rows,meta).manifest} 即走
// 三指纹分母契约核对（见 muse-p1b-recon-health-readback）。
export { buildSampleManifest, buildSampleExport }
  from '../public/nova/muse-p1b-manifest.mjs';
// 阈值配置契约的必填表/结构校验与注入点同处暴露：集成方据
// THRESHOLD_REQUIREMENTS 备齐每编号必填阈值（正式值由主工程定，
// 本层不自定），thresholdOpts 结构错构造期抛错。
export { THRESHOLD_REQUIREMENTS, validateThresholdOptsShape }
  from '../public/nova/muse-p1b-threshold-contract.mjs';

export const RECON_HEALTH_READBACK_ROUTE =
  '/api/research/recon-health-readback';
export const LEDGER_RECON_READBACK_ROUTE =
  '/api/paper/ledger-recon-readback';

// loadRows(id,query,phase) / loadLedger(side,phase,query) 为主工程
// 真实导出（可用同处导出的 buildSampleExport(rows,meta) 组装
// {rows,manifest}，行集不干净拒绝组装）；ledgerOpts 透传 recon2
// （expected/claimed/maxAgeMs/now，新鲜度阈值不自定）；
// manifestOpts 为集成方可信注入，透传严格 manifest 分母契约
// （requireStrictManifest/expected/previousManifest/maxAgeMs/now，
// 可信时钟不取导出自报）；thresholdOpts 为阈值配置契约注入
// （{requireThresholdConfig,configVersion,values,byId}，生效阈值
// 覆盖导出 ctx 自报，缺失/越域 fail-closed，正式值不自定）。
// loadRows/loadLedger 至少注入其一，类型/结构错构造期抛错。
export function createReconReadHandlers(rawOpts = {}) {
  const { loadRows, loadLedger,
  ledgerOpts = {}, manifestOpts, thresholdOpts } = rawOpts ?? {};
  if (!ledgerOpts || typeof ledgerOpts !== 'object' ||
      Array.isArray(ledgerOpts))
    throw new Error('server-recon: ledgerOpts 须为对象');
  if (loadRows == null && loadLedger == null)
    throw new Error('server-recon: 必须至少注入 loadRows 或 loadLedger 真实导出函数');
  if (manifestOpts !== undefined &&
      (!manifestOpts || typeof manifestOpts !== 'object' ||
       Array.isArray(manifestOpts)))
    throw new Error('server-recon: manifestOpts 须为对象');
  const thresholdErrors = validateThresholdOptsShape(thresholdOpts);
  if (thresholdErrors.length)
    throw new Error('server-recon: thresholdOpts 不合规:' +
      thresholdErrors.join(';'));
  const handlers = {};
  if (loadRows != null)
    handlers[RECON_HEALTH_READBACK_ROUTE] = {
      handle: createReconHealthReadbackHandler(loadRows,
        { manifestOpts, thresholdOpts }),
      verdict: true };
  if (loadLedger != null)
    handlers[LEDGER_RECON_READBACK_ROUTE] = {
      handle: createLedgerReconReadbackHandler(loadLedger, ledgerOpts),
      verdict: true };
  return Object.freeze(handlers);
}
