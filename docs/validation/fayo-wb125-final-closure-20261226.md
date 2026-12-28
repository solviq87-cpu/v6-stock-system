# WB-125 · 实际开发与验收收口（非重复盘点说明）

**日期**：2026-12-26　**继承**：WB-124 全部有效成果（`82e68d5b`）　**交付批次**：`4623b9d1` → `9f8154b6` → 本批

## 一、本轮交付的是可用代码与实际输出，不是报告/契约/清单

| 交付 | 文件 | 真实输出 |
|---|---|---|
| 凤凰 42 条契约真实数据回包运行时 | `V6_BO/src/core/phoenix-backend-runtime.cjs`、`scripts/phoenix-backend-runtime-runner.cjs` | 42 条逐条真实回包（六条信封契约）、9 项已指派路由实际输出、13 项待裁决核定并实现、21 项待真实回包按原编号去重取真实证据、10 项无源路由明确拒绝；凤凰前端 `backendContractList()` 142 字段联调 mismatches=0 |
| 盘中 8 项缺陷修复运行时 | `V6_BO/src/core/intraday-quote-runtime.cjs`、`scripts/intraday-quote-runtime-runner.cjs` | 50 行真实重放：主源缺价 48、真实超时 2、重试 100、备用源补采 50、净救回 50、未恢复 0；真实 5 分钟涨速 -0.18315%；真实盘后重复采样 50 根按值去重保留 10 根 |
| 可复现输入档案 | `fayo-wb125-real-minute-input-20261225.json` | 484 根交易时段分钟行情（含原始响应 SHA256、与新浪日线开收盘逐值一致）、盘后重复采样 |
| 证据 | `fayo-wb125-phoenix-backend-runtime-20261226.json`、`fayo-wb125-intraday-runtime-20261226.json` | 运行时真实执行落盘，含全部回包、联调行、重放逐行 timeline |
| 测试 | 3 个新测试文件 | 批次 A 7/7/0、批次 B 8/8/0、批次 C（见下）；组合近两批 29/29/0；`npm run check` failures=[]、`git diff --check`=0 |

## 二、逐项裁定与登记

- **174 项已有成果不重复开发**，按各自原始条件逐项提交阿音技术签收裁定：`fayo-wb125-arbiter-ruling-submission-20261226.json`（含每项验收对象、原范围依据、proofs、证据核验结果）。
- **4 项正式签收登记**：`C16`、`RT013`、`RT015`、`REPORT12`（`fayo-wb125-formal-signoff-registration-20261226.md` / `.json`），登记状态 `formal-signoff-registration-submitted`，`formalSignoff=false`，零擅自签收。

## 三、剩余 106 项逐项更新

`fayo-wb125-per-item-remaining-update-20261226.json`：106 项逐号登记原验收、实际缺口、解除办法、建议责任与本轮真实进展。

- **18 项**从「待开发/待证据」推进到「已实现运行时 + 离线真实重放，待授权现场取证」：`R18, R20, EV09, EV10, EV12, C18, C19, FD017, FD116, FD225, FD182, FD191, FD200, FD209, FD229, R17, MD14, MD15`。
- 其余 **88 项**本轮无可自主解除的真实条件，如实保留。
- **真正剩余仍为 106 项**（23 C 缺口 + 33 D 依赖 + 8 盘中 + 42 外部）：零正式签收、零授权现场取证，不把离线重放冒充生产实时，不虚假减少剩余数。

## 四、仍保留的真实条件（不重复消耗积分）

真实交易时段与集合竞价 09:15–09:25 原始取证、未来观察期、外部授权/真机双端验收、交易所原生涨速与全名册合法实时报价、R17 真实带分事件、MD14/MD15 自然失败分页与主备独立性授权核实、13 项语义 carrier 的真实带值事件、21 项正式入口挂载取数、阿音裁定与凤凰九项评分正式化。

## 五、边界

零新增费用、不合并 dev、不部署、不实发、不实盘、不擅自正式签收、不改唯一台账与六类分母、不放宽验收标准、不重复开发、不覆盖历史证据；`server.js` 未改、零新增 HTTP 路由；冻结接口未变（`diagnosticImplementationManifest` 456 / `43ee211c…b3e`，signal manifest complete/25 / `7c04181f…b11`，SEEDS=26）。
