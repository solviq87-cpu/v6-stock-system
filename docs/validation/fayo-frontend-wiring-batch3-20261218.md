# 绯曜FAYO 独立前端接线 · 第三批交接（#168）
- 前置：第二批整改版已推送 e08e18f（用户同意），更新草稿 PR #1149；本批在同一独立分支继续，不合并 dev、不切生产、不发通知、不改共享底层。
- 文件边界：新增 V6_BO/public/nova/muse-wiring-cards.mjs、V6_BO/test/muse-wiring-cards.test.mjs、本文件，更新我方 muse-wiring-preview.html；不改 muse-live.js/html、market.js、operations.js、src/server/**、策略底层。
- 完成（已有接口卡片实际接线）：只读白名单 23 条已确认字段契约路由（写/敏感路由如 test-push、lock/change/forgot/revoke、holdings/ops 不自动调用）；planCardQuery 参数校验（C05 搜索 q、C06 代码 6 位）与跳过原因；executeCardQuery 经现有 client 同源鉴权并行查询、逐路由状态判定、失败不造数据、接注册表字段表（缺失显 —）；extractRows 列表提取；预览页新增卡片接线区：选卡→查询→逐路由状态/字段表/列表行，点代码联动 K 线查询。
- 可接线卡 22 张：C01 C02 C03 C05 C06 C07 C08 C09 C11 C12 C13 C15 C16 C17 C18 C23 C24 C25 C33 C37 C38 C40（C03 七池路由全只读；部分卡仅已确认路由可查，其余路由显未调用原因）。验收编号对应 #168 C01–C40 前端接线范围，本批不宣称单卡正式签收，正式签收归主工程（当前 413/1229 为主工程签收）。
- 专项测试：node --test 三个 muse-wiring 测试文件 → 14/14 通过；预览脚本语法检查通过。未跑全量（归主工程）。
- API 消耗：gpt-5.6-sol 1 次 4,208 tokens（输入 714/输出 3,494），产出经 Muse 审查实测（bindable 22 卡、pending 73 条与注册表口径一致）后收录；未用 terra/luna。
- 待后台（统一清单交主工程批量处理，不等待）：73 条无字段契约路由逐条补方法/参数/字段/权限/单位/时点口径：
/api/auction-log
/api/auction-review
/api/backtest
/api/backtest/result
/api/close-review-evidence
/api/decision-center
/api/decision-center/account-summary
/api/decision-sector-context
/api/fast-stock-moves
/api/holdings/ops
/api/investment-assistant
/api/investment-assistant/history
/api/kline-marks
/api/learn-fused
/api/learn-status
/api/learnall-status
/api/lock/otp-delivery
/api/lock/trust
/api/lock/unlock
/api/mobile-digest
/api/opportunity-radar
/api/paper
/api/paper/execution-report
/api/paper/execution-score
/api/paper/ledger
/api/reference-indexes
/api/reference-strategy-research
/api/reference-strategy-stats
/api/release/command
/api/release/publish
/api/release/requests
/api/release/update
/api/research/adaptive-latest
/api/research/adaptive-market
/api/research/agent-status
/api/research/automatic-evidence
/api/research/cache-ledger
/api/research/cache-scan
/api/research/capabilities
/api/research/complete-run
/api/research/decision-pipeline
/api/research/deep
/api/research/disk-ledger
/api/research/disk-save
/api/research/disk-scan
/api/research/eastmoney-breadth
/api/research/history-refresh
/api/research/import-workbook
/api/research/learning-runtime
/api/research/news-evidence
/api/research/observe-stock
/api/research/order-account
/api/research/paper-account
/api/research/public-factors
/api/research/public-sectors
/api/research/sector-capture-relations
/api/research/shortline
/api/research/stock-memory
/api/research/stock-observation-status
/api/research/stock-observations
/api/research/strategy36
/api/research/strategy36/observe
/api/research/workspace
/api/review-detail
/api/risk-workbench
/api/risk-workbench/alerts
/api/settings/feishu
/api/signals/evidence
/api/source
/api/source-all
/api/stock-news-risk
/api/strategy/dashboard
/api/system/readiness
- 下一批规划：写操作卡（持仓/推送偏好/设备授权等）在主工程确认方法与权限契约后逐卡接线并加二次确认；Radar/复盘/模拟盘待只读接口契约补齐后批量绑定；双端实机与真实盘中联验归主工程集成验收。
