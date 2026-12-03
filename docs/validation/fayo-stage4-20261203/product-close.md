# 第四阶段 J/K 产品线续接

基线：`51cea27f0ec77ebd28239fee3d8d07f5b7982c5c`。分支：`work/fayo-stage4-product-close-20261203`。本记录仅归属 J01—J08、K06/K07；不替代 120 项主矩阵或最终整机签收。

## 第一批：K07 通知历史原始时点

- 缺陷 `PROD-P2-001`：`push-log-readout.mjs:pushLogTimestamp` 将 `2026-02-30` 和 `24:00` 经 `Date.parse` 归一为另一日期，导致历史流水日期、发送时间和通道最近受理时间可被错误解释。原始记录不修改；展示现在将不能证明的民用日期/时间保留为未知。
- 真实消费者：`operations.js:pushHistory` → `projectPushLogReadout` / `projectChannelOverview`；接口 `/api/push-log?n=200`；原正式入口 `#/inbox/push`，PC `/`、手机布局 `/m`。
- 处理：限定显式时区的 ISO 日期、合法月日（含闰年）、小时/分/秒及偏移范围；保留合法数值时间、合法 0 分值和股票代码前导零；网关受理仍不等于设备收到。
- 反例：新增测试在修改前 22 通过、1 失败；修改后 Node 22.16.0 定向 23 通过、0 失败/取消/跳过/TODO。
- 原生 HTTP→原生页面：`scripts/fayo-product-close-browser.cjs` 使用原 `createFixture` 启动完整隔离后台，原生接口保留错误时间原值；查看角色接口仍拒绝返回私密流水（原接口错误合同 HTTP 200、`ok:false`）。两个浏览器视口 1440/390 均实际展开记录、按北京时间日期筛选并点击重新读取；每端至少 2 个完成的原生 GET、无页面异常、无整页横向溢出。未使用替代页面/伪成功响应。
- 原始日志与截图：`/workspace/fayo-resume-evidence/next/product/push-time-{before,after}.tap`、`product-browser.{log,json}`、`invalid-notification-time-{1440,390}.png`、`filtered-notification-history-{1440,390}.png`。私有数据未进入 Git。
- 成本：原生轻量校验，无依赖、无常驻服务、无外部网络请求；本批仅定向验证，静态容量及组合全量由集成线在最终 SHA 重新执行。
- 边界：隔离合成历史、浏览器视口，实际手机与真实送达均未验；外发 **0 条**。本项仅完成通知时点缺陷的代码与双宽度回归，不宣布 K07 用户价值统计或其他九项完整验收。
- 回滚：反向本批 `push-log-readout.mjs` 修改；原历史档案与通道配置未改变。

## 继续事项

核验 J01—J08 与 K06 已有原生雷达、不可变信号、次日结果、五图、字段差异、关注隔离、跨日期与返回状态、研究导出消费者；每项补实际证据和限制。账户线确认的权威持仓批次成本原有数据不展示问题由本产品线独占修复相邻 UI，账户规则仍由账户线维护。

## 第二批：J08 权威账户已有成本的实际展示

- 交叉缺陷 `PROD-P2-002`（账户线发现、产品线唯一修复）：原 `operations.js:authority` 只读取不存在的 `costBasis/basis`，忽略权威剩余批次的 `lot.cost`，后台已有数值却显示 `—`。
- 原合同：`lot.cost` 是人民币元的剩余批次总成本，已经包含归属买入费；`lot.fee` 不再重复加。明确 0 成本有效。缺成本、非法小数/溢出、批次股数不符均保持未知，不用 `price*quantity` 估算；兼容已有明确聚合成本字段。
- 原生反例：`scripts/fayo-authority-cost-browser.cjs` 通过 `/api/research/order-account` 原提交/模拟撮合真实生成 100 股成本 1005 元和 100 股成本 1105 元。修复前原表 `000001 / 200 / — / 2`，成本断言失败；修复后两个视口均显示 2110 元，实际点击展开两批成本，保留代码前导零。
- 当前可卖：不采信 `pos.sellable` 跨日旧缓存；本批显示明确未知，后续接账户线的原 `reconcile` 只读日期化回执，不由前端重算 T+1。
- 定向：`tests/fayo-account-readout.test.mjs` 8/8；原 `fayo-operations-browser-check.js` 19 视图、38 窄屏布局及原断言通过。新增原生账户 UI 两端均无页面异常、UI 账户写操作 0、原 revision/事件数不变。全部为隔离模拟账户；真实交易 0、真实外发 0。
- 日志/截图：`next/product/account-readout.tap`、`authority-cost-{before,after}.log`、`authority-cost-browser.json`、`authority-lot-cost-{1440,390}.png`、`operations-browser.log`。
- 成本/回滚：无新依赖；增加可见行的只读批次求和，费用和账本仍由原服务控制。反向该批 `account-readout.mjs`/`operations.js` 改动即可，未迁移或改写账户。
