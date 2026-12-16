# MUSE 当前后台接口规格入口

当前后台源码基线 `d4300fc7eadb4b5065aab0a9ab23c1dadfd876fa`，本次归集候选代码头 `a94b2cc78f263b177b88fc70558b9e0fda70b5f4`。V6_BO/server.js SHA256 `58da88076e79f58ee37ba967a4d78ee27a2e15dd6e1b796f78408df7e0f5b028`。完整机器接口索引继续使用原 [API.json](API.json)；其中identity为历史快照，当前身份和合同补充以本页为准，不复制重生成原接口索引。完整逐路由、权限、参数及返回说明继续引用 [API.md](API.md)，原件不改；原源码行号属于旧快照，按路由和当前源码定位。

原162路径、195方法路径组合、117功能映射、32个页面声明路径均继承；从原交付快照到当前后台的server.js差量未增加或删除HTTP路由。268条字段记录见 [fields.csv](integration/fields.csv)，不把字段索引当作全字段现场验收。

当前已合后台的合同更正必须一并消费：

| 调用 | 当前约定 |
|---|---|
| POST /api/holdings，action=mute | 行内必须传布尔muted；不可用mute、字符串false或缺字段替代。 |
| POST /api/holdings，action=setlocked | 必须传布尔locked。 |
| add、lock、update | add/lock使用item或原平铺表单，update使用data；布尔键为mute和locked。错键、冲突容器、隐式转换均拒绝；lock不可传locked=false。 |
| 持仓拒绝 | ok=false时不保存、不触发同步/通知。UI必须核业务响应并回读，不以HTTP200作成功。 |
| marketRecovery.lastArchiveMemoryPressure | 可空诊断；bytes、stage、availableBytes、heapBytes、systemRequiredBytes、heapRequiredBytes。stage为read/write，其余为字节整数。成功、其他错误和换日清空。该字段不证明供数或归档恢复。 |
| 人工账本后台投影 | 已沿原主实例授权队列及提交前许可处理，UI不新增调度或绕过权限。 |

权限、OTP、受信设备、expectedRevision、冲突和写后回读均沿原接口。推送受理、终端收到及页面展示分别记证据。复盘按1/3/5/10/20交易日定位，缺档、未到期、失败与零值分开。

接口范围继续以 [SCOPE_CLARIFICATION.md](SCOPE_CLARIFICATION.md) 为准：通用实验强停、全通道总开关、量比/证据分独立订阅不新增为本轮任务。未支持的选项不得显示已保存，也不由MUSE伪造后台结果。
