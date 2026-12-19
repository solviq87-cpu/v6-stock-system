# F1 候选页 401 深链逐段适配（2026-12-19）

- 来源：独立审查 A 分支 `review/fayo-1149-independent-audit-20261219`
  @ `44385e0858f4f8cfafe70c564c28dd4af28994f6`，基线
  `ed6a923e9c00a7f30fa313dea23fc9da5246e68d`；报告 frontend.md F1 行
  （C01/C06/C13、UI05、SYS25、STATE07）。
- 目标：本地源（草稿 PR #1149），未推送、未合并 dev、未部署、
  零新增费用。只逐段适配 F1，不整页/整分支覆盖本地较新双入口；
  F2/F3/F5/F6 候选页子段不在本批范围，未移植。
- 方法：取 A 版与基线版 `muse-candidate.html` 逐 hunk 比对，
  只挑 F1 段（401 深链/初始化复活/角色失效）适配到本地现版，
  本地较新改动（clearAll 强清、双入口、423/逐卡）保留。

## 适配段（`V6_BO/public/nova/muse-candidate.html`）

1. 连接层：仅 http(s) origin 才启用主工程 `createClient`
   （假 DOM/file 环境不误启）。
2. `apiGet` 记录请求身份代际；401 仅当身份未变才 `clearAll`，
   旧身份迟到 401 不清新身份。本地无 `client.js` 无法核
   `timeoutMs` 形参，保留既有 Promise.race 10 秒超时
   （与 A 段差异如实登记，宿主 client 自身超时/401 处理仍在）。
3. 新增 `clearSearchResults`/`clearStockResults`：失效搜索代次、
   清个股/K线证据与步骤。
4. `loadMarket`：角色/交易日变化清搜索与个股证据；市场失败清
   `loadedDayShanghai`、清注入、清搜索/个股（401 时 clearAll
   已递增 market 代际，失败分支不覆盖授权失效提示）。
5. `refreshAll`：开始刷新即清上一轮搜索/个股/池/市场结果与旧
   角色（等待期不展示旧身份证据），`selectedCode` 保留最新
   选择；market 代际变化（401）直接返回保留失效提示；市场
   失败不再取个股；成功后恢复 globalMeta 并按最新选择取数。
6. 初始化：先解析 hash 记录 pool/code 选择再刷新，删除初始化
   末尾复活 hash 代码另发 analyze/kline 的旧尾段。

## 验证

- 新增永久回归 `V6_BO/test/muse-candidate-f1-401-deeplink.test.mjs`
  2 条（假 DOM + fetch 桩，合成回包不计签收）：
  带 `#code=600000` 打开且 `/api/state` 401 时仅一次 state
  请求、代码框清空、401/身份失效提示保留；深链成功时刷新后
  analyze/kline 各一次且在 state 之后。
- 关联回归 candidate-entry-d2d6 / candidate-overview-evidence /
  candidate-gen-h345 合计 **14/14 pass**。

## 如实口径

- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未验：真实浏览器/真机 390px、真实登录 401、宿主 client
  timeoutMs 形参、F2/F3/F5/F6 候选页子段（待另批逐段适配）。
- 待中央统一攒批推送 #1149。
