# 根集成最后独立检查：候选输入冻结与两个原研究端点

检查范围仅限 `live-candidate-bridge.freezeCandidateInputScope` 和 `server.js` 的 `/api/research/live-market`、`/api/research/decision-pipeline` 新接线。未修改产品源码、权限或配置。

## 实际调用方式

从当前 `server.js` 提取两个实际路由代码块，在 VM 中执行；调用实际候选 bridge、实际 `researchLiveMarket` / `buildDecisionResearch` 及实际 `createResearchReadReply`。仅将行情 I/O 替换为可控等待，并提供本地编辑会话状态谓词；不联网、不发送消息、不创建订单。

因此这里验证真实路由消费、研究计算与回复撤权回调，不声称已经验证线上令牌签发、真实供应商接通或线上 HTTP 送达。

## 结果

两个端点均观察到以下行为：

| 场景 | 实际结果 |
|---|---|
| 行情 await 期间修改原候选对象、深层 risk/quoteGate，倒序原数组，再替换整个 `S.candidatePool` | 返回仍为原前 50 条；首股 `600000`、原分数 90，深层数据保持原值 |
| 原输入 73 条 | coverage provided 73 / selected 50 / omitted 23；73 条去向保留，后 23 条标记 caller-input-budget |
| 本地编辑会话未授权 | 403；行情调用 0，未进入候选冻结/研究参数消费 |
| 编辑会话使用 GET | 405；行情调用 0 |
| 行情 await 期间撤销编辑会话 | 研究完成后原回复适配器返回 403，结果、候选范围和私有研究内容均未披露 |
| 账户/资金及最新候选状态哨兵 | 仓位与资金值未变化，主动替换后的 `S.candidatePool` 未被路由回写覆盖 |
| 原交易/发布资格 | 原交集 canTrade=false、rankingModified=false；decision-pipeline 原 releaseGate.eligible=false、canTrade=false、productionRankingModified=false |
| 全输入 5002 条 | 仍只克隆前 50；去向详情上限 5000，剩余 5001—5002 明确为 audit-output-budget 范围 |

两个授权响应和撤权响应继续设置 `private, no-store`。实际路由 require 能力只涉及原回复适配器、候选 bridge 和两个原研究模块；源码差异没有新增推送、资金操作、模拟或真实下单入口。

**7 条独立 VM/范围测试与原 2 个关联测试文件合计 16/16 通过，失败/跳过/取消均 0。未发现本次根集成需阻断的具体缺陷。**

首次测试夹具误用数字型 snapshot.retrievedAt，原行情时效门禁正确拒绝；修正为原采集器合同要求的规范 ISO 字符串后完成上述正路径。调试日志仅保留哈希摘要在上级 `EVIDENCE_INDEX.json`，没有修改生产时间门禁。

## 复现

从仓库根目录：

```sh
node --test --test-concurrency=1 --test-reporter=tap docs/validation/fayo-intelligence-quality-20261130/evaluation/cross-review/live-candidate-endpoint-freeze.test.cjs V6_BO/tests/live-candidate-coverage.test.js V6_BO/tests/live-candidate-bridge.test.js
```

最终原文日志：`../logs/live-candidate-endpoint-freeze.tap.gz`。范围、结果及受检源码 SHA-256：`live-candidate-endpoint-review.json`。
