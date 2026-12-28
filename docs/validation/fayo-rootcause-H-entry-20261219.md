# 任务H 正式入口缺失公共问题（2026-12-19）

## 根因
转完整为 0 的公共依赖之一：本地源只有 `muse-candidate.html`，
`muse-live.html` 不存在（见 fayo-rootcause-zero-complete-20261219
根因3），40 卡真实回包 0/40 无正式入口承接；唯一派发真源与注入面
此前只挂候选页，主工程无正式入口文件可集成/服务。

## 本批改动（只改入口/html + 测试 + 本凭据，不推送）
- 新增 `V6_BO/public/nova/muse-live.html`：复用候选页同一单链，
  不重设计 UI。与 `muse-candidate.html` 仅文件头注释、`<title>`、
  `<h1>`、副标题入口标识不同；脚本/样式/元素 id 逐项一致，
  由 parity 测试守卫防双份漂移（候选页改动未同步正式入口即红；
  并行线改候选页后本批已重新同步一次）。
- 新增 `V6_BO/test/muse-live-formal-entry.test.mjs`（2 项：
  parity 静态 + 正式入口假 DOM e2e）。
- 未改 `muse-candidate.html`、`muse-live-entry.mjs` 及任何业务模块
  （候选页逐卡读注入、P2-A52 喂数适配、card-gap 合并出口为既有
  中央接线，本批只把同一单链挂到正式入口并实证真达）。

## 打通的公共依赖：10 项（本地挂载面）
1. **正式入口文件**：`/nova/muse-live.html` 本地源存在，主工程
   可按静态文件集成（此前不存在）。
2. **同一单链 parity**：正式入口与候选页脚本逐字节一致、样式与
   元素 id 一致，双端 viewport/底栏复用候选 UI，不重设计。
3. **唯一派发真源**：正式入口经 `createLiveEntryMount` +
   `liveEntry.dispatchLive` 派发，owner 唯一计数、影子不重复
   计数，无三派发直调（静态断言 + `verifyDispatchTruth().ok`）。
4. **真实回包注入面**：`window.__FAYO_LIVE_ENTRY__`
   inject/clear/snapshot 在正式入口暴露；注入即清旧 423/逐卡
   结果防串包，快照不回显回包值（live-entry 既有守卫）。
5. **来源解析统一**：423 逐项、单卡、40 卡总览共用
   `liveEntry.resolvePayload`：手动 > 注入 > 页面已取 > 空，
   手动标注非真实回包、不混表借注入补齐（e2e 实证）。
6. **判定真源门**：注入 stale（交易日不一致）423 降级 +
   40 卡总览封顶未判定；拒绝信封路由登记降级不报正常；
   role 只认服务端会话（view 会话手动自报 edit 判 rejected）。
7. **423 逐项注入喂数**：留空走注入，合成错名表 FD160 判
   invalid 且来源标「宿主注入真实回包」。
8. **单卡逐卡证据注入喂数**：C01 留空走注入，P2-A52 本卡结论
   + card-gap 判定/归属/下一步 + tier/证据缺口同页列示，
   喂数来源 injected。
9. **40 卡总览逐卡注入喂数**：留空走注入一次喂数，40 行逐卡
   （C01–C40）+ 证据 verdict/缺口 + card-gap 列；合成 5 路由表
   实测已喂复杂字段 13/52、逐卡分布 undetermined 19 /
   no-complex-fields 19 / invalid 2（合成口径，非真实回包）。
10. **主业务链同页真跑 + 清注入**：正式入口市场（view 会话桩）
    + 22 池派生真跑；刷新清注入后总览落页面已取（fetched），
    401/身份变化清注入与候选页同脚本（parity 覆盖）；
    client.js 优先、缺失同源 fetch 的连接层同链复用。

## 未打通（如实，不冒充）
- **主工程静态服务/部署与真实登录会话**：本源 `server/` 无静态
  文件承接，正式入口被服务、登录态、client.js 注入归主工程；
  本批未部署、未合并、未推送。
- **真实回包逐卡 0/40**：e2e 为合成回包只证接线真达，
  `responseVerified=0/40`、`success=false`、签收新增 0、
  acceptance 恒 not-formally-accepted。真实全表喂满复杂 52 需
  20 条喂数路由真实回包（离线合成整表 fed 52/52 已有专项，
  正式入口真实回包未验）。
- **roster 非权威**：code-name 名册只来自页面已取回包汇总，
  注入表不自证绑定；页面未取到行时绑定未核降级。
- **双份文件维护**：candidate/live 双份靠 parity 测试守卫，
  后续候选页改动必须同步正式入口；主工程集成时可抽共享壳，
  本批不做（避免打碎既有静态断言与并行改动）。
- 真机双端、自然盘中、飞书实发、写闭环、正式签收均未验。
  W1（正式入口挂载影响面）只打通本地挂载前提，不等于其
  影响条数转完整；转完整仍需真实回包 + 中央裁决。

## 验证
- `node --test V6_BO/test/muse-live-formal-entry.test.mjs` 2/2。
- 关联回归见本批汇报（live-entry / p2a52-card-feed）。
