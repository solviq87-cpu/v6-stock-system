# 沿原调度器的多证券归档回放与学习接续

原一个5分钟timer串行驱动原runHistoryTick、已验证projection、原consumeHistory及原makeOperations。支持原私有计划中1至60只明确证券；每轮仍最多1槽，原18点至次日8点窗口、15分钟未知预算冷启动、日上限及失败退避全部保留，不调用外部行情或重置预算。

整组全部projected才发布；各股精确固定原projection、seriesHead、日历、asOf及逐bar原件，完整日期向量不齐或缺成交日就拒绝，不取交集/截短/补成交额。原不可变writer保存dataset版本，原原子writer切换专用current，旧原件/投影/版本/run不改。完整固定Git及干净源码、公开语料和新增调用/依赖逐字核验，API默认也执行真实guard。

同进程完整成功后缓存周期消费者；每轮仍核源码、完整档案链、日历、当前dataset与不可变版本，不重复相同周期计算；重启重新核验。暂停或日限额0阻止新派生/研究。异常公开固定stage/code，原因仅进有界脱敏私有diagnostics；关闭先停timer再等在途，最后释放唯一writer锁。

schemaVersion=1，datasetId标识稳定逻辑集合，内容/投影/源码另分版保存。各股observedAt取末根bar真实retrievedAt，整组取最早来源时钟；本地归档时点仅在archiveLineage/明确archiveMonitor字段保留，不能把15:20源晚归档洗成16点以后的新源。因子桥的同日16点、实际停牌、公司行为、因果选股与因子、成熟及预注册门禁保持；缺项必须等待，不因5股或schema正确就训练。

[30项断网合成控制及源码回执](archive-monitor-20261212/manifest.json)覆盖实际原server唯一timer、busy/异常/关停、源码guard、缓存失效、投影/原件变化、双股排序/对齐/缺一、集合身份、混组来源时钟和15:20源拒绝。30/30、失败/跳过/取消0；是工程控制，非真实市场实验。原始stdout使用Node spec reporter，未重构为TAP。此前原型只有作者工具回执，未补造原始stdout或未记录的运行Git身份。

使用已有私有plan/receipts/calendar，参数均为显式绝对私有路径；输出独立0700目录。原输入和旧结果保留。令牌仅经私有环境注入，不入命令行或Git：

```sh
node V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs /absolute/private/archive-plan /absolute/private/monitor FULL_GIT_SHA --once
# 常驻沿原V6_RESEARCH_TOKEN与V6_RESEARCH_PORT；默认8789、只localhost。
node V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs /absolute/private/archive-plan /absolute/private/monitor FULL_GIT_SHA
```

5股队列首次读回仍为自然窗口外pending、计算0，不提前称自然补跑成功。Cloud停止则进程停止，不承诺会员后常驻或免费供数。运行时冻结干净树，后续另检出并经必要门禁接续；优雅关闭，保留原预算和全部不可变目录，不能删预算“恢复”。无正式策略、权限、生产发布或飞书动作。
