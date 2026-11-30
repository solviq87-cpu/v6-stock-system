# 第二份实际推送：P03 盘中生产者订阅闭环

日期：2026-11-30。工作树父提交：`28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`。本报告记录该父提交后的未提交 P03 修改；root 统一收集其他专项、运行全量、提交和回读远端结果。本次没有提交 Git、运行全量、部署或真实外发。

## 独立复核补丁：替换项自带句柄时保留配置绑定

独立复核发现实际 enqueue/flush 接口组合缺陷：prob=60 的旧项已按保存配置入队；配置域删除后，prob=90 的同 code/type 新项携带非空 undo/modDay 替换旧项，原分支只在“新项没有句柄”时继承旧 managed 标记，导致保存配置约束丢失。修前隔离 harness 产生一个 job 且 beforeSend 返回 ok=true；这不是已观察到真实网关外发，原主循环另有 govTake 同类型去重。

本补丁只修改 P03 替换分支及其专项测试。句柄仍按原条件选择；无论选择新句柄还是继承旧句柄，均调用 `captureRow(row, reservation, [captured, old])`，从两个来源延续保存设置约束。配置已删除时不生成 job，也不把未出网占位留作已发送。

精确新反例修前 **0/1**：`managed-replacement-before.tap`；修后 P03 专项 **25/25，0 失败/取消/跳过**：`managed-replacement-after.tap`。`node --check server.js` 通过。没有重跑全量或覆盖正在并发修改的 pushAll / recommendation-delivery 依赖。下表 202/202 是第一次冻结时的关联记录，不作为该补丁后及其他专项叠加后的完整关联结果。root 统一运行最终组合。

独立同输入复核：`../producer-review/p03-managed-replacement-after.json`，jobs=0，记录 saved-settings-removed，原股票和模块句柄各释放一次，替换阶段没有提前释放。

```bash
node --test --test-reporter=tap \
  --test-name-pattern='stronger replacement with its own handles' \
  tests/assistant-intraday-producer.test.js
node --test --test-reporter=tap tests/assistant-intraday-producer.test.js
```

## 实际接入范围

原 `tick → enqueueIntraday` 和 `rebuildPool → enqueueIntradayMsg → flushIntraday`，继续使用原 `buildAlertsReport`、`pushAll`、私密队列和共享调度器。对应原 36 项中的 13（候选合并）、16（盘中事件）、18（个性化设置）、26/35（已有保存设置被实际业务消费）；原 10、12、14、19、27、28 的相关门禁继续验证。未宣称这些整项已经全部完成。

`src/server/assistant-intraday-producer.js` 在原三个函数中实际调用：保存前原用户配置没有 `investmentAssistant` 域时，兼容原路径；显式保存后 `enabled=false`、`schedule.monitor=false`、`categories.stock=false` 会关闭这条已迁移盘中路径。custom 继续沿原门禁运行；持仓、自选、行业模式从原 `HD.raw.items` / `fastStockWatch.read()` / 候选原行业字段缩小范围。持仓模式仍受原 portfolio 类别授权限制。

筛选发生在原排序和原信号批次最多 4 条之前；等待期间重新读取同一配置和个人范围。已经开始按保存配置管理的排队事件，配置域消失不会降级成旧用户兼容。risk-only、market-summary、ai-research 不纳入这条股票信号生产者；important-opportunities 因 P03 没有真实一级机会审核依据而明确拒绝，不能从 score、prob、row.approved 或 caller 的 opportunityLevel 造出一级机会。

预拼多股正文连同原来源行、推荐/新闻原行和原回调一起冻结。不能安全改写的混合范围整段拒绝，不裁掉文字却保留不相符来源。现有预拼段的整体拼接方式保留；原 `INTRADAY_MAX_ITEMS=4` 仍约束原排序信号批次，不在本次暗改预拼段的业务长度规则。

## 原始事实和投递边界

