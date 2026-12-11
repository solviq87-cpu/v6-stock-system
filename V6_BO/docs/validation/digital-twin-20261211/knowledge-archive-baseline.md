# 原55：真实封存的未知结论能否保留并复用？

本组沿[原DTL55/共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618144130)。原知识索引是已有私有workspace的索引，没有新建知识库或训练引擎；仅新增离线控制和派生证据，不改核心、正式策略/UI、账户或生产。

原来源是2026-11-30单股600000/腾讯未复权的完整analysis事件。220957个原字节直接解压复制到全新0700隔离目录，文件0600；没有重新构造analysis、收件时间或首次可知时间。原四体系均unknown，综合判断insufficient-evidence（证据不足）保持不变；不是成熟forecast或五形态汇总报告。

## 先查重，再用原合同

定向核查原knowledge-index/store/storage-review/decision及L34/L35测试和live-intake/replay：旧知识生命周期为合成fixture；Nov30旧真实回放只读workspaceView/16 attempts，没有登记知识。本次未定位同一完整真实档案的知识生命周期实测；这不是对全部间接路径的穷尽声明。QS的成熟效果缺证继续保留，不能以一条可登记记录补齐。

原saveKnowledge只接受合格analysis或成熟problem。它允许保留未知结论，仍检查原完整性链、版本、来源引用/收件时间、身份、时点及后续修订；beforeCommit只授予本新私有工作区的实验编辑，不是生产授权。任何拒绝/意外错误保留原输出并停止依赖后续，不补字段绕门禁。

编辑validUntil预先固定为本组真实登记时刻+3000ms；**仅为本合成知识编辑期限，不能作为行情时效规则或生产默认值。** 不修改系统、父进程、child Date或Date.now；最多等约3秒自然到期。

|实际控制|状态|
|---|---|
|原字节导入并由原store验证链|observed|
|原未知结论登记|observed|
|同请求幂等、无新增重复事件|observed|
|当前知识索引保留未知/证据不足|observed|
|原历史截点拒晚登记及当前证券/来源/复权范围|observed|
|另一个Node进程重新读取持久记录|observed|
|自然到期后失效、登记时历史仍保留|observed|
|撤回保留事件和登记时历史|observed|

实际组状态：`observed-all-declared-controls`。真实外层退出码 `0`，wholechild 3.208042秒，退出后wait4 maxRSS 62180 KiB。不是整个主机上限；该值是本wrapper/Node及其已等待后代的退出后rusage，非各进程同时内存之和。

原Nov30决策截点可用知识 0 条，晚登记排除 1 条；登记后同身份可用 1 条。异证券/异来源/异复权可用分别为 0/0/0。知识在12月实验登记，不能倒填11月历史判断。

自然到期状态 `expired`，当前可用 0 条；原登记时投影仍为 `current-research`。

随后撤回状态 `withdrawn`，当前可用 0 条；私有事件 3 条（原analysis + 一次登记 + 一次撤回），没有删除失败或原事件。

原来源字节保持：`True`。独立重新读取进程只读已保存journal，没有重新计算模型或市场；其原stdout/stderr、真实退出/信号在结果保留。若重读失败不能称持久化通过。

## 真正证明与未证明

本组是**真实原封存判断 + 合成编辑生命周期控制**，不是新的真实市场样本或训练。原档案120根历史日线不等于120个独立策略样本；训练次数0、独立成熟效果样本0，canTrain/canTrade/canNotify/autoPromotion均false。原sourceAuthenticityVerified=false不被登记操作变成true。

若全部控制通过，只证明这一个原档案可由原API持久登记、检索和按范围/时点失效；不证明知识提高收益、策略有效、全部知识种类/失败实验完整、真实学习闭环、当前生产消费、永久免费运行或长期主机可用。四类成熟样本、样本外、环境/策略完整研究及C/QS/D/OPS原责任不因此收口。

单控制组先经原kernel seccomp禁网和负控制，再exec Node；256MiB old-space/15秒外层/CPU5秒/core0，研究可选文件变量移除。第二个Node重读进程继承禁网和限制；没有行情/模型采集、真实通知/交易、生产操作或新增费用。该内核禁网探针只是本地拒绝负控制，不是市场请求。

## 原身份、版本与恢复入口

源码基线 `04dbd481561cb0ea68fd33f5f521d1aeeed95f98`。预声明源码集合明确包括src、strategies及根analysis.js/myrules.js/bazi.js；运行实际require.cache列出的源码必须落在集合内，前后SHA/Git blob一致。工具执行时未提交，后续Git保存不改变当时源码身份。

原压缩SHA `5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8`；原解压字节SHA `2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67`；原event hash `67bcb3e42d79e372e96e42b6cd6b143f9bc868e74d06de529baff2e65757a3ed`。seq1/rev1/recordedAt 1796043950980，未按本次时间重造。

私有journal保留在运行时新建的0700父目录内；公开只保存其文件身份、计数和哈希，不复制原事件、知识journal或完整结论内容。确切私有位置和恢复元数据留在该私有父目录的recovery.json；本地临时环境保存不等于远端永久备份。原唯一来源仍在原live-intake/archive，不重复公开资料。

```bash
python V6_BO/docs/validation/digital-twin-20261211/knowledge-archive.py --check baseline
# 若原私有目录仍保留，纯哈希核对已保存journal（不执行知识API）：
python V6_BO/docs/validation/digital-twin-20261211/knowledge-archive.py --check baseline --private-parent /实际私有父目录
```

`--check`只核原字节/哈希、固定Git源码、stdout解析一致性、派生断言与中文渲染，不重跑JS、知识编辑、等待、市场或网络。新执行只能显式新run-id且源码仍为原基线；O_EXCL拒绝覆盖旧结果，失败不自动重试。
