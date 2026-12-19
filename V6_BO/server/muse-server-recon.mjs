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

export const RECON_HEALTH_READBACK_ROUTE =
  '/api/research/recon-health-readback';
export const LEDGER_RECON_READBACK_ROUTE =
  '/api/paper/ledger-recon-readback';

// loadRows(id,query,phase) / loadLedger(side,phase,query) 为主工程
// 真实导出；ledgerOpts 透传 recon2（expected/claimed/maxAgeMs/now，
// 新鲜度阈值不自定）。两者至少注入其一，类型错在构造期抛错，
// 不等到请求期才 500。
export function createReconReadHandlers({ loadRows, loadLedger,
  ledgerOpts = {} } = {}) {
  if (loadRows == null && loadLedger == null)
    throw new Error('server-recon: 必须至少注入 loadRows 或 loadLedger 真实导出函数');
  const handlers = {};
  if (loadRows != null)
    handlers[RECON_HEALTH_READBACK_ROUTE] = {
      handle: createReconHealthReadbackHandler(loadRows), verdict: true };
  if (loadLedger != null)
    handlers[LEDGER_RECON_READBACK_ROUTE] = {
      handle: createLedgerReconReadbackHandler(loadLedger, ledgerOpts),
      verdict: true };
  return Object.freeze(handlers);
}
