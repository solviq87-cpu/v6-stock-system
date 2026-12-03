# 7bbc 通知测试与离线审计适配

基线 `7bbc607a162b213f8af275086ac441dca08d4fe7`。本批只修改测试/测试夹具及原离线静态审计，不修改 server、quota、设备审批/撤权、选路、unknown 语义或纯审计 helper。新分支 `fix/fayo-notification-test-adapters-20261203`，原UI `0aec835e` 单独交由根接入。

- 原四文件 Node22.6 真实复现70项62通过8失败，与原全量37失败中的本8项一致，见 `notification-adapters-before-node226.tap`；原全量7bbc仍失败，不能签收。
- 配额夹具：旧单参 `_release(why)` 定位失效；定位唯一原双参实现、执行原 `_extra` 并传真实metadata，仍断言release抛错后其他handles各退一次、错误标注未知、重复调用不再退。删除幂等、吞掉失败标记两项临时源码变异都必须被断言抓住。
- 原离线22检查：仅允许正确私密 `job.id/job.secret/job.text` 实参间空白，以及回滚实参后明确可选 `deliveryAudit`；不增加其他recipient或权力。原3个unknown变异保留，再增加错机器人、删除回滚、私密走公共3个变异，均须exit1且对应保护项失败，完整原件exit0/22通过。
- 原参考队列VM：只准两条明确原依赖（scheduler、真实feishu-delivery-audit），执行原authority与sendResultUnknown。原成功序列/捕获收件人/过期推荐/换通道/切副本反例保留；metadata仍只私密binding、受理不是设备确认、unknown一次请求后不重发。适配中曾出现3项cancelled，原因是该旧VM也缺原sendResultUnknown；补真实原函数后0cancel，不把中间取消报通过。
- 原设备VM：新audit require原未提供、异常被原安全通知try/catch隔离，使jobs/rawCalls为0。严格仅允许实际metadata helper，原request先断言原队列jobs非零且helper真实加载，避免所有“取消”断言在空路径上通过；原授权/持久化失败/周末idle/撤权/权限代次/消费一次反例全部保留。

六文件定向：上述原四文件加未修改的原 `feishu-server-transport.test.js`、`view-device-notice-http.test.js`，Node22.6与22.16各105/105，0失败/取消/跳过/TODO。原离线audit22/22、diff检查通过。日志根 `/workspace/fayo-resume-evidence/next/product/`，after两Node文件名 `notification-adapters-after-node226.tap`、`notification-adapters-after-node2216.tap`，离线 `notification-offline-audit-node226.log`。仅隔离HTTP/VM与transport夹具，无外发/部署/实盘；最终组合新SHA仍须根重跑原完整全量及整机。

复现：在V6_BO目录用Node22.6或22.16运行 `node --test tests/assistant-message-quota-persistence.test.js tests/private-send-audit-consistency.test.js tests/reference-integration-quality.test.js tests/view-device-notice-lifecycle.test.js tests/feishu-server-transport.test.js tests/view-device-notice-http.test.js`；`node _test_priv_no_leak.js`。回滚本批测试/离线审计提交，不回滚程序或数据。
