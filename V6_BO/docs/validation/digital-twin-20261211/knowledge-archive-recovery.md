# 原55：保留原知识并在Cloud之外恢复

本附件接续原55一次知识控制组，不改变原80范围。旧九文件保留当时的执行事实；本次补充两条可公开派生诊断的原字节归档和恢复入口，原000001行情事件仍只复用原有live-intake/archive，没有另复制原行情。

先严格只读审查私有000002/000003：8171/977字节，只含原知识API生成的身份、版本、期限、flags、四个未知结论、28条原条件反证派生摘要和9个引用。8个URL来自原公开来源的5个公共host，没有用户凭据、query、fragment或userinfo；没有私有路径、个人账户、原OHLCV行或逐条原价。两个reason中的3个小数token未匹配原bar的任何OHLCV数值，且无原价表述；摘要与引用逐字段等于原公开archive的派生。第一次宽泛正则对https的s:/和条件ID数字产生误命中，解析URL及限定reason复核后消除误报，没有修改任何字节。

审查字段/计数/结论保存于knowledge-archive-baseline-publication.json，未公开私有检查正文。gzip固定mtime=0、空filename、level9，并两次确定性编码一致；解压的字节SHA、event hash、sequence、recordedAt全部保留。不是脱敏重写的冒名原journal。

|公开原字节归档|原事件类型|原字节|操作|
|---|---|---:|---|
|knowledge-archive-baseline-000002.json.gz|knowledge diagnostic|8171|record|
|knowledge-archive-baseline-000003.json.gz|knowledge diagnostic|977|withdraw|

一次实际恢复把原已有000001与这两条原诊断导入全新0700临时目录，文件0600；先由原S.readEventReceipt验证完整三事件链，再调用原K的只读索引/决策查询。未调用saveKnowledge、重新登记、等待到期、训练、行情或模型。退出0，用时0.214186秒，退出后wait4 maxRSS 48576 KiB；原stdout/stderr、工具/源码身份和原结果回执保留。

|原时点读取|恢复后状态|当前可用知识|
|---|---|---:|
|原11月来源时点|尚未登记|0|
|本组原登记时点|current-research|1|
|原编辑期限到期时点|expired|0|
|本次当前时间|withdrawn|0|

登记时历史decision可用1条，当前同一decision查询可用0、失效1；三份文件读前/读后原字节身份一致。因此恢复保留历史，不把到期或撤回知识重新启用。该证明仍只属于这一原档案和这一合成编辑生命周期，不证明知识提高收益或真实学习有效；训练0、独立成熟效果样本0，sourceAuthenticityVerified保持false。

只读恢复核验与原字节一一对应检查已通过，见knowledge-archive-recovery-verification.json。公开保存的是这两条可公开派生诊断，并非完整私有运行目录；源码和压缩档目前仅本地Git提交，尚不能宣称已经远端永久保存或永久供数。

后续从固定版本工作树恢复到一个全新私有目录：

```bash
python V6_BO/docs/validation/digital-twin-20261211/knowledge-archive-recover.py --restore-dir /绝对路径/全新私有目录 --run-id restore2
```

此入口额外先拒绝变化的原行情压缩/解压字节、变化的诊断压缩字节、符号链接祖先和已存在目标，再调用原恢复工具；不覆盖任何已有目录。一次实际读回使用的底层restore工具及其原SHA保留不改，新增入口的字节守卫仅作只读核验，没有第二次恢复或登记。

```bash
python V6_BO/docs/validation/digital-twin-20261211/knowledge-archive-recover.py --check
```

该--check核哈希、固定Git源、原stdout解析、4时点和文件身份，不调用Node/知识API、不再恢复。原源API源码若变化应使用原固定版本工作树，不自动转换格式或升级旧知识。无生产、真实账户/通知、正式策略/UI修改或新增费用；原C/QS/D/A/OPS责任不变。
