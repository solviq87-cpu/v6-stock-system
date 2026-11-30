# 投资周期与周末摘要消费专项

基线：`3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`。本目录仅记录隔离工程验证，源码由总管统一集成和跑完整门禁。

## 完成范围

已保存的 `investmentHorizon` 现在由原 P03 和结构化股票 producer 实际消费，并在发送前重读。`unspecified` 与未配置旧用户保持原行为；原 producer 能确认的盘中观察可匹配 `intraday`。没有原短、中、长期策略期限的普通股票信息保持未知，不拿评估窗口、调用方字段、分数或批准标记冒充周期证据。风险、更正、安全和普通非股票新闻沿原权限处理。

五类摘要按实际保留的整条原资料裁剪分类、个人范围和行业，最终事件的类别、代码、行业、来源及原始时点只来自最终可见正文。第 33 个代码和无效代码不能被截掉后造成部分匹配；仅板块或持仓资料不会错误地依赖研究分类开关。

周末总结使用既有周日晚间槽位，不新建定时器、后台或数据采集。可复用原研究档案的市场复盘和下周冻结观察计划，保留原记录时点与实际交易日历。混合测试资料、冲突计划、未知时点和没有可信范围的个人化长文本被保守拦截。正文明确资料覆盖未完整核验；缺失资料仍为未知，无胜率和当前机会批准。

原 shortline reader 增加显式只读 `includeReadReceipt:true`：返回实际读入 Buffer 的 `sha256/bytes/revision`，默认业务响应、研究 state 及写操作不暴露此字段。周源消费原 reader 的实际字节凭据并复查全文件和日历，修复独立复核实际复现的 A→B→A 间隙。没有第二套档案校验器或 writer。

只有最终实际使用的档案内容会携带 `weeklyEvidenceUsed/weeklyEvidenceId`；纯新闻 fallback 不残留档案日历/计划条件。总管接入实际构建与末端复审。原 runtime 同槽位复查同时比较 `mode/researchOnly`，原权限、修订与 epoch 门禁保留。

## 验证

合并专项 13 个测试文件、**170/170 通过**，0 失败、取消、跳过。14 个 owned 文件前后指纹一致。原中心、偏好、消息、P03、股票 producer、新闻复查、shortline preflight 和分钟档案回归均保留原断言。`git diff --check` 通过。

- `related.after.tap`：完整原始专项日志。
- `related-summary.json`：命令、计数、时间和文件指纹。
- `owned-files.before.json` / `owned-files.after.json`：冻结 14 文件字节。
- `weekly-runtime.before.tap`：新真实 root 接线测试修前 6/7；修后 7 项均在合并日志中通过。
- `report-preferences-expanded.before.tap`：12 项实际范围反例修前 1/12；修后均通过。
- `horizon.before.tap`、`weekly.before.tap`：原周期和周报消费缺口修前记录。
- `../independent-review/weekly-source-aba.before.json` / `weekly-source-aba.after.json`：同一独立探针修前与修后；正式专项另保留精确恢复 A 原字节后仍拒绝 B 的断言。

周报模式切换反例固定隔离 authority revision/epoch，用于单独验证 schedule 合同；不将它描述成真实设置 POST 已突破原配置修订门禁。

独立复核 `/root/push_audit` 已检查冻结 14 文件、170 项证据与实际消费者，未发现剩余阻塞。

## 仍需如实保留的边界

原短、中、长期策略期限需要可信 producer 资料才能做正向匹配；本轮只完成保守消费，不伪造期限。周摘要不声称完整周资料覆盖，不重算成熟胜率，不改正式策略。当前持仓或自选不用于倒推旧档案整段文字的证券归属。

没有使用真实飞书、生产账户或手机收件回执；没有新增正式批准、部署或真实交易。本专项不代表原 36 项整体业务签收。完整回归、六工作流及正式部署均由总管另行执行。

完整机器合同、计数、反例和边界见 `SUMMARY.json`。
