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
