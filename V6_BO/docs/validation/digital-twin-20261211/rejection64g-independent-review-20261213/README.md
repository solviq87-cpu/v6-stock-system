# 原64.g：拒绝不合格数据的独立只读复核

原句为“验证系统拒绝不合格数据”。本次支持在下述已执行原消费者和明确控制范围内验收64.g，未见本条范围内阻断。不把它改写成“识破全部污染”“统一全系统门禁”或全市场/生产效果。

文档基线61144030251fa5af5178be07d6c922ffdccc18cd；原执行测试源码e10ffff165ddfa5db4e9c57930ea8613c149f957。独立读取固定Git对象后，8份test/src逐字及SHA均与dev9445d498c973ee3c6e62f214c90fa1f05d7fc37c一致。精确字节长度、SHA、原CI literal和断言范围在[review.json](review.json)。未声称存在未找到的源码gzip快照。

这里明确只有上述8份拒入src/test整文件逐字未变，不是9份，也不等于完整当前依赖闭包认证。另一个实际依赖`repair-pattern-observation-reader.js`整文件已变化：顶部fs改为bounded-evidence-json导入，`readPrivateFile`实现替换；原e10和dev9445不同SHA在review.json的dependencyBoundary中分别保存。定点diff未涉及`inspectRetainedDailyResponse`、`verifyRequest`、`sourceRows`函数体。原source audit传已读raw字节进入该pure inspector，此路径不调用`readPrivateFile`，不借旧CI认证当前私有观察读取分支。独立的minute/center拒写控制不依赖此reader；本条件无需扩大成新全闭包认证。

|原CI通过行|实际验证及证据性质|
|---|---|
|11917|真实已留存Sina/Tencent档案的原audit/inventory合法正对照。只是来源比较，不认证独立效果。|
|11918、11919|在真实留存响应/回执的隔离副本上改规范值、raw、单位或请求证券身份；原source audit剔除坏源并保留另一有效来源，返回partial。不是全系统一概清空，也不是新采集。|
|5401|合成分钟输入经过实际saveMinuteBars：错5m时槽、午间、qfq、lots、secid、小数股和冲突重复在分钟归档发布前抛错、minutes-v1未创建；合法1m/5m随后真存真读2条，后续冲突不覆盖首价。|
|1694、1695|合成provider形状资料经过实际normalizer/auditCenterInputs：HFQ冒实时、重标、错身份/顺序/金额、伪造历史receipt或未来时钟被拒；合法未复权15秒对照可准入。canTrade仍false，不是执行交易。|
|1709|用fixture provider实际写原center history档案，再改价格破坏hash或从symlink根读取，实际read消费者拒绝；不是仅检查字段/flags存在。|

上述7行来自已保存e10通过行子集，原完整CI run48746821447/job149852928363。这里只继承原执行，不重新运行测试、市场、旧五股或原污染组。

## 必须保留的旧失败

原污染研究14个扰动中，数值成交量放大100倍而单位仍谎报shares的例子未识破，继续保持失败。原DATA_CONTAMINATION、结果、运行和修订回执不改；本文件没有把该失败改绿。这限制了真实性/全面识假能力的主张，但不抹去上述实际存在正反对照的有限拒入验证。

可签proofLimit：已验证原来源审计、分钟归档和中心历史消费者在枚举的不合格输入上拒入，并有合法对照；不证明所有数值谎报、全部污染、所有入口或生产均能识别，不新增统一门禁，不授予来源许可或交易资格。

本复核只保存结论及原件身份，0新业务、0新测试、0市场回算、0网络、0canonical/core/旧产物修改。原62.f重大风险仍需其自身private queue证据，OTP另lane不替代；本轮不重新复核该项。验收登记和whole item仍由root依原条件处理，本文件不改表。
