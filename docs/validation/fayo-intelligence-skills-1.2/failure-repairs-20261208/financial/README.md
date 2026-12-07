# 原 141：A12 / A21 / L18 已证失败修复证据

## 基线与范围

基线为 `67939da5313f03c91a70044294d6a92fc459a33a`，修复工作分支为 `work/fayo-141-financial-repair-20261208`。本目录承接已封存的原 141 全量验收，不重做全审，不修改原条目标准或共享总账。这里只修复 A12 / A21 的 typed 财务子记录撤回后仍被观察到、以及 L18 的完整候选和会商没有消费原财务风险两个已复现的问题。

先审查并复用旧未提交现场 `/workspace/scratch/33ed13d7c55d/fayo-141` 的 `decision-evidence.js`、`decision-center.js`、`command-selection-view.js` 和 `financial-selection-fixture.js` 成果，再补上原 reader 撤回处理、原候选风险展示和反例验证。页面改动前已读取 FAYO 设计技能；保留原页面结构，在现有候选卡内直接显示财务风险和缺证，详情折叠不隐藏风险。

## 修复行为

- 原 `buildFinancialHealthEvidence` 对 typed 披露、补充指标和估值先按同一记录身份及当时可得时间选择最新修订，再处理 `withdrawn` / `retracted` 等失效声明；失效记录显示未知，不复活同一记录的旧值。较早的 `asOf` 仍能读到当时有效的原值。原始归档字节保持不变。
- `createDecisionFinancialReader` 的原始归档核验链输出同一份完整财务健康证据，候选、风险因子、会商和原条件上下文共享其摘要与证据哈希。16 项原财务指标、4 类披露和 3 项估值的风险与缺证可追溯到同一证据。
- 原四规则财报分数保持原算法；满分也会同时展示原财务风险。新摘要不改生产权重、买卖计划、执行许可或推送许可。缺账户、不可交易和陈旧报价反例仍不能产生可执行候选。
- 原生桌面与移动候选卡展示风险、待核证据、报告期和资料取得时间；严格核对股票、交易日、计算时点以及候选/风险/会商摘要哈希，错配时不显示拼接摘要。

## 验证证据

| 证据 | 结果 | 覆盖 |
| --- | --- | --- |
| `baseline-counterexamples.tap.gz` | 原基线 3 项全部失败 | 披露撤回、指标/估值撤回、原 reader 到完整候选的风险缺失；先复现后修复；原始 TAP 无损压缩 |
| `initial-repair-targeted.tap` | 39/39 通过 | 新反例前三项及原市场安全、现金比率、决策证据测试 |
| `http-second.tap` | 5/5 通过 | 原归档、实际 HTTP/后台 worker、历史 `asOf`、公开/私有边界、门禁与 UI 绑定反例 |
| `related-native.tap` | 156/156 通过 | `related-test-files.json` 列出的 15 个原有相关测试文件 |
| `browser/financial-browser.json` | 2 个视口、4 个场景通过 | 1440 与 390，原页面初始风险和撤回后未知；实际原 HTTP/worker |

各测试批次有重叠，不能把通过数量相加当成独立用例总数。通过批次均无失败、取消、跳过和待办。最终源码的语法检查及 `git diff --check` 通过。

浏览器实际加载的 `decision-view.mjs` SHA-256 为 `8fb096f8fe32c8ffb83127433c043ce5a85db4a70da1931d16982505b81cc81d`。每个场景的横向页面溢出为 0；页面错误、控制台错误、外发请求和浏览器写请求均为空。原始归档字节一致。四张截图与报告一同保留；人工查看桌面初始风险和移动撤回后截图，确认风险、缺证和时间信息可读，未藏在折叠详情内。

保留中间失败，不覆盖历史：`http-first.tap` 是新增测试误把原公开投影当作整条接口应拒绝所致。检查原服务器后，将测试改为验证公开投影无私有候选计划、无已观察财务证据和原始身份；没有修改权限实现。`browser-launch-failure.json` 是当前环境 `/usr/bin/chromium` 指向缺失安装导致的启动失败。改用环境已有 `/tmp/chromium` 后完成全部浏览器场景，没有下载或安装浏览器。

## 复现入口

在 `V6_BO` 下运行：

```bash
node --test --test-reporter=tap tests/fayo-financial-selection-repair.test.js
V6_UI_BROWSER=/tmp/chromium V6_UI_QA_DIR=/absolute/path/to/output node scripts/fayo-financial-selection-browser-check.cjs
```

相关原测试的完整文件集合位于 `related-test-files.json`。浏览器路径为本环境现有可执行文件；其他环境使用自身已安装浏览器。新浏览器验证脚本尚未加入共享 CI 清单，由主线集成时统一处理。

## 结论边界

本证据证明这些已复现缺陷在隔离原链路中修复；测试资料是明确标记的 fixture，时间固定在 2026-11-25，不能作为真实供应商资料授权或生产财务内容真实性证明。未执行部署、交易、推送或生产写入，也未改共享台账的 141 计数。A12 / A21 / L18 是否满足各自完整原验收标准，需结合主线已有证据及准确集成源码的完整 CI 统一裁决；本目录不把单项修复自动提升为全部通过。

文件摘要、环境和结果记录在 `REPAIR_RECEIPT.json`。
