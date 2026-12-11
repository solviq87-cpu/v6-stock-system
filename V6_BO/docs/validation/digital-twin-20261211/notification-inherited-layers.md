# 原62.c/e/f与70：已验证通知层的分层复用

这是固定e10 `e10ffff165ddfa5db4e9c57930ea8613c149f957`源码和原CI精确pass行的复用，不是新的通知实验。原job [149852928363](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/48746821447/job/149852928363)完整15331/15331的既有回执保留；本次从6个原测试文件绑定67条精确通过行，**没有重跑JS、队列或小测试**。本地产物提供C/D解释依据，不签生产或设备回执。

| 层 | 已有证据 | 适用边界 |
|---|---|---|
| 共享feishuq | 优先级/FIFO/200上限/间隔/有限重试/看门狗 | 本身不按文本去重；beforeSend是调用方接口，不是统一TTL |
| 手工持仓风险摘要 | pending-unknown预留、本地持久去重；原报告15秒及发送阶段复查 | 独立CLI→fetchImpl；server未调用此函数。不能套到全部风险通知 |
| 共享transportScheduler | 同机器人1200ms开始间隔、不同机器人独立；不等待另一lane回执 | 只共享开始容量，各lane仍负担自己的授权/时效/回执 |
| OTP安全lane | maxQ20/retry0/guard10秒，P0、精确expiresAt/当前challenge/主实例/通道复核 | server.pushVerifyCode专用；不是市场股票风险通道 |
| 助理/业务私密queue | 原review一次性能力→pushAll→feishuSendPrivate→_fsPrivateQueue；共享scheduler | P0不能单凭标签获得豁免；业务queue不是OTP独立queue，活动job/补发仍占槽 |

手工摘要的gateway-accepted不是设备收到；deliveredToDevice:false表示没有设备送达证明，不能解释成设备确认未收到。其15秒是该手工报告/发送合同，不是所有消息共同有效期。

OTP与业务私密通道共用transportScheduler，但拥有不同queue实例。原“hung普通回执不挡OTP下一安全时隙”的测试不能升级为“重大市场风险也能越过业务queue当前普通job”。助理授权测试中的P0为A08 system_alert受控工程样例，不能替原市场风险producer批准、归类或验收。account_otp被助理发送能力排除，不能把两条授权路合并。

新洪峰的20条P0最后一次模拟尝试在24000虚拟毫秒；该情景没有正式时效hook。20次内存接受不等于20条正式风险全部有效发送或设备收到。悬挂案例10秒TTL只是实验beforeSend；既不能升正式policy，也不能倒过来用手工摘要15秒把全部queue判为过期。共享queue重复文本样本不证明上游系统不去重。

原62.c仅继承手工摘要本地身份去重/unknown预留，正式各producer/跨实例/跨通道完整去重仍待C/A；62.e分别继承手工15秒、OTP expiresAt、助理当前授权到期，不认证统一市场风险TTL；62.f仅继承优先级、OTP独立lane及业务P0接口，真实重大市场风险来源、当前业务槽位、时效与全链交付仍待原owner。70.a/b没有本轮极端市场+网络+积压+存储+通知同时故障的新组合实测；70.c本投影未触生产，不代签其余故障测试授权。都不把组件通过签成原条款完整完成。

JSON保留14份原源码/测试的Git blob与SHA256、原server/CLI接线摘录、逐条CI原文/行号、CI源提取文件摘要与原完整回执链接。原完整pass提取文件在scratch，本JSON固化选中行；若后来缺原提取文件，工具会明确其不可用，不虚构重新认证CI。源码身份与测试声明可从冻结Git重建。

原C负责正式producer语义/业务接线与发布，A负责安全OTP/授权及真实生产安全，D可复用本JSON作正式展示；本线不修核心或新建平台/UI。原8个scan-limit负载文件逐摘要保护，未修改registry/rootdocs，零费用、无采集/通知/账户或生产操作。

复核：仓库根运行 `python3 V6_BO/docs/validation/digital-twin-20261211/notification-inherited-layers.py --check`。它只读本地Git和文本，不执行JS或旧测试、不联网。首次投影的JSON/MD采用独占创建，已有产物不能覆盖；实际运行退出码由本次工具回执报告。
