# 12再下一波：muse-live mount 供给 executionSupply + 116 审计登记（2026-12-19）

> 边界：本地源 #1149，未推送、未合并、未部署、零新增费用。
> 116 与 326 交集 0，**转完整仍 0/326、剩余 326，正式
> 签收 453/1229 新增 0**。partial ≠ 转完整/签收，
> acceptance 恒 not-formally-accepted。

## 结论先行

上一波中央待办已落地：`muse-live.html` mount 现供给
`executionSupply`（逐池分母 + supplyById），刷新全部后
自动调用 `auditP1aRealPayloads` 以页面已取回包逐项审计
并在页面登记展示（汇总 + 116 逐项表 + 分母来源/冲突/
供数需求），也可手动重跑。真实公开值（2026-12-18）
实测：提取器 116/116、missing 103 / partial 7 /
rejected 6、realPayloadVerified **7**（POOL01、POOL02、
POOL10、POOL11、FN003、FN009、FN010）、未验 109，
不虚报满 116。

## 改动

1. **新模块 `muse-p1a-live-supply.mjs`**
   `deriveP1aLiveSupply(fetchedByRoute, {tradeDay})`：
   只翻译页面已取回包已有扫描全集字段为逐池分母
   （value+day+source 逐项标注）。口径防假绿：
   - 分母只认 denominator/totalScanned/totalStocks/
     universeCount/scannedCount；total/count/totalSignals
     不是分母；roster 汇总非权威全名册不升格。
   - 每池只从自身来源取（路由池=自身路由回包、
     POOL01/10=state.dashboard、POOL19=
     ztReviewPoolMeta），matches 全集不扩散其余 21 池
     冒充逐池扫描真源。
   - 多字段不一致、串日、无日期、非法值、拒绝信封
     （判定真源 payloadRejection 实调用）整池不供并
     登记 conflicts。
   - supplyById：直供视图条目页面无生产者，空供 +
     directViewUnsupplied 登记，不拿路由回包改名冒充。
2. **`muse-live-entry.mjs`**：executionSupply 回调带
   `{sourceKind, stale}`，宿主据此来源隔离（向后兼容，
   旧回调忽略第二参不受影响）。
3. **`muse-live.html`**：
   - mount `executionSupply: (id, meta) => fetched 且
     非 stale ? deriveP1aLiveSupply(已取回包) : {}`——
     manual/injected 载荷不与 fetched 供数混拼（专项
     B3 实测：手动无分母 state 不被已取 5582 补齐）。
   - sec423 新增「P1-A116 真实回包逐项审计登记」区：
     刷新全部后自动 `runP1aAudit()`，按钮可手动重跑；
     只审页面已取回包（sourceKind=fetched，无回包
     empty 空审全 missing、verified 0）；展示审计行、
     verified 名单/未验数、分母供给逐池来源、供数
     冲突、missing 供数需求分类与字段高频、116 逐项
     表（编号/状态/真实已验/缺失字段/供数需求）。
   - 登记 `window.__FAYO_P1A_AUDIT__`（只含状态/计数/
     缺失与来源标注，不含回包值）；invalidateDerived
     同步清展示与登记，旧身份/跨日不残留。

## 验证

- 新增专项 `muse-12-live-supply-audit` **4/4**：分母
  自身来源/不扩散/冲突串日拒绝不供、真实公开值审计
  verified 名单、mount 来源隔离不混拼、页面接线守卫。
- 关联回归：本路 + extractor116 **8/8**；本路 +
  live-entry + live-formal-entry（假 DOM e2e，刷新自动
  审计真跑）**13/13**；architecture-convergence +
  326-group-d **19/19**。未跑全量（20 路并行同目录
  改动中，待中央攒批统一全量+CI）。

## 剩余 / 如实

- 直供视图条目 supplyById 生产者仍缺（页面无视图
  载荷生产），审计中如实 missing；声明路由 44 条中
  页面只取 state/池路由/matches，其余路由回包
  （lock/holdings/push-log/learn-status/reference-*
  等）未新增取数（权限/隐私面未扩），missing 登记。
- 未验：登录真实回包逐项、正式入口实测、真机双端、
  自然盘中、全量回归与 CI 终态、中央/主工程裁决。
  转完整 0、326 剩余 326、签收新增 0。
