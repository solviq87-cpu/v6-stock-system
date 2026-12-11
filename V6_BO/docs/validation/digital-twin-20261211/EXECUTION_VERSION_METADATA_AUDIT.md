# 原08/76/77/78：版本核验与接续清单身份分层

本审计只读固定461a287c及其Git历史；没有运行原verify-execution-version、市场、策略或压力实验，也未修改旧check、receipt、工具、RUNBOOK或冻结候选。

## 已证明的修改链

|修改提交|该版本RUNBOOK SHA256|实际含义|
|---|---|---|
|44300952|`5f1e7520200593850c054b816e03ccefd92a9639309be5ef0342f95a971295d0`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|df57d538|`fa9fc6065372402c9ca6292d4a4babad1254671dd80465cc57b416a7de75f63b`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|39a85098|`a3ad9dad8194305586ab33bf94aef18164ed13557751954fe569d8135a786c7f`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|13a9ade5|`3894eba5bc11475725baabb4f1ad51f5802443ee38a8b2f0318f21750d933857`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|aaf57861|`5927eb7dd1c1a904ad029b0b7961085b5e85a57e2723ca04e27492bb500ecc71`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|b72d8cb4|`eb9a4dd31d283707bb733d7f1a1905358a518f1bee850c1d8e2c5f41ece80f56`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|37c3633c|`e83cb108d3870b39e01c1d4ed2963a6ce4b8ca76683bf22e55b87bc7d8493986`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|5a7feee1|`5354fe87a3b2880bea998a0d3e92a9db1170095df2aeb8e1097c443f3d3aa485`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|
|648f4450|`5defb7ca3202d4da95f68d31f38be73fb7aeb15e18eb886b033a5bcfed786a19`|该commit真实文档字节的维护清单绑定；不自动证明新增命令运行|

07头继承37c3633c的e83cb108；5a7feee1改为5354fe87，648f4450改为5defb7，566及482仅继承/绑定后者。每次值均与同commit真实RUNBOOK一致，旧字节保存在Git。482并非原check清单改值者。

原`execution-version-receipt.json`九阶段始终SHA256 `1e13f09d036c5350c8b51842948478f1d672d41e77db19e87dc732f6d5026399`，记录时间2026-12-11T08:49:32.689634+00:00、692文件及原源码指纹不变；原verifier工具也始终同字节。没有发现本差异改变行情、收益或原重建结果。

## 真实性缺口

`execution-version-check.json`同时放command/exitCode0和随RUNBOOK更新的文件hash，实际被作为可维护清单沿用。原verify工具只从Git重建旧source并核保存产物，打印verified/sourceFingerprint/storedVerificationAt；它不读RUNBOOK、不写check清单。因此“文档hash改值”不能解释为该命令自动生成的新运行回执，也不能据此说原验证器核过该文档。

各stage是否又运行过原verify命令仍为unknown。定向Git与scratch检索未找到每stage新stdout/时间/run-id的独立绑定，不能因此推断绝未执行，也不能补造已执行。Git提交时间不等执行时间；本审计没有独立认证原08:49运行时间真实性。

这属于维护清单与历史运行证据混层的真实可解释性/追溯缺口，不是已证明市场收益伪造。若把各stage的同command/exit0当新增运行或把旧回执身份视为可变，则该叙述不能验收；原77/78全条真实性不能据此签收。

## 必要接续

保全上述全部Git版本，原重建receipt与工具不改。后批仅新增分层metadata：原08:49源码重建身份、各stage接续文档绑定、新只读核验运行身份分开。旧文档按固定Git版本核hash，当前RUNBOOK另绑；不要重写旧check来让当前文档看似被旧运行覆盖。需要新运行证明时须新run-id、真实完整stdout/stderr/退出与时间，并标零市场计算；本审计没有做这次运行。

新CI若通过，只能证明它实际校验到的保存证据，不能反向填补每stage丢失的原stdout。当前461冻结及旧文件未动，是否阻断其合并由原owner按上述真实性边界判断；不能扩门禁或抹历史掩盖。

机器可读阶段Git blob/SHA及局限见[execution-version-metadata-audit.json](execution-version-metadata-audit.json)。复核只需对所列commit:path执行git show后sha256；缺对象明确失败，不拉网，不替换历史。
