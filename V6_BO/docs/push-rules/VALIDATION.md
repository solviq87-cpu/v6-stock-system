# 规则 2026-11-30.2 验证回执

本次从正式完整工程 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` 恢复并重新运行；不复用旧 `.1` 的测试数字。Node v24.22.3，完整回归采用 TZ=Asia/Shanghai 和已有 scikit-learn 1.8.0 解释器。

## 实际结果

| 项目 | 总数 | 通过 | 失败 | 条件跳过 |
|---|---:|---:|---:|---:|
| 修改前原报价/证据测试 | 24 | 24 | 0 | 0 |
| 新规则 scope | 145 | 145 | 0 | 0 |
| 新规则 contract | 36 | 36 | 0 | 0 |
| 新规则 boundaries | 27 | 27 | 0 | 0 |
| 新规则 content-safety | 20 | 20 | 0 | 0 |
| **新规则四专项合计** | **228** | **228** | **0** | **0** |
| 完整输入/输出样例 | 24 | 24 | 0 | 0 |
| **完整原生回归** | **9891** | **9887** | **0** | **4** |

原 `npm run check`、`node tests/full-server-isolated-smoke.js` 均退出码 0。真实隔离服务验证了原生入口、版本、业务路由、恢复资产、404、实际鉴权拒绝及合成账户登录；临时副本清理，源目录数据清单不变，出站受隔离守卫阻断。本轮没有实际通知、券商操作、部署或生产账户读取。

四专项 228 项包含在完整回归中，不能重复相加。4 个条件跳过分别为原 PowerShell 实机包装器、五类模型研究比较的可选环境、未安装的 LightGBM、XGBoost；均不计为通过。全量脚本的原 TAP 完整性校验通过。

## 命令

在 V6_BO 目录：

```bash
node --test --test-reporter=tap tests/recommendation-evidence-review.test.js tests/quote-observation-view.test.js

node --test --test-reporter=tap \
  tests/push-rules-scope.test.js \
  tests/push-rules-contract.test.js \
  tests/push-rules-boundaries.test.js \
  tests/push-rules-content-safety.test.js

node docs/push-rules/run-examples.js
npm run check
node tests/full-server-isolated-smoke.js

TZ=Asia/Shanghai \
V6_MODEL_PYTHON=/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3 \
V6_TEST_CONCURRENCY=2 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 \
npm test
```

Python 路径为本次执行环境中的既有 ML 解释器，目标环境应使用其实际批准位置。本轮没有安装或更新项目依赖。时区为显式验证条件，不表示改动了原工程的跨时区日历实现。

## 两批逐项覆盖

全部 142 个 A/B/C 条目均核验：有效事实允许或禁止、缺失/未知条件不足、明确 false 的行为；不是仅检查 JSON 标题。A04 九项须同时成立，C 全局否决不依赖调用者请求 C 类。D01—D09、P0—P3 的证据与行为映射见 TRACEABILITY_V1.md。

D10/D11 仅验证输出明确交给接入方，未在本专项执行正式发送或持久化真实回执。单个断言数量、规则数量、模块数量与生产功能数量分别计数。

## 已复现并修复的缺口

1. 与当前风险提醒正文/用途绑定的明确独立拒绝曾被风险用途分支忽略：现明确阻断；没有参与审批的真实风险提醒仍可按已核实风险事实审核。
2. 将传闻从新闻摘要改成 risk_alert 后可能绕过来源性质检查：现来源性质覆盖全部用途，正式政策需正式依据；历史假设研究使用独立 sourceLabel。
3. 正文查询参数中嵌套的秘密 URL 曾在屏蔽普通 URL 时漏检：现作有深度上限的递归检查，正常嵌套新闻链接保持通过。
4. 恢复合同时补上 A06 修正阶段、A05.10/A08.09 确认恢复阶段及 A07 前三验证码用途的显式门禁，防止换标签跳过对应检查。

另有独立原反例复验 4/4 和内容安全原样例/对照 7/7，均调用实际函数且未更改文件；作为独立佐证，不加到原生测试分母。

本次内容安全初次执行曾误拒 `password: [REDACTED]` 正常占位符，已修复右方括号解析并保留对照。该初次失败不被描述为首次全绿。冻结后的 20 项内容测试及原诊断 8 项合跑 28/28；原诊断 8 项已包含在全量中。

## 精确证据与限制

[validation.json](validation.json) 保存冻结的源码/配置/测试 SHA-256、运行日志 SHA-256、实际结果与跳过项名称。交接包另含执行摘要和本轮新增测试原始 TAP，不包含真实凭据。最终提交号和包 SHA-256 由外层交付清单提供。

本地验证不能替代精确远端 CI、与另一专项的组合回归、真实数据与来源许可、批准时效/阈值、私密通道配置、网关及用户设备回执。原 `.1` 和早期接入候选的不可恢复状态保留在 CHANGELOG.md；没有将旧候选的测试结果迁移到此候选。
