# 05 再下一波：候选页同型角色/ctx 传参适配（2026-12-19）

## 范围与文件边界
- 只改候选页 `V6_BO/public/nova/muse-candidate.html` + 新增专项
  `V6_BO/test/muse-05-candidate-verify-ctx.test.mjs` + 本凭据。
- 不碰 10 号正式页 `muse-live.html`（其同型适配已由
  `muse-05-live-verify-ctx.test.mjs` 锁定），不改共享模块。
- 本地源 #1149，待中央统一攒批推送；未合并、未部署、零新增费用。

## 原缺陷（探针复现）
- `sessionRole` 未知（null）时候选页四处传 `'view'` 冒充查看者：
  `evidenceBoard`、逐卡 `verifyCardWithTier`/`evidenceDisplay`、
  本卡与 40 卡总览 `cardGapCentral`。后果：skipped 少报
  （view 口径 96 条 vs unknown 126 条，探针实测），未知角色
  形态证据计命中冒充 view。
- 逐卡/总览 ctx 未传 `now/tradeDay`：旧快照字段
  （snapshotDay/marketClock.day 串日）判 ok 冒充当日。

## 修复（与正式页同型）
- 逐卡：`verifyCtx = { role: sessionRole ?? 'unknown',
  now: ctxCard.now, tradeDay: ctxCard.tradeDay }`，供
  verify/evidence/本卡 cardGap 共用；tradeDay 只认 checkCtx
  可信锚点，null 时如实未判定不借自报日。
- 40 卡总览：`cardGapCentral(resolved.payload,
  { role: sessionRole ?? 'unknown', now: ctxAll.now,
  tradeDay: ctxAll.tradeDay })`。
- 判断依据区：`evidenceBoard(..., sessionRole ?? 'unknown')`。

## 保留口径（与正式页一致，登记不擅改）
- `apiGet` 探活守卫 `guardRole = sessionRole ?? 'view'`：未知
  角色仅以 view 最小口径探查看路由以发现服务端 sessionRole，
  编辑路由不发请求，服务端仍做真实身份校验；改 unknown 将
  全拒（含 /api/state）致身份永远无法发现。
- UI05 `runMarketPoolStockFlow` 与核心链 `role: sessionRole ??
  'view'`：与正式页保留口径一致，属核心链角色语义，待中央
  统一裁决，不在本批单页改动防双页口径分叉。
- 模拟链显式 `role: 'view'` 为标注模拟数据，不冒充真实身份。

## 验证
- 新增专项 2/2：静态传参锁定 + 行为（unknown skipped >
  view、串日字段 stale=2/ok=0、未知角色形态零命中而 view
  对照计命中）。
- 关联合跑 18/18 pass：本专项 + 正式页 verify-ctx +
  candidate-overview-evidence + candidate-entry-d2d6 +
  candidate-gen-h345 + candidate-f1-401-deeplink。

## 如实口径
- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未验：真实登录回包逐卡、真机、盘中；候选页非正式入口，
  本批只消除未知角色冒充与旧快照假新鲜，不计业务完成。