- 入队前冻结原行和 signalId、triggerAt/ts、quoteAt、strategyVersion。缺失或非法字段保留 null/missing；不借入队/出队当前时间补造。显式无效 triggerAt 不由 ts 修好。
- 发送选项 `intradayProducer` 标记 producerId、原来源和 `ruleApproval:'not-evaluated'`。其中 `textHash` 绑定原生产者提交给 `pushAll` 的正文；它不是规则 payloadDigest，也不是原发送器随后执行历史改写/脱敏后的最终出网正文批准。
- tick 把已有 `govTake.undo` / 原模块句柄随本条 frozenSignal 传入合并器；确定在出网前因范围或排序裁掉的条目，才返回原句柄。原专门 repeat-flow 占位没有伪造为普通 govTake 句柄。
- 已进入 pushAll 的占位仍由原发送/回执流程结算。适配器没有新增 onReceipt、重发或替代占位逻辑；未知结果保留。
- 原 15 秒报价、较新报价变化、新闻风险、历史观察改写、私密通道、限频、权限和普通额度继续执行。新的 beforeSend 与原预拼回调合取，不覆盖其否决。
- 修复原 formatter 漏映射：既有 `🔁 持续大单流入` 映射到原“大单流入”组，保留原四组样式和排序。入选来源不再只出现在 signalRefs 而在正文中消失。

## 验证证据

| 阶段 | 结果 | 原始日志 |
|---|---|---|
| 首批真实 producer 反例，修前 | 20 项：旧无配置兼容 1 过，新增必要反例 19 败 | `before.tap` |
| 首次实现回验 | 20/20 | `after-first.tap` |
| repeat-flow 既有正文遗漏，修前 | 0/1 | `repeat-flow-before.tap` |
| 初次关联 | 184/185；唯一失败是另一旧夹具仅提取 flush、未加载新依赖 | `related-first.tap` |
| 第一次冻结的原路径关联 | **202/202，0 失败、0 取消、0 跳过** | `related-final.tap` |

新增 `assistant-intraday-producer.test.js` 首次冻结 24 项，本补丁增加 1 项后为 25 项；原 `recommendation-delivery.test.js` 再新增 3 项真实 enqueue→flush→pushAll→原私密队列组合，覆盖等待中订阅撤销停止 I/O、原新闻否决、ETIMEDOUT 占位保留。后追加的配置移除、较高评分替换、非法时点验证未冒称全部具有独立修前失败记录。

原 `recommendation-delivery`、`production-signal-evidence`、`dashboard-push-correctness`、`runtime-trace-integration` 的旧断言未删减；只将裸造旧私有缓冲结构的夹具改成从真实 enqueue 进入，并加载真实新增依赖。原报价过期转历史观察、exact signalRefs、只关联实际入选 trace、unknown 不释放等断言保持。

第一次冻结的关联命令在 `V6_BO` 执行：

```bash
node --test --test-reporter=tap \
  tests/assistant-intraday-producer.test.js \
  tests/recommendation-delivery.test.js \
  tests/recommendation-purpose-producers.test.js \
  tests/news-final-recommendation-gate.test.js \
  tests/investment-assistant-preferences.test.js \
  tests/feishu-server-transport.test.js \
  tests/feishu-transport-scheduler.test.js \
  tests/signal-condition-producers.test.js \
  tests/production-signal-evidence.test.js \
  tests/dashboard-push-correctness.test.js \
  tests/runtime-trace-integration.test.js
```

另已通过 `node --check server.js`、`node --check src/server/assistant-intraday-producer.js` 和本次文件 `git diff --check`。最终复核之后源码/测试冻结，后续共用 pushAll 订阅 guard 由另一专项叠加，并由 root 统一重验；本日志不覆盖之后的修改。

## 修改文件和仍未完成的部分

产品源码：`V6_BO/src/server/assistant-intraday-producer.js`；`V6_BO/server.js` 只修改 P03 三函数及其同段辅助函数、tick 原句柄传入、rebuildPool 原行传入、formatter 单一既有类型映射。

测试：新增 `V6_BO/tests/assistant-intraday-producer.test.js`、`V6_BO/tests/helpers/intraday-producer-fixture.js`；修改上列四个原夹具文件，其中 recommendation-delivery 增加三个组合反例。

这是原生产者的实际偏好和原始引用接线；没有变更第一份、调用目录生成批准、建立稳定 user/account 身份、来源/策略/独立风险审核、用途 TTL 或 H01 活动预留合同，也没有将 P03 放入只限五定时报告的跨日归档。完整 source/strategy/risk 读取、目录准入和全部生产者历史仍须后续完成。当前原 metadata 会随原队列和 signalRefs 消费，不能称为新的完整持久事件账本。

没有改动 UI 文件。电脑/手机使用既有保存配置接口，后端现在消费这些设置；本轮用原函数及原私密队列验证，未冒充新浏览器实测或手机收到。其他股票生产者、风险、账户安全和 OTP 未因本次 P03 开关被静默关闭。
