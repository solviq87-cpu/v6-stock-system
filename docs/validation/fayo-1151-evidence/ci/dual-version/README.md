# #1151 原编号下的双版本严格核对

2026-12-28 用户授权保留旧断言和历史原件，核实逐项差异后单独冻结当前候选。此处仅记录回归技术证据，不改变 #168 的 1229 个分母或签收状态。

## 原件和首轮复验

- 历史版 `181e14e3e1db80d2a77c1abe603303ed328f5272` 在 Node 22.23.4 下含 456 个诊断文件、26 个入口和 25 个完整信号文件。测试按固定 Git 对象重建允许读取的源码，校验对象内容和每个原摘要。旧版反向恢复及其篡改检查继续执行。
- `../bdb2037d/exact.json` 记录原始 44 例。`0c4d18209584cd9d40b8a375fa8b36f080a88438` 的远端运行 52277859584 共 19548 项，19497 通过，51 失败，未跳过。归档 SHA256 为 `ff59acb3912bb943f879162885c4fb863405f110c2b1e044e8160948cf6450fc`。本地在该提交复现原 33 份测试文件，264 项中 44 失败。
- `failures.json` 逐一列出其中 41 例的原位置、断言类型、原预期值与修改前 0c4d18209 的实测值。每个文件名及行号对应一个原用例。其余三例分别核实 SO-01 服务与原档、S3-K3 私有恢复和日线生产者及消费者。
- `review.json` 对应首次迁移时 `15e678dc1b6b339d46db1d8c6ae965adf2167553` 的清单，逐文件记录路径、旧 SHA256、新 SHA256 及原因。空值表示不在相应版本闭包。两个原始构建函数及策略、诊断、研究和信号四份名单逐字未变。诊断含 463 项，旧版与新版合并各自的信号清单去重后分别是 467 和 474 项，共 85 条变动。全量摘要锁定未列出的共同部分。测试禁止历史版本通过当前门禁。
- 同一工作树保留 WB126 原始服务文件摘要和凤凰旧版恢复证据。新的 `../f3635bfa` 两份回执出自 `V6_BO/scripts/verify-1151-paired-restore.py` 的隔离双端恢复，按实际服务文件 SHA256 区分。只验证本人身份，退役身份、移除的偏好、无权读取均需拒绝，轮换、原文件读回、重试无新增及无投递继续单独核对。仅为本机隔离实测。
- 修改后按相同 33 个文件复验 264 项全部通过。新增 7 个远端失败按原 6 文件复验 46 项通过，涵盖浏览器抽屉、两处交易日历镜像、三处 DTL 逐代还原及 WB123 原件。另 5 项清单及反例在 `V6_BO/tests/source-version-integrity.test.js`。三个分组均无跳过。这些数值不代表全量 CI 结论。

## 复验条件

完整 Git 历史、Node 22.23.4、Python 3。原 V6 CI 的后台全量测试自动发现这些用例。需单独复验时在 V6_BO 运行以下命令。

```sh
node --test tests/source-version-integrity.test.js tests/wb129-architecture-audit.test.mjs tests/wb129-closure-substance.test.mjs tests/wb129-upstream-license-dailyk.test.mjs
node --test tests/browser-contract-parity.test.js tests/current-market-quality.test.js tests/dtl-evidence-integrity.test.js tests/dtl-research-source-continuity.test.js tests/engineering-source-mirrors.test.js tests/per-item-acceptance-1229.test.mjs
```

修改服务或清单内的实现后，应先审阅实际字节、重做对应功能验收及恢复实测，再独立更新当前摘要。测试没有自动承认工作树、忽略未知文件或回退至历史摘要的路径。
