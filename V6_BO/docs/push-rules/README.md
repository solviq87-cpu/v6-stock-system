# 绯曜 FAYO｜智能推送规则专项交接

规则版本 **2026-11-30.2**，接口版本 **1**。当前基线 **15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb**，本地分支 **feat/fayo-push-rules-v1-recovery-20261130**。

## 当前结果

| 签收层 | 当前状态 |
|---|---|
| 规则已经实现 | 已完成独立判定器、157 项目录、两次范围的规则层验证及可运行样例 |
| 规则已经接入系统 | 新规则尚未接入原事件生产者、发送队列和设置页面，由总管协调另一专项 |
| 真实发送已经验证 | 未验证；本次没有真实飞书发送、设备收码或生产部署 |

这是基于正式完整工程的新恢复候选。旧 `.1` 本地提交 `90457e1` 及早期接入候选 `5bdd02a` 的源码对象当前不可恢复；不把旧回执当本次验证，也不声称已恢复旧包全部字节。早期共享接入候选仍标记为“原包待恢复”。现有正式工程全部保留。

## 两次任务范围与总表

| 范围 | 模块 | 条数 | 第一次 | 第二次 |
|---|---:|---:|---:|---:|
| A 必须推送范围 | 8 | 63 | A05/A07/A08：28 | A01—A04/A06：35 |
| B 有条件推送 | 5 | 43 | 0 | 43 |
| C 禁止推送 | 4 | 36 | 36 | 0 |
| D 准入流程 | 1 | 11 | 11 | 0 |
| E 优先级 | 1 | 4 | 4 | 0 |
| **合计** | **19** | **157** | **79** | **78** |

[RULE_TABLE_V1.md](RULE_TABLE_V1.md) 保留每项编号、原文标题、触发、数据依据、时效、相关性、隐私及四类结论原因。[TRACEABILITY_V1.md](TRACEABILITY_V1.md) 将全部编号映射到当前实际测试，区分 142 条 A/B/C、9 个实际审核步骤、4 级优先级，以及 D10/D11 待接入义务。目录完整不是 157 项生产能力签收。

所有 A/B/C 条目已逐条测试可信触发、缺证或未知、明确否定。A04 九项从仅请求 A04.01 的入口逐一撤掉/否决，验证共同门禁。C 类对未显式请求的违规也执行全局否决。事实是否成立、阈值是否批准和来源许可由原工程可信记录提供；本模块不凭模型输出创造事实。

## 接口与文件

在 V6_BO 目录：

```js
const { evaluatePushRules, payloadDigest, getRuleCatalog } = require('./src/core/push-rules');
const result = evaluatePushRules(input, {
  now: Date.now(),
  resolveEvidence: id => originalTrustedEvidenceStore.get(id),
  timingPolicies: approvedTimingPolicies
});
```

四种结论为 allow/deny/insufficient/digest。scopeCategory 与 priority 独立，发送方只在 allow 后进入原出站流程并再次核验。验证码、历史研究、新闻和执行报价使用各自时效。输出固定 canExecute:false、deliveryVerified:false、requiresFinalRecheck:true；D10/D11 为 pending-integration。

| 文件范围 | 内容 |
|---|---|
| src/core/push-rules/index.js | 规则纯判定、原因、时效、优先级与接入义务 |
| src/core/push-rules/content-safety.js | 凭据、私密正文及验证码用途守卫 |
| config/push-rules/mandatory.v1.json | A63 |
| config/push-rules/conditional-prohibited.v1.json | B43/C36 |
| config/push-rules/workflow-priority.v1.json | D11/E4 |
| tests/push-rules-{scope,contract,boundaries,content-safety}.test.js | 228 项当前定向测试 |
| tests/helpers/push-rule-fixture.js | 明确合成的隔离输入，不得作为生产适配器 |
| [CONTRACT_V1.md](CONTRACT_V1.md) | 稳定输入、原证据记录、输出和版本约定 |
| [acceptance-examples.v1.json](acceptance-examples.v1.json) | 24 个完整输入、可信记录、人工确定的预期和完整示例输出 |
| [run-examples.js](run-examples.js) | 仅读本地文件，调用真实模块复验全部样例 |
| [CHANGELOG.md](CHANGELOG.md) | 恢复来源、语义修补和可选 sourceLabel 字段 |
| [VALIDATION.md](VALIDATION.md)、[validation.json](validation.json) | 实际命令、结果、源码指纹和验证限制 |

