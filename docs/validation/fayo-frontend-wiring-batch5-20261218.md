# 绯曜FAYO 独立前端接线 · 第五批交接（#168）
- 同一独立分支 feat/muse-frontend-wiring-20261218、草稿 PR #1149；不合并 dev、不切生产、不发通知、不改共享底层、不改主工程活跃文件。
- 小范围集成检查：核 #1148 18:14 交接（head badd27a，正式签收 416/1229）。接口同步：GET /api/backtest/result 查看/编辑可读、POST /api/backtest 仅编辑禁前端自动调用；runId/pendingRunId/failedRunId 分列；inputQuality.scoreVersion 非实时信号。本批已把 /api/backtest/result 纳入只读路由（待确认路由 73→72），预览仅读结果显三类 runId，不触发回测。
- 主工程整改项处理（C06/FN014/FD019-025）：注册表 readField 改数组路径逐行绑定（rows[].date 等 17 路由 58 数组路径同类），保留 0 与 null、缺失 undefined、空数组 []；预览 K 线防串股：复用 client.js createLatestReadGuard（若存在）+ generation 校验，切股/改输入/周期变更使旧响应失效，原码与周期一致才绘制，查询开始清旧表。
- 个股深化：K 线日/周/月周期切换（本地聚合 OHLCV，量额任一缺失显 null 不造数，无效行计数）、最近查询历史（本地 8 只快捷）、策略命中原因（/api/v6/matches 按代码过滤，无命中如实显）。
- 展示区：Radar（/api/opportunity-radar/receiver）、复盘（/api/decision-center/pick-review、/api/backtest/result）、持仓风险（/api/holdings）已有只读绑定；模拟盘只读契约待后台确认，state=missing 如实显示。
- 新增 muse-wiring-stock.mjs 与专项测试；更新 registry/cards/preview 与 cards 测试计数。
- 专项测试：node --test 五个 muse-wiring 测试文件 → 24/24 通过；预览脚本语法检查通过。未跑全量（归主工程）。
- API 消耗：gpt-5.6-sol 2 次共 7,511 tokens（首调 3,754 空返回弃用，次调 3,757 收录），产出经 Muse 审查修正三处缺陷（YYYYMMDD 日期解析、命中原因保留代码、缺失与空数组区分）后收录；未用 terra/luna。
- 待后台：剩余 72 条待确认路由、模拟盘只读契约、13 池来源、十四条件/36 规则逐项契约。本批不宣称单卡正式签收。
