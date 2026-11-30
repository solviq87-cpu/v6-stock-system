# 限定范围原 producer 核对

只读依据：原 `producer-integration/MIGRATION_TABLE.md`、固定 cdcb 的 99 个具名调用点，及本轮 root 冻结运行源 `8e4a506d...`。没有重写原静态历史清单，也不把此次检查当作全生产者迁移。

## 共用 stock 的实际范围

- P01 `sectorSurgeScan` 的原结构化推荐已消费 stock 开关及模式。`refreshExtLink` 虽保留同种入口，但当前 groups 明确 `decisionEligible:false`、推荐候选 `canNotify:false`，仍被原上游证据门禁阻断；不能称其真实推送已恢复。
- P02 `pushZtPre`、`pushSteadyUp`、`pushTrendScan` 带原 newsRecommendationRows，进入 dated-stock-observation；`scanWashDistributeAlerts` 两个私密历史形态文本仍无结构化 delivery，未进入共用 stock。
- P04 11 个原具名调用中，10 个直接使用 recommendationSendOptions；第 11 个 `sectorSurgeSentinel` 仅 picks 非空分支进入。本轮独立补丁才处理它 picks=[] 的板块事实观察分支。
- P06 四个调用均有 newsRecommendationSendOptions 或 recommendationSendOptions。name-only 原正文在个人/行业受限模式仍整条拒绝；不据此称整组正文身份问题已完成。
- P14 `nextPlanNewsOptions` 仅有 picked/relay 原行时进入；空行仍返回 `{private:true}`。P15 auctionSendOptions 仅原快照行与正文代码能匹配出非空集合时进入；预览无 strong 或快照无法绑定正文的分支仍不进入。

共用 stock 只消费这些原股票类型的 stock 开关和相应范围；P01 等混合正文中的 market/sector 分类并不因此已经接入全部内容语义。

## 已确认的非 stock 空缺

- P11 `pushDigest`：原 digestSilent、窗口/日闭锁与 buildDigestMessage；只传 private，没有保存 assistant 类别/模式或出队事实检查。
- P13 收盘复盘自动、启动补发、自愈和手动：buildReviewMessage 的纯摘要调用仍只传 private；不被共用 stock 识别。
- P16 发布状态/联检通知、P18 健康告警/开盘自检：仍未消费 assistant operations 类别/模式；这些原必要诊断、安全/系统结果不能未经用途区分直接套普通投资偏好。本次不改。
- P08 学习/推送结果报告、P17 日/周末/假期新闻汇总的纯文本摘要同样不是本轮 P12 即时新闻适配或共用 stock 的覆盖范围。
- P05 ztSealPush 虽有原 fact-broadcast 检查和 factEvidence，传给 pushAll 仍只有 private；也不能由共用 stock 覆盖推断已接个性化。

## 第 33 项已有反馈可以复用的边界

1. `src/core/notification-delivery-view.js#projectPushLogDelivery` 可从原 pushlog 严格投影排队、网关受理、未发及未知；receiverConfirmed 恒为 false，不能把原“已送达”文字当手机收到或阅读。
2. `src/core/pushed-outcome-review.js` 与 `scripts/pushed-outcome-review.js` 已产生严格 schemaVersion2 的 `learn_pushed_outcomes_review.json`：按 ds:code 去重、盘中真实网关受理、同日已收盘 bar、原 receivedAt；目标为收盘相对昨收变化。sourceVerified、trainEligible、strategyReturnVerified、causalAttributionVerified 均不认证；coverage 明列未观察证券。派生 summary/coverage 不能不核原 samples 就直接信任。
3. `src/core/fayo-review-feedback.js` 与原 research-interaction-workbench 提供明确 reviewed/ignored 的原编辑动作，绑定 analysis runId、symbol、原 asOf/recordedAt；performanceLabel 与 actualNetReturn 为 null。没有点击就是 unknown。该 runId 是研究版本，不是消息 ID，不能直接合成“消息阅读率”或推送收益。
4. 原 `server.js#buildOutcomesReport` 仍读取旧 `_all_outcomes_report_<ds>.json` 格式的 summary.total/winRate/titleStats/topDiffs，尚未实际消费上述严格 schemaVersion2 档。这一真实消费者接线属于第二份自身可做工程，已交 recover_task_scope 独立实施；我没有修改该路径。
5. `queuePushedStockObservations` 的 messageHash/signalRefs 只在出网前可选记录 push-attempt，不能作为网关或设备回执，也不足以反向证明过去所有推送与研究版本的一一对应。
