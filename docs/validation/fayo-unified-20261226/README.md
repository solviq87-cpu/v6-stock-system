# 绯曜 #1151 统一接管 · 2026-12-26

本阶段基于 2b95326ef37203ebb36bd76e149c5eee000f1372 及其后继独立候选 03a940ac93bc3f691942c68c79740bb48f90ef4b。统一结果只进 integration/fayo-wb129-phoenix-20261226。正式台账 #168 仍为 953/1229，剩余 276。只读取、未登记。独审 123a2a35 与原主线共同提请 17，另 12 项仅独审技术通过，23 项仅主线提请。逐项边界见 open.csv。全部编号在 ids.csv，按工作包的交叉关联在 packages.csv，不能合计。四线进度如下。

|线|已验证范围|待验证及未完成|
|---|---|---|
|主工程 #1151|原候选失败文件与相关路径定向重演，恢复设备、通知及权限读回|新头全套、原编号各缺口与主路径接线|
|逻辑审计 03a940ac|原候选代码与分片来源可追溯，分红、费用、行情时点、复盘市值和低开反例已复验|自然盘中、实盘外的独立前向与真实公告覆盖|
|独立验收 123a2a35|沿用 handoff 中逐号原件、24 核验点和 13 实质对象，原反例需按本次新头另核|技术证据不能自动签收，未满足条件见逐号记录|
|独立运维 6da56fdc|沿用 candidate/fayo-ops-dr-third-20261226 的 deploy-authority-independent/ 原件，不将运维程序并入业务|生产身份、现场冷恢复、受控终端需要现场权限。不执行上线操作|

## 证据索引

- proof/priority.tap 是 5 个原失败 WB129 文件、两组低开和两组市值，88/88。proof/impact 逐行列出另一次定向复跑，含原 31 个后端失败文件和相邻文件，proof/resolved.tap 为 303/303。二者重叠。Linux、Node 22.23.4，工作树 f7e16f944 的 V6_BO。日历、低开和重点监控合跑 calendar-final.tap。原两条线上失败分别在 GitHub 51918206116、51918212870。
- 历史信号和诊断冻结摘要原值仍逐一核验。tests/wb129-architecture-audit.test.mjs 从 4d7a387a 的真实 Git 对象逆向比对 8 个诊断和 2 个信号输入，包含篡改拒绝例。当前完整清单另按确切源码逐字锁定。没有修改指纹生成函数。恢复证据只认相同 server.js。用 python V6_BO/scripts/verify-1151-paired-restore.py /新建空目录路径 可重做隔离双恢复。devices 与 notifications 在 ../fayo-1151-browser/ 下。没有发布或接收端送达结论。
- cap/browser 指 proof/cap-browser.json，隔离浏览器走原 HTTP 路由的合成边界样本。总市值 50–300 亿只标偏好，流通判据独立。quotes/after、quotes/perf 对应 proof/after.tap 与 perf.json。原 5582 条规模的 CPU 投影不能推断现场采集速度。当前 5 秒重点监控目标和 15 秒证据有效期保持。历史窗口缺证据时继续标缺口。
- logic 指 ../fayo-logic-20261226/ 的原实测与工具。http、cents 是临时账户实测。原始 A01 在 proof/plan.json、freeze、replay.json，沿用以前预注册的时序研究，50 基点时失效，不升级。benchmark.md 和 proof/sources.json 为此前公开能力比较，沿用原日期与限制。matrix 指本目录。ops 见独立运维分支。
- 回退对照 2b95326e，保留账本和历史回执。不要以回退程序冲销账目。未部署、未合并、未签收、未调整权重和正式阈值。不得把本阶段结果当成全部任务完成。
