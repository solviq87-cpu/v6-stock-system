# 05下一波：正式入口 verify/evidence 传参（10号遗留）

日期：2026-12-19。范围：本地源 #1149，未推送、未合并、未部署。

## 原缺陷（探针复现）

- `muse-live.html` 单卡/40卡总览以 `{ role: sessionRole ?? 'view' }`
  调 verifyCardWithTier / evidenceDisplay / cardGapCentral，未知角色
  冒充查看者：cardGapCentral 空载荷 skipped 总数 view 口径 96 条，
  unknown 口径 126 条，少报 30 条；C01 两条路由 unknown 应全
  skipped，view 口径误报 payload-missing。
- ctx 未传 now/tradeDay：C01 载荷 snapshotDay=20261218、
  marketClock.day=2026-12-18 在无 ctx 时两字段判 ok；带
  now/tradeDay=2026-12-19 应判 stale。
- 判断依据区 evidenceBoard 同样 `sessionRole ?? 'view'`，未知角色
  可看形态命中（view 白名单放行 matches），应 forbidden。

## 修复（仅 muse-live.html 传参面）

- 单卡：新增 `verifyCtx = { role: sessionRole ?? 'unknown',
  now: ctxCard.now, tradeDay: ctxCard.tradeDay }`，verify /
  evidence / cardGapCentral 本卡行共用同一 ctx。
- 40卡总览：cardGapCentral 传 `{ role: sessionRole ?? 'unknown',
  now: ctxAll.now, tradeDay: ctxAll.tradeDay }`。
- evidenceBoard 传 `sessionRole ?? 'unknown'`。
- tradeDay 只认 checkCtx() 的 trustedTradeDay 可信锚点；为 null
  时如实未判定，不借载荷自报日（沿既有口径）。
- 与 09 二级目录改动不冲突：本批改动在判断依据区（约931行）与
  逐卡/总览区（约1484–1551行），09 的 SECONDARY_DIRS 清单
  （约1686行）及侧栏/抽屉/搜索三处消费未触碰，回归断言守卫。

## 未在本批范围（如实登记）

- apiGet 守卫 `sessionRole ?? 'view'`（约554行）：未知角色以
  view 最小口径探 /api/state 的既有设计，服务端仍做真实身份
  校验，未改。
- 核心链 coreArgs `role: sessionRole ?? 'view'`（约1177行）：
  核心链以 role!=='edit' 判 skipped，view/unknown 结果同口径，
  未改，待中央统一裁决是否改 unknown 标注。
- 候选页 muse-candidate.html 有同型 `sessionRole ?? 'view'`
  传参（evidenceBoard/verify/evidence/cardGap），本批任务只修
  正式入口，候选页待中央同批处理，避免并行冲突。

## 验证

- 新增永久回归 `V6_BO/test/muse-05-live-verify-ctx.test.mjs`
  2 项：入口传参静态守卫（含 SECONDARY_DIRS 在位）+ 行为
  （unknown skipped > view、串日字段 stale、未知形态证据零行）。
- 关联合跑：本专项 + muse-live-formal-entry +
  muse-live-ui-restore + muse-326-module10-cards +
  muse-card-evidence-display，共 12/12 pass，fail/cancelled/
  skipped 0。

## 如实口径

转完整 0，326 还剩 326 项，签收 453/1229 新增 0。未验：真实
登录回包逐卡、真机、盘中。待中央统一攒批推送 #1149。
