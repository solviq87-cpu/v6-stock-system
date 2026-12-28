# 中央集成4：P1-B 回读两模块接 hub / server handler 注入点（2026-12-19）

范围：`muse-p1b-recon-health-readback`（31 条统一派发+双读）+
`muse-p1b-recon2`（双账首读+回读）。不推送、不合并、不部署。

## 接线前事实

- readback 31 条零源码 import（仅自身测试）；hub 只有对账健康
  9 条直调 recalc，研究 21 + STR05 经 hub 恒 `undecided/wired:false`。
- recon2 零源码 import；双账回读无 hub 入口、无 server 路由。
- 原反例（实测）：readback 成功裁决（manifest `unverified`）直挂
  server GET 会被信封门判 `rejected` → 422 机器码，成功复算被
  误杀；漂移/冲突裁决详情同样被机器码吞掉。

## 本批改动（共享层）

1. hub `muse-integration-hub.mjs`：31 条统一经
   `dispatchReconHealth` 单入口派发，删除 hub 直调 9 条 recalc
   的双路判定（route 统一 `p1b-recon-health-readback`，附
   manifest 状态）；`INTEGRATION_WIRED` 增 `p1bReconHealth:31`、
   `p1bLedgerReconReadback:1`（旧 `p1bReconHealth9:9` 保留）。
   recon2 无 1229 编号不伪造编号，以命名入口
   `ledgerReconReadback(input)` 暴露（同 `runMarketPoolStockFlow`
   口径）并再导出两 handler 工厂。候选页经 `dispatchIntegrated`
   自动吃 31 条（未做浏览器实测）。
2. server `muse-server-handler.mjs`：`readHandlers` 新增裁决
   形态 `{handle, verdict:true}`——裁决词是服务端自有判定而非
   上游数据拒绝，只做结构信封校验+脱敏+模拟标记拒绝，
   `ok:true→200 / ok:false→422` 裁决体透传；条目单次捕获防
   getter 翻转；普通函数形态全信封门口径不变。
3. server 新增 `muse-server-recon.mjs` 注入工厂
   `createReconReadHandlers({loadRows, loadLedger, ledgerOpts})`：
   注册 `GET /api/research/recon-health-readback?id=` 与
   `GET /api/paper/ledger-recon-readback`；未注入一侧不注册
   （501 如实），类型错构造期抛错。
4. 权限真源 `muse-wiring-permissions.mjs`：两路由登记
   READ_ONLY + EDIT_ONLY（view 403 且导出零调用）。
5. 共享测试改：recalc 专项 hub route 期望随统一入口更新；
   p1b-dispatch-wiring 中 09.a 由「未接线」改为「已接线、
   空载荷 incomplete 不冒充」；新增
   `muse-central4-recon-wiring.test.mjs` 4 组（hub 31 全量、
   recon2 命名入口、server 端到端 200/403/501、裁决 422
   详情停显+普通形态不变+畸形裁决 502）。
6. `V6_BO/server/README.md` 补注入示例。

## 证据（本地，合成导出只验接线/裁决映射）

- 中央4+readback+recon2+recalc 专项：32/32 pass。
- 共享关联套件（server-auth/rt102/wiring-cards/p1b-dispatch/
  p2b-hub/p1a-integration/p3bc-dispatch/batch83/batch84×2/
  line04/semantics-mod0912）：184/184 pass，fail 0、cancelled 0。
- 原反例复跑：manifest unverified 成功复算经 server 回 200
  带 manifest 状态；样本漂移 422 带 `differences:['rows']`
  且无 computed；双账一分漂移 422 `amounts:null` 不泄金额/
  账户原文；view 两路由 403 且导出调用数 0。

## 三计数（分开，不混）

- 接线：P1-B 对账/健康 31/31 经 hub（新增 22），双账回读
  1 入口 + 2 条 server 裁决路由。
- 1229 分布：本批不转分布（待主工程裁决），不冒充。
- 正式签收：453/1229，本批新增 0。

## 未验 / 剩余

- 真实全集样本导出+manifest、真实双账导出、正式入口集成、
  盘中实收、真机双端、飞书实发均未验；acceptance 恒
  `not-formally-accepted`。
- 全量测试未在本批单跑（攒批统一跑口径），仅上列专项+关联。
