# 第二次独立复核

仅供 #168 验收者与 #1151 研发线核对。正式登记不变，未操作交易、通知、生产、密钥或线上权重。候选代码、运行测试与工作流均未修改。下列程序仅供隔离核验，执行时从本目录以外传入绝对路径。Linux x86_64、Node 22.23.4、临时私有目录、关闭外网。未抄录行情正文或个人资料。

## MD03

针对 bd15844e0b3cf898bd8afb5a34a80c71789fc936，请仅裁定原四源的频率、完成率与连续故障统计。MD03.json 保存同进程 7 次独立观察、原 em.backoffStats 计数、12/26 14:32:49 北京时间起 8549 毫秒短窗逐次重算、另两轮各四源与断网状态序列。回包摘要指原适配器返回值的序列化结果。真实同花顺 502 后停该源，没有把未发的下一次请求算成网络失败。东财日期冲突不用于复盘。既有长窗请读 docs/validation/fayo-1149-history-circuit.json 和 fayo-1149-transport-clocks.json。仅请求技术签收，不外推授权、长期健康、业务合格、MD10 及主备切换。

## 开发线复现

- 在 33e7d72530b4378c394f3c38b06d2f2da3dc55a8 检出根执行 `unshare -Urn node "$D/archive-window.cjs"`，D 指本证据目录绝对路径。原档保持只读，仅临时目录加入原 learningLoop 产生的 114 份诊断记录。archive-window.json 核同批、同数量与同字节。wb129-learning-ledger.cjs 在筛选文件名之前只枚举前 2500 个 JSON，文件排序改变日报的已用与剩余预算。原检出没有真实同格式试验档，不能推断已丢真实记录。按原受控范围识别试验清单，完整度不可判时明示不完整，不能重置成 6 次可用。
- 在 bd15844e 的 V6_BO 内分别执行 `unshare -Urn node "$D/rates.cjs"`、`unshare -Urn node "$D/governor.cjs"`、`unshare -Urn node "$D/observer.cjs"`。coordination.json 为两个进程争用的受控结果，模拟 429，不访问网络。活锁碰撞依赖时序，见 attempts 和 scenarios，未命中不可认定已修复。不碰任何既有锁。
- recheck.json 是新旧原服务并发 HTTP、C29/C38 双身份两宽真实浏览器交互、109 日因果前缀重算及恢复摘要。冷启动无行情，retained 为实际 12/25 留档，双宽均为 Chromium。新版本执行 `cd V6_BO && node scripts/verify-1151-learning-restore.cjs` 的隔离结果与归档逐段比对，六个错误回执均未被采信。诊断恢复成立，独立影子审批及线上有效性未验。性能数字仅本机同请求样本，未作生产承诺。旧版单点及摘要没有 substantive，另保留新版三路同值。106 个相邻日的差异指任务书候选状态个数与实际变化数，和试验预算分开。

证据提交只包含本目录，回退时在验收分支反向撤销本批证据提交即可，无业务或数据迁移。
