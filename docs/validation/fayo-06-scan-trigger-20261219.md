# 06再下一波：ScanExecutor 页面触发面（2026-12-19）

06 上一波遗留：ScanExecutor 执行器+适配已通，但正式入口只有核心链
点击时隐式后台开全市场轮，无显式触发面、无重点轮触发、状态只藏
wired 行。本批建触发面，未推送/未合并/未部署，只 #1149 本地源，
待中央统一攒批。

## 改动

- `muse-scan-core-bridge.mjs`
  - 新增 `normalizeScanRoster(input)` 名册协调契约：入参可为代码
    数组，或描述符 `{codes|roster, authoritative, provenance,
    source, label}`；只有 `authoritative===true` 且
    `provenance==='authoritative-roster'` 且 `source` 非空才认
    权威（同 p3bc21 权威名册口径），自报权威缺 provenance/来源
    一律降级非权威、label 强制带「非权威全名册」。
  - `startFullRound` 改吃描述符，snapshot/wired 暴露 roster
    {size,authoritative,provenance,source,label}。
  - 新增 `startFocusRound(codes,{anomalyReason})`：与全市场轮同
    调度器（异动优先插队/重点 5–10 秒节流由 MarketScheduler 定），
    在途重点轮不重复开、全市场在途不阻塞重点；分片经 onShard
    入库存并与执行器结果合并（并发 drain 抢派发行不丢）；
    lastFocus 进 snapshot/wired（应扫/实收/真刷新/同戳旧价/拒绝）。
    手动触发不给 anomalyReason，不冒充异动。
- `muse-live.html`（核心链区，冻结壳内只增不删）
  - 显式触发面：`btnScanFull` 触发全市场扫描轮（非权威名册）、
    `btnScanFocus` 触发重点扫描轮（选中股）、`outScan` 状态行
    （只认桥 snapshot/wiredLine，完成回调带 scan 代际，身份
    失效 clearAll 清状态行）。
  - 名册标注：页面已取回包 code-name 汇总，非权威全名册，不冒充
    5582 只；重点名单当前仅选中股，非持仓/自选全集；名册/重点
    名单为空未判定不触发；市场未判定（920 等）不发扫描。
  - 核心链点击隐式开轮同步刷新状态行。

## 与07权威名册协调（并行落地，已合并验证）

07 同波在触发面上接 `startAuthoritativeRound`：先分页取腾讯名册
（覆盖率/缺失原因随轮次登记，腾讯板块口径不冒充 5582 全市场），
完整时以 `{authoritative:true, provenance:'authoritative-roster',
source}` 描述符进本桥名册门，partial/失败回退页面名册并标注
非权威。两边契约一致，无第二套名册口径。

## 验证（假回包，不联网）

- 新增 `test/muse-06-scan-trigger.test.mjs` 4/4：自报权威降级/
  双齐认权威、重点轮真刷新+快照/wired+在途不重复、描述符入参
  非权威标注/权威不降级、正式入口触发面静态守卫。
- 关联：scan-core-bridge + 本批 7/7；live-formal-entry /
  live-ui-restore / architecture-convergence / market-scheduling
  32/32。旧静态断言随描述符/权威轮入参更新（非放宽，标注更严）。

## 未验（如实）

- 盘中未验：全市场 10 分钟连续两轮、异动插队 5–10 秒、15 秒
  未判定、腾讯名册分页真实覆盖，待下一交易日实测。
- 重点名单仅选中股：持仓/自选/异动名单真源未接，不冒充全集。
- 真机双端未验。326 转完整 0、还剩 326，签收新增 0，不虚报。
