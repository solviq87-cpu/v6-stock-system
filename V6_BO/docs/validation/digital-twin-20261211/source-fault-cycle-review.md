# 原63/24：7轮实际结果的补充只读核验

**唯一业务组成功；原只读checker没有通过。** 业务child exit0，7轮已真实执行；原checker在间接公开配置清单处KeyError，失败、原工具、plan/result/receipt及主中文报告原字节全部保留。不要继续使用主报告中旧check命令作通过依据，改用本页的另名只读入口。

原1689项事前/事后指纹范围是代码及选定静态资源，不包括间接加载的data-source-registry-2026.json。child末尾记录的71个require.cache路径哈希，是退出前从磁盘读取的文件字节哈希，**不是require时字节、导出对象语义指纹或运行全过程认证**。其中70项属于原事前清单；遗漏配置48039字节，退出前文件SHA与固定Git源事后比较相符，但该配置当时加载内容的独立证明未记录，不追认为旧checker成功。

## 实际行为

|原链阶段|mode|注入fetch次数|
|---|---|---|
|主正常准备|primary|1|
|主503、备正常准备|fallback|2|
|同轮主备顺序超时|cached-degraded|2|
|同轮双429|cached-degraded|2|
|冷却内停发|cached-degraded|0|
|到期后主坏JSON、备来源不符|cached-degraded|2|
|相同合法主包恢复|primary，updated=false|1|

两个原AbortSignal默认12s超时，实际单调耗时分别12000.148794、12000.147951毫秒。超时期间原now参数没有推进；冷却到期才按原now接口推进60秒，二者不混称。整组24.244327秒，无重试；退出后wait4最大RSS 46880KiB。

第4轮（冷却内）两家原restricted回执仍保留，注入fetch实际0次。这是原governor拒绝启动，不是供应商返回空数据，也不是已经联网恢复。第5轮两个坏包分别进入原quarantined，原旧缓存及其准入选择保持，stale=true、canTrade=false、verifiedLive=false。失败期间两份缓存SHA、inode、mode、mtime均不变。

第6轮恢复使用的是与首次相同的合成原始包：dataVersion相同、updated=false，没有新行情或新增bar；有新的合法接收回执和独立receivedAt，但firstKnownAt仍1739174400000，没有续期成更早已知。组前decisionAt仍不可读。所有包都含fixtureDeclaration、dtl-synthetic provider，原archive也只是这次合成方法档案，禁止并入真实行情/正式成熟样本。

原503和单429等旧控制只继承，这7轮共1组，不累加为7个新独立实验。0真实供应商请求、0市场/策略/paper/训练/通知账户/生产/费用；只覆盖本次链和坏格式类型，原63/24整项不签。完整38个私有成员仍0700本地留存，未宣称远端永久保全。

只读核验：

```bash
python V6_BO/docs/validation/digital-twin-20261211/source-fault-cycle-review.py --check
# 私有原档存在时：加 --private-root /原私有目录
```

该命令核保存hash/Git、原始输出解析、原计数、纳秒区间和可选私有原字节，不调用Node、消费者、原checker或任何新故障/HTTP。
