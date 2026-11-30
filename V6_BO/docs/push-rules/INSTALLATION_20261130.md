# 第二份推送工程：固定规则安装与真实准入缺口

本轮将第一份已交付候选 `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb` 的规则版本
`2026-11-30.2` 原字节接入第二份工程。导入范围是 5 个运行文件、4 个原专项测试、
1 个原 fixture 和 9 份合同/验证资料；未覆盖根 `HANDOFF.md`、`DEPLOYMENT.md`，
也未改变任何 A/B/C 规则或 H01 去重语义。逐文件 Git blob、长度、SHA-256 见
[IMPORT_PROVENANCE_20261130.json](IMPORT_PROVENANCE_20261130.json)。

五运行文件在原 `loadRepositoryRules` 中的统一指纹为
`4b35791b94fdc4e54b56b5c69bd7bc3b2123bfbc12f5bf02f331ab0f68b4ba1c`。
规则完整导入不等于新摘要获得真实发送许可。

## 本轮实际改动

原 `investment-assistant-policy.js` 的 `status()` 保留 `available` 表示规则模块可读，
并增加独立 `readiness`。其六项检查分别为规则文件、三个生产输入适配回调、原发送审查、
最终消息审核、已批准用途时效及活动预留续接合同。

- 有回调只代表接线存在。没有具体事件和最终正文的全局状态查询不能认证来源、策略、独立风险审核，
  也不能认证用途 TTL 已批准，因此相应项仍为 `unverified`。
- 没有回调时分别显示 `FINAL_MESSAGE_REVIEWS_MISSING`、`APPROVED_TIMING_POLICY_MISSING`
  等具体原因，不再把所有缺口混成“规则模块缺失”。
- 仅对已核验的原 `.2` 五文件精确指纹登记 `RULE_ACTIVE_RESERVATION_UNSUPPORTED`。
  其他字节、其他装载器或仅复制相同版本字符串的模块保持 `RULE_ACTIVE_RESERVATION_UNVERIFIED`。
- 查询不运行来源/审核/TTL回调，不创建批准、不写账户或台账、不发送消息；`readiness.ready`
  保持 `false`，不得用 `available:true` 或 `evidenceAdapterReady:true` 推导可发送。

原 HTTP/浏览器隔离夹具只额外复制三个公开规则 JSON 白名单，使临时完整后台能够装载与生产
源码相同的规则依赖；没有复制用户或运维私密配置。真实 HTTP/UI 接线由第二份主任务统一验证。

## 本轮已执行验证

新增 `assistant-installed-catalog.test.js` 共 8 项。改动前 4 过、4 败，失败均为原状态中缺少
`readiness`；改动后新增用例全部通过。包括：

1. 19 个原交付文件与来源 Git 字节指纹一致。
2. 可读规则、缺生产输入、缺最终审核、缺批准 TTL 及 H01 合同分别显示。
3. 仅提供函数不会使整体就绪，也不执行这些函数。
4. 模块缺失仍返回准确原因，内部错误文字不外泄。
5. H01 结论绑定精确字节，不能由版本字符串冒充。
6. 固定规则已安装但真实生产输入缺失时，原 runtime 的预览和 tick 均阻断，零台账预留、零发送。
7. 原纯规则在合成证据下首次允许，原 runtime 写入同事件版本 `queued` 后，完整历史原样参加复审，
   `.2` 返回 `DUPLICATE_EVENT_VERSION`，原 runtime 停止发送并保留状态。这里使用原状态机和
   合成日志回调，**不是正式持久卷或网关验收**。
8. 原 fixture 的所有事实/审核仍保留 `fixtureOnly:true`，正式 adapter 拒绝它们；
   纯规则的隔离许可不进入生产审批。

包含原规则、桥接、runtime、台账、历史及发送授权的 11 个专项文件实际 **314/314 通过**，
0 失败、0 取消、0 跳过。原 24 个合同样例实际 **24/24 通过**。
修改的 policy、夹具及新增测试三文件 `node --check` 均通过。
本轮原始记录由执行工作区 `validation/rules-install` 保存，统一全量回归、完整浏览器和最终
提交回执由主任务另行归档，不能把本组专项结果当作全量或生产结果。

复现专项：

```sh
cd V6_BO
node --test --test-reporter=tap tests/assistant-installed-catalog.test.js tests/push-rules-boundaries.test.js tests/push-rules-content-safety.test.js tests/push-rules-contract.test.js tests/push-rules-scope.test.js tests/investment-assistant-policy.test.js tests/assistant-catalog-rule-adapter.test.js tests/investment-assistant-runtime.missing-rules-new.test.js tests/assistant-delivery-ledger.test.js tests/assistant-delivery-history.test.js tests/assistant-send-authority.test.js
node docs/push-rules/run-examples.js
```

## 仍未完成的发送条件

原后台仍未提供与最终 `messageId`、`payloadDigest`、事件版本、用户/账户、正文及用途绑定的
完整消息审核记录，也没有已批准用途 TTL 的真实读取链。原模型晋级、新闻原文哈希、设置开关
和调度窗口不能替代这些审核或期限。`server.js` 当前未接三项完整生产适配器时仍按原桥拒绝。

`.2` 将同用户、账户、事件及版本的 queued/accepted/unknown/receiver-confirmed 全部视为
占位。原 runtime 在持久 queued 后复审，会被自身占位拒绝；sending 保守投影 unknown
也保持拒绝。最终接通仍须原规则责任方交付合法活动预留续接合同。不能删自身记录、清 unknown、
提高事件版本或伪造 rejected 获得通过。

本轮没有合并、部署、真实外发或手机收件证明；规则安装、工程检查和正式现场分别验收。