根 HANDOFF.md / DEPLOYMENT.md 仅追加状态。本专项未修改 server.js、feishuq.js、holdings.js、既有风险或报价模块、队列、页面、应用版本或部署入口。

## 本次验证

- 规则专项：228/228，零失败、取消、跳过。
- 完整输入输出样例：24/24。
- 完整原生回归：9891 项，9887 通过、0 失败、4 条件跳过；使用上海时区与已有 ML 解释器，TAP 完整性检查退出码 0。
- 原静态检查和真实隔离服务启动、页面路由与鉴权检查通过；测试目录清理、源数据清单保持一致。
- 原报价证据两个测试文件在修改前 24/24；新模块继续调用原 15 秒门禁。

四项跳过为现有 PowerShell 宿主条件、五类模型比较的可选依赖、未安装的 LightGBM 和 XGBoost。228 是完整回归的子集，不与 9891 相加；样例回执也不代表生产发送。

## 需要另一专项接入

1. 从原行情、政策、公告、持仓、安全和系统状态记录产生可信事实断言，保留来源、原时间、事件 ID/版本和正确归属。原重大性与风险阈值缺失时不能临时编造。
2. 提供正文/原报价/版本绑定的完整来源审核、策略、独立风险及必要的模型验证。来源性质跨用途校验；正式政策保留正式原始依据。
3. 从已认证会话和当前配置取用户、账户、系统、相关性、订阅和本人私密通道。A04 需要显式开启。
4. 提供已批准的分用途时效、北京时间定时窗口和原投递台账。示例 60 秒仅为夹具，不能直接成为生产默认值。
5. 在原队列完成并发原子预留、去重、摘要与限流，并在实际发送和重试前用原时点/当前证据重新评估。未知回执保留预留；读取失败不得当空台账。
6. 按当前契约接入更正、撤回、风险恢复及重新发生。保留原消息关联，确认恢复后再通知；完全离线须依赖既有合法独立监控。
7. 接入原发送器与真实回执，区分 queued/rejected/accepted/unknown/receiver-confirmed。页面预览、后台发送和记录消费同一规则结论及版本。

联调验收分别记录“规则已接入”“网关已受理”“设备已接收”。合并、部署及正式签收由总管协调。

## 可直接转交总管

> 推送范围规则专项已恢复为规则 2026-11-30.2 / schema 1，基线 dev@15cbd518，本地分支 feat/fayo-push-rules-v1-recovery-20261130，精确提交见交付清单。原两次 79/78、157 项目录保留；142 条 A/B/C 均有逐项正反证据测试，D01—D09/E 四级有实际合同覆盖，D10/D11 是待接入义务。当前专项 228/228、样例 24/24，完整回归 9891 中 9887 通过/0 失败/4 条件跳过，原静态与隔离服务通过。入口 V6_BO/src/core/push-rules；另组连接原证据、配置、台账、摘要与发送，实际出站/重试前复验。规则已实现，正式发送链接入和真实飞书设备接收待验。旧90457e1/5bdd02a源码未恢复，不整批声称保留旧接入候选。使用本次交接包及新提交验收，不移用旧回执。

## 恢复与回退

交接包包含相对明确基线的 Git bundle、完整 patch、变更文件及 SHA-256 清单，可导入独立分支再交总管审核。回退仅回本次代码及对应规则版本，不能覆盖新账户、配置、账本、研究或通知历史。远端上传曾被自动审批拒绝，本轮未重试上传、未新建 PR、未合并或部署。
