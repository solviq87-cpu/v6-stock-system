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

- 交叉缺陷 `S4-ACC-002` / `PROD-P2-002`（账户线发现、产品线唯一修复 UI）：原 `operations.js:authority` 只读取不存在的 `costBasis/basis`，忽略权威剩余批次的 `lot.cost`，后台已有数值却显示 `—`。
- 原合同：`lot.cost` 是人民币元的剩余批次总成本，已经包含归属买入费；`lot.fee` 不再重复加。明确 0 成本有效。缺成本、非法小数/溢出、批次股数不符均保持未知，不用 `price*quantity` 估算；兼容已有明确聚合成本字段。
- 原生反例：`scripts/fayo-authority-cost-browser.cjs` 通过 `/api/research/order-account` 原提交/模拟撮合真实生成 100 股成本 1005 元和 100 股成本 1105 元。修复前原表 `000001 / 200 / — / 2`，成本断言失败；修复后两个视口均显示 2110 元，实际点击展开两批成本，保留代码前导零。
- 当前可卖：不采信 `pos.sellable` 跨日旧缓存；本批显示明确未知，后续接账户线的原 `reconcile` 只读日期化回执，不由前端重算 T+1。
- 定向：`tests/fayo-account-readout.test.mjs` 8/8；原 `fayo-operations-browser-check.js` 19 视图、38 窄屏布局及原断言通过。新增原生账户 UI 两端均无页面异常、UI 账户写操作 0、原 revision/事件数不变。全部为隔离模拟账户；真实交易 0、真实外发 0。
- 日志/截图：`next/product/account-readout.tap`、`authority-cost-{before,after}.log`、`authority-cost-browser.json`、`authority-lot-cost-{1440,390}.png`、`operations-browser.log`。
- 成本/回滚：无新依赖；增加可见行的只读批次求和，费用和账本仍由原服务控制。反向该批 `account-readout.mjs`/`operations.js` 改动即可，未迁移或改写账户。

## 第三批：J06 返回状态、K06 原通知身份、J03 次日名单与日期化可卖

- `PROD-P2-003`：原生雷达设置搜索 `600000`、最新排序及历史日期后，经原按钮进入回测并浏览器返回，搜索变为 `''`。原生浏览器反例失败后，`opportunity-radar.js` 就地复用原 `ctx.viewMemory` 保存筛选、排序、历史日和显示数量；不保存证据/价格，历史重新走授权接口读取，原注销会清空全部 view memory。原通知 `signal` 深链优先于普通页面记忆。
- `fayo-opportunity-visual-browser.cjs` 保留原五图、实际日 K 点击、首次发现冻结证据、评分及只读情景断言，追加两个视口真实导航往返、关注切换前后原候选根身份不变、精确 `symbol+signal+day` 冻结依据读取、错误 signal 无机会且不回退最新同股。fixture 没有原来源信号时使用真正写入原 journal 的 `stateEvidenceId`，不把候选 root hash 冒充冻结凭据。
- J03 复用原 `fayo-pick-review-browser.cjs`，保留原乱序、故障、权限和无写入断言，只补“后一交易日有另一代码的名单→切换日期→返回原日”验证。两端均保持原 freezeHash/reviewHash、同日上下同时触达仍先后未知、模拟净收益未知；保留原名单，不用当前名单替换。原三组日后跟踪/HTTP/档案测试 33/33。
- 日期化数量：原 `read` 后调用原 `reconcile` 只读消费者，仅当 account revision、快照/账户双指纹、当日中国交易日期、非未来核验时点和逐股数量合同全部一致才显示当前可卖、批次预留、未完成卖单、扣预留可用。旧服务/失败/错版本/跨日均显示未知，不沿用 `pos.sellable` 缓存；不新增交易权限。
- 该 UI 与账户线 `b2d714d5f824fb0ac978fcf65dd8f2101d7dc634` 在临时 detached 组合目录核验通过，仍需最终集成准确 SHA 重验。本产品分支未复制或重复提交账户线代码。
- 回执：`radar-return-before.log` 真实失败，`radar-return-after.log`、`radar-deeplink-focus.log` 两端通过；`opportunity-neighbours.tap` 25/25；`account-readout-dated.tap` 9/9；`authority-dated-combined.log` 原生两端通过；`operations-dated-browser.log` 原19视图/38窄布局通过；`frozen-next-day-browser.log` 原生两端通过；`frozen-next-day.tap` 33/33。`replay-boundaries.log` 的 320/390/1440 原图表、切股、时点、返回、离线清理、撤权与 30 次原档案读取通过。原进化工作台 `evolution.log` 双端原 HTTP+worker、布局、返回草稿、导出、角色隔离通过。
- 限制：全部为明确合成冻结证据及浏览器视口；真机、自然交易日、真实送达尚未验。未把工程回执视为独立收益认证或全系统签收。无新依赖；回滚对应本批前端/脚本提交，原档案和账本不回滚。
