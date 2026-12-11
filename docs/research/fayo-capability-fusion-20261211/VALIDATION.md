# 验证记录

日期：2026-12-11 UTC。源码基线 `2c9fdbb07a84915b387294cca44d5bb848c5f73e`。Node v24.22.3、Python 3.12.14；未安装依赖或第三方工具。检查仅为本目录离线工具/合同和交接增量，不覆盖全部业务。

| 命令 | 实际结果 | 范围 |
|---|---|---|
| `npm run context:resume` | 0 | 开始前实读干净dev与当前检查点，不代表联网状态 |
| `git ls-remote origin refs/heads/dev` | 0，准确基线与上同 | 编辑前、保存前核远端；活动#994及历史draft已查 |
| `python docs/research/fayo-capability-fusion-20261211/inventory.py` | 0 | 全部固定树blobs元数据；无私有数据或生产导入 |
| `python docs/research/fayo-capability-fusion-20261211/verify.py` | 0，5/5 | 全文件身份/引用引用目标/29合同/缺消费者语义/重建结果逐字节一致，见evidence/inventory-check.log |
| `node --test docs/research/fayo-capability-fusion-20261211/reuse-check.cjs` | 0，3/3 | 合成输入组合复用血缘、候选解释、日报和六联动；见evidence/reuse-check.tap |
| `node --test V6_BO/tests/resume-context.test.js` | 0，5/5 | 交接检查点3896字符，原4000门禁不改；见evidence/context-check.tap |
| `python -m py_compile .../inventory.py .../verify.py` / `node --check .../reuse-check.cjs` | 0 | 新工具语法 |
| `git diff --check` | 0 | 差异空白核验 |
| `fayo.market_diagnostics({})` | ok=true，2026-12-11T03:03:30.977Z | 只读生产落盘元数据；摘要见evidence/production-observation.json，非实时API/运行版本/全链验收 |

首次Node检查因研究工具require相对路径多一级失败，日志 `evidence/reuse-first-failure.tap` 保留；修正工具路径后3/3。首次Python检查有stdout句柄未关闭ResourceWarning，已关闭管道后重跑5/5无警告。续接测试首次误用根tests路径返回文件不存在，改用原有V6_BO/tests后5/5；未改原测试与断言。

未运行：完整npm test、原生产服务启动、浏览器、真实通知、收益验证、私人归档解压、数据恢复和部署。本轮不修改生产代码/运行依赖/UI，未将这些旧套件冒称已执行。已有#985/#992/#993及研究质量历史有效证据按原范围继承，不能替代新正式接入验收。PR精确CI回执需另核，当前未合并/未部署/未实际业务验收。

未完成的关键证据：每个内部能力的语义清点、真实动态数据消费者、各联动实际价值、全市场数据完整度、原资金、成熟四类样本/五期限、正式通知实际收件及完整恢复。0候选、499条pushlog、8份卡片入口都不是这些证据的替身。状态只更新本线，跨线修复与生产接入留原owner。


收口增量：旧准确8146211的隔离篡改反例5/5仍通过，说明原MANIFEST未消费（evidence/closeout-before.json）。修复后无需Git的清单校验覆盖报告、工具、表格与实际文件集合；合成篡改/缺失/额外/重复/越界两组回归通过。完整最新组合由PR #1000 ready后原CI执行，不能继承旧draft绿色冒正式门禁。永久消费者根npm与原Node回归已接，基线重建仍冻结原SHA。CAP增量逐字节复用，不重新跑已有量化/联动业务测试。

## 统一接续：嵌套清单漏验修复

原478d14ca隔离临时附件仅登记ok.txt，额外加入extra/MANIFEST.json的合成事实，verify_manifest仍返回1。原集合枚举按basename排除了全部MANIFEST.json。现仅排除根清单，未登记嵌套同名文件按原集合门禁拒绝；原三项维护反例通过，原档案字节保留。该修复只涉及离线研究维护，不代生产数据真实认证。准确新SHA必要CI待验，不沿旧SHA提前合并。
