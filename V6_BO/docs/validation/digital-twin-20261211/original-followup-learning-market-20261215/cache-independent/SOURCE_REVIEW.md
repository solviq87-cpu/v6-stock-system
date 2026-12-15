# PR1118原范围只读源审

准确head `d2d1b27fdd179be6da7c2ecc0591d50e7c3d38ce`，base `9df37edf`，独立只读worktree `/workspace/pr1118-readonly`。实际8文件、335增/2删，两个工程主题及其SW/回归必要依赖；不能按标题另开验收专项或增加80/452分母。

新增SSOT包装确实复用旧audit，新量额扫描确实复用原daily-turnover-sanity，并保持只读。**新增扫描仍缺单位/复权适用范围判断，不能直接将任意存量导出当raw CNY/shares/unadjusted比较。** 建议修清此点后再用于存量错量结论；本线没有访问生产缓存。

## 需要处理的具体项

**P2：turnover-cache-audit.js:33忽略显式单位和复权。** 人工纯函数核例：10lots×100股、amount10000、low9/high11应是VWAP10，实际报1000/outside-range；amount1、amountUnit=CNY10000、volume1000应10，实际报0.001；qfqOHLC也被当raw列疑似。报告还丢失这些单位/basis元数据，处置者无法区分不可比与真的量额异常。没有原值改写/生产破坏，但疑似计数与CLI退出2会误导核查。只读边界应把明确不可比/未知单位单列，或在真实已声明换算合同下作派生比较并保原值/单位；不能盲换算或删除缓存。

**继承依赖条件：SSOT包装应保ROOT新底座。** 新quote-ssot-diagnostic.js:16只调用旧audit，没有重复写比较器。准确PR头的旧audit仍把同价qfq/raw、显式非法basis及非法02/30ISO判consistent；相同三个核例在ROOT当前底座均unknown。ROOT已有相应修复，正常合并应继承它，不需要作者重做原修复、更不能复制旧底座覆盖。新包装不能仅凭本PR单头宣称这些语义已完整。

**正文过时：** 最终files包含public/sw.js，缓存名b346bbd08039改为fb4ecaa36978；body仍说不改public、stalehash不在本PR范围，并据此断言browser无影响。应围绕最终8文件改写正文/回滚/准确验证范围。SW只读--check在此头通过；ROOT组合public资源变化后须按组合重新生成，不照搬单PRhash。DEPLOYMENT/HANDOFF由ROOT下一PR集中更新已有授权，不为文档协作另问用户确认。

## 原ID映射与差量

|工程内容|原编号及原句|维护和必要边界|
|---|---|---|
|SSOT诊断包装、CLI、可选health|74.d 识别数据不一致；依赖71.c 验证数据口径不退化|均原已验条件维护；同截点指行quoteAt，不是view.asOf/版本同次采集。新可选quoteSsot尚无server组装传入，未证明生产链或实发。|
|量额缓存只读疑似清单|53.d 区分数据异常；复用74.d；单位/复权资格依赖64.b/64.c/64.g|不是错误量根因认证或下游拒入/隔离执行。新CLI只读不等已完成真实存量核查。|
|新tests及SW生成哈希|上述两主题的原73.a/73.b回归复用必要依赖|不单独扩第三主题/分母，不重开原已验条件；单PR哈希不等组合门禁、浏览器或生产验证。|

## 可继承与尚缺

源码层未见新写盘/网络/删除/修复报价或进决策链。诊断保asOf、snapshotVersion、行内来源；仅conflict能alert，time-skew/unknown不另告警。health只出固定标签/计数，不出供应商正文或个股行。量额扫描在明确原raw合同下可继承数值、偏差排序与summary。

真实三视图生产者仍待原C接线：generic输入至少2个任意命名view，不能将提供子集consistent说成三视图齐全。generatedAt是报告计算时间，不是原价新鲜证明。server现有health调用并未传quoteSsot，因此“health模块已有生产caller”与“本新增分支已生产接通”应分开。

本线只做8文件/依赖/调用方静态审查、9个人工纯函数核例、git diff --check和只读SW hash。未跑全量、浏览器、生产、存量缓存或旧市场研究。所给PR scope快照中CI全success是原快照信息，不冒本线重验；作者旧本地38失败需继续按真实头与层次记录。纯函数核例及8文件字节身份见同目录JSON。

限定继承原74.d/53.d等已验条件的工程维护，不增验收分母。新增turnover单位/basis资格缺口修清前，不将此工具用于任意存量缓存的错量结论或处置；SSOT层合并须保ROOT已修底座。正文/部署协作按最终8文件范围完成。
