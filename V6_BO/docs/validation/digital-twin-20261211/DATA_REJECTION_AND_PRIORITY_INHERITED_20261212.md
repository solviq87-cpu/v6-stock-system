# 原64.g拒入能力与62.f优先通知：原证据只读继承

固定只读观察基线`61144030251fa5af5178be07d6c922ffdccc18cd`，dev`9445d498c973ee3c6e62f214c90fa1f05d7fc37c`、候选`70479e5ef541ace600e0dea5d474b3a7b09f4f13`。本次测试/业务/市场/消费者执行均0，未改canonical/正式策略/通知/生产；原452句和此前结论不重写。原CI固定e10/run48746821447/job149852928363；精确pass行和源Git/blob/SHA见JSON。没有定位这些源码对应的既有DTL gzip，不虚构另存快照；使用已有精确Git对象，原passed-lines.gz已有保存。

## 64.g「验证系统拒绝不合格数据」

支持按自身原句继承有限实际拒入能力，待root及独审定夺；不是先签或正式全系统认证。此前只看14扰动的逐层13/14，未把原已经运行的存档/研究消费者拒入控制合并评估；现在补充原证据，不改任何旧原件。

|原CI|实际拒入/拒写与对照|限度|
|---|---|---|
|ok 11918 - tampered normalized Sina values cannot enter inventory even when the original raw hash still matches|真实原Sina归档临时副本规范化close+0.01，raw原hash仍匹配；实际auditRetainedHistorySources返回partial、providerRows120、sina-normalized-rows-conflict。规范化值/原raw不一致被排除，未把失败源冒补为有效。|audit函数实际被调用；inventoryFiles/后续archiveVolumeReplay调用/核验同sourceAudit的接线另为源码事实，不冒本tamper测试重新运行inventory。|
|ok 11919 - changed Tencent raw response, unknown units and different request identity fail closed|真实原Tencent raw副本价格改99、receipt units.volumeMultiplier改1、requestUrl身份改另一代码三控制分别返回partial，source拒绝而非变合格；原另一源可保留。|已冻结原数据/回执受控副本，不认证真实供应商造假、原外部许可或任意共谋篡改均识破。|
|ok 5401 - archive rejects wrong interval, identity, unit, adjustment and conflicting duplicate before any write|真saveMinuteBars对错误区间/午休、qfq、lots、错secid、小数volume、同窗冲突重复直接throw，minutes-v1目录仍不存在；同函数合法1m/5m两行实际保存/读回2，后来冲突计1且旧close10保留。|人工5m/1m fixture；只签该原入口拒写，不冒真实分钟完整性/全市场/全部格式。|
|ok 1694 - typed HFQ history cannot enter live execution, relabelling fails, and original 15-second unadjusted gates remain exact|原normalizeEastmoney/normalizeBaoStock与auditCenterInputs实际拒HFQ进入liveExecution，改adjustment:none仍invalid-historical-receipt-evidence；真实fresh对照admittedGroups1，超过原15000ms则0/stale-live-evidence。|provider-shaped人工fixture与sampleSet real标签不是市场真实数据；15秒仅该既有live入口合同。|
|ok 1695 - wrong securities, adjustment claims, unordered days, unknown amount and future receipts fail closed|错证券、错误复权声明、乱序日期、缺成交额原normalizer throw；篡改periodEndAt被auditCenterInputs拒invalid-historical-receipt-evidence，未来回执拒future-or-backdated-time。|原研究准入，不等正式交易/历史效果认证。|
|ok 1709 - hash corruption and symlink archives fail closed instead of silently returning empty research|真collectCenterHistory先形成档案，再改admittedBars.close=88；真readCenterHistory抛完整性，symlink root也拒，故障未静默变空研究。|受控本地文件篡改，非真实生产存储事故根因。|

八份明确拒入源/测试文件e10与dev9445/观察基611逐字相同；第九份repair-pattern-observation-reader.js是实际直接依赖，whole-file已有变化，不能借旧CI认证当前reader/新private-read分支。精确Git diff仅fs import/readPrivateFile改为shared bounded reader；verifyRequest/exactShares/sourceRows/inspectRetainedDailyResponse四个命名静态函数体字节未变（JSON保存SHA及diff），只是有限静态不变量，不冒当前整个依赖闭包动态验证。原e10当时执行的控制仍保其历史身份，另minute/centre实际拒入不依赖该reader；只继承这些具体方法，不借当前整个CI、真实全市场或效果结论。分钟bad-row在原saveMinuteBars写前拒绝；raw审核按原source/单位/规范化数据保持身份，不是只检查参数存在。部分失败保留为partial/未知/缺项，不偷当0收益或市场风险。

**原失败不改绿**：旧data-contamination-guarded-result.json的numeric-unit-lie仍结构/声明/执行口径层通过、120/120时点可见，容量74500→100000。它是绕过raw-source审核、直接将内存volume乘100仍谎称shares的分层探针，现有数值检查未识破；这条真实边界保留，不称被修复、不要求无输入证据也能识别任意造假。原档11/30收件时点、09.a用途许可及非完整PIT限制全部继续。

## 62.f「重大风险通知不被普通消息阻塞」

**暂不支持**。P0排序pending不等于越过已活动普通job；当前feishuq仍在running时拒绝drain，明确限流后直接重跑原job并占槽。当前participation critical风险在原sendPrivate传P0，但server仍导向同_fsPrivateQueue。不是因为没有真实飞书收达而挂起，而是已有实际反例与现源码接线相符。

原5×5000洪峰：普通正常时首P0在1200虚拟ms，普通两次限流则5700；普通hung直到25s guard标unknown，风险在26200ms被**实验**10s beforeSend TTL拦，尝试0。虚拟ms不是实测网络延迟，实验TTL不是正式policy。独立Python原回执已核，不重跑。原e10 CI6535“同机器人ordinary与OTP lane共享1200ms开始间隔，不等ordinary回执”、6537“P0占下个安全slot”都有效，但OTP是独立queue实例；不能替本业务风险通过同一个ordinary queue解除active阻塞。

唯一正式修复owner为C原通知/参与生命周期producer与私密接线；A复核权限/OTP/安全边界。最小候选是审核后的真实重大风险在现有queue/scheduler机制内获得不被普通回执持有的dispatch接线，保原1200ms平台间隔、私密目标、authority/revision、档案准入、去重/回执/时效/beforeSend；不能仅凭P0标签拓权。DTL不新建队列、不改正式consumer/TTL；待C明确候选才设计原受控sink验证，旧queue重跑本身不能解除缺口。

JSON逐条保留旧64.g/62.f原对象、原failure数值、精确源身份、CI literal及既有产物bytes/SHA。该文档不是新实验报告、不扩大新专项、不认证供应商/生产/全系统SLA，零新增费用/采集/实发。

修订说明：dfb44原JSON已如实标reader两项same=false，中文把8误写9；本次据此更正，不改旧Git/CI/原实验或原unit100失败。
