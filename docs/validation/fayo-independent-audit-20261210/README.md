# 第二执行线独立审计与首批修复

基线：dev `8fb7177746ba5c6a60d517037b422ce0162dab1a`。独立分支 `fix/fayo-client-diagnostic-path-secrets-20261210`。问题登记 #980；已在 #978 留下认领和协调记录。此次为首批实际修复，不是全系统审计完成证明。

## 并行边界

核对所有18项开放PR及最新dev。#978/#979 修改 server.js、K线/去重及夹具；本线不改这些文件。#731/#733/#736行情草稿、#726治理草稿以及历史UI组合保留原分支，不合并旧代码覆盖dev。本次业务修改仅 `src/server/client-error-diagnostics.js`；原UI、卡片、模型、行情、策略、发送器、权限、配置、任务与数据格式不变。交接仅追加本线检查点。

## 已确认问题

| 等级 | 定位 | 证据与影响 | 修复和验收 |
| --- | --- | --- | --- |
| P1 | client-error-diagnostics.js diagnosticUrl；server.js原client-error路由 | 删除query/userinfo仍保留飞书/Lark的hook路径凭据；匿名报错进入client_errors.jsonl和console。合成fixture原路由及直接脱敏两项测试均失败 | 对含hook/webhook路径或Slack services路径的URL仅保留origin和脱敏标记；检测两层百分号编码；普通脚本路径保留。原路由离线执行后无fixture凭据落盘/日志 |
| P1 | diagnosticText | `Authorization: Basic <base64(user:password)>`仅将Basic单词视为字段值遮盖，剩余base64仍可落日志。新增反例在路径修复后仍失败 | 在序列化字段处理前识别带冒号的Basic凭据并脱敏，保留普通basic英文描述；原共享内容安全语言用例继续通过 |
| P2 待治理 | GitHub branches/dev | 只读GitHub响应 protected=false；仓库规则写明需要必需检查，现有Actions自身不能阻止有写权限者直接合入 | 本线仍核验准确HEAD原门禁正常合并，不自行改变管理员配置；未核查组织ruleset，不能断言全仓无任何保护 |

这些是源码与合成离线证据，未读生产错误日志、未使用真实Webhooks，不能据此认定生产已经泄漏。匿名路由仍可用，不扩大权限或发送能力。日志既有内容不自动删改，现场凭据暴露情况留给统一发布负责人私下核查。

## 验证

- Node v24.22.3。本地原生测试 `client-error-security`、`push-rules-content-safety`、`push-rules-integrated-examples` 最终56/56、0失败/跳过/取消。
- 先跑新增路径反例，旧源码两项失败；随后Basic反例亦失败。初版Basic泛匹配误拦普通英文用语，原消费者测试识别该回退，修为只遮盖可解码user:password的Basic凭据，未改原消费者断言。
- `npm run check` 在路径修复后通过；最终准确提交的语法/全量/启动/浏览器等由原PR门禁执行，结果见PR实时检查，不借用旧头绿灯。
- 无新增依赖，无外部请求，无通知/交易，无生产写、重启、回滚或费用。本修复不需要UI重建；后台与前端解耦能力不变。

## 审计覆盖与接续

已查看AGENTS、发布/交接/恢复检查点、开放PR清单和活跃修改文件；定向检查离线加密备份、账户审计备份、私有目录句柄、账户锁、有界JSON读取、代理IP、同源/初始化授权、会话头与短信适配器。阅读不等于这些模块无缺陷，未对其作全容量/故障注入签收。其余页面/接口/自动任务/长期性能仍需继续审计。

已知完整备份恢复失败、SHRINK未知对象、真实资金覆盖、实际送达等继承原台账，不重做或宣称已解决。生产部署仍归唯一发布主体。本次可逆回退仅撤诊断模块代码，历史与新数据全部保留；不得回滚整个旧工程覆盖其他执行线。
