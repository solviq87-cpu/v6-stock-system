# DAT 原 30.b 与 30.h 独立复核

**两句均有足够证据提交有限研究验收。** 原 30.a 极端结束、30.c 资金、30.d 板块、30.e 成交量、30.f 核心股、30.g 策略信号和整 30 均不随之签收。复核人只做独立算术、身份与候选实物核查，未重跑 DAT 的业务研究。

## 按原句判断

- **30.b 分析市场广度恢复顺序。** 同一来源同一统计范围的 12 个交易日全部纳入。首个负净广度日 11 月 20 日为观察锚，11 月 23 日短暂转正，24 日又为负。首次保持的非负净广度出现在 11 月 27 日，距锚 5 个交易日，11 月 30 日才确认。11 月 27 日不能声称当日已经知道下一日能保持。旧参数名 troughDate 仅承载观察锚，不证明极端已结束、实际谷底或各维恢复的先后。原 30.b 对广度自身的恢复次序已有实证。
- **30.h 产生可验证市场恢复研究候选。** 主研究原 projectRecoveryResearchCandidate 实际产生仅依赖 breadth 的候选，status 为 pending-qs-ruling，validated 与 autoPromotion 均为 false。核实返回的假设、目标、反证、预算与方案一致。首次两日确认后下一交易日是否仍非负仅检验一次。12 月 1 日有效 5,573 只，净上涨家数 −2,371，净广度 −0.425444，直接反驳该候选。原句要求产生可检验候选，失败案例本身满足可检验性。结论限一次窗内反证，独立样本数为 0，不证明有效性、样本外表现或批准采用。
- 原 30.d 首日 9 个主题名没有一个在全部 12 日重现，缺席不计零。30.f 锁定首日最高 3 进 4 层全 3 股，即便只按后日任意同代码 change 字段做宽松上界，只有 3 天三者俱全，不能证明真实核心股或连续可比序列。**勘误**：DAT 初版 makeRow 将这两个未签投影的 source 也写成了涨跌分布，真实通道是 index.themes 和 index 的梯队、主题、信号记录。本附件按真实通道说明缺项，保留初版字节。误标未触及 30.b/h 实际采用的 index.distribution。
- 12 份档案无法证明极端结束与策略恢复，没有同日历下可比的资金净流、股数或手数成交量与冻结策略信号。DAT/C 及对应研究责任线可按各自原始证据分别解除这些缺口。净广度自然零点只表示上涨与下跌家数相等，未设正式交易或验收阈值。

## 复核证据

[独立整数运算](independent.py)按固定日历核对 12 个归档共 1,375,576 字节、来源、原交易日、收盘与档内首知时钟、11 桶计数及恒等式。采用精确分数与整数符号，逐日穷尽未知股票全涨或全跌时的上下界。[结果](independent.json)的净广度符号为 `-+---++-++--`，各日缺额均不足以改变正负。有效分母随日变化，只能代表来源每日有效统计。11 月 20 日记录的档内首知在 22 日，27 日记录的首知在 28 日。12 月 15 日获取的派生档不认证历史独立可知。方案披露 12 月 7 日此前已读。

[版本核实](verify-revision.cjs)按原采集器规则排除 knownAt 后复算 revision，[12 个版本](revisions.json)均一致。完整字节的 SHA-256 另外比对，revision 一致本身不证明时钟真实。[候选实物核对](compare.py)使用 DAT 已有输出比对所有日期、数值、界限和版本，独立复算两层指纹及检验结果，全部通过。序列指纹 `511c0f3a8108f670504eef5c02c7a55cd09e40e78d3341b355f06ecf5a831af0`，候选证据指纹 `3ad93cd0ab2d75870125b088e9b6a2e4b0b954681608c2cb7339f1bfb36ba330`。

核对使用主线授权副本与独立树。此目录原样保留执行过的检查脚本和输出。原执行位置为工作区 recovery-evidence/market-30-check，父级的 dat-breadth-review 及 dabanke-existing-originals-readout.json 提供已固定的输入。独立树 next-market 的源码基线为 `88d6c5b29a8d8fd5e4e697565496e77cf9b1bdf8`。脚本仅限原私有复核环境，仓库未保存私有流水或供应商原件。

|核对对象|SHA-256|
|---|---|
|预定方案 RECOVERY_30B_PLAN.json|a2b92d1cb94fb86daea37a096de39cee4b73880ada3994bfbc47d36e18e63bf7|
|原 12 档映射|da490e208e7c5c74fa36c7b573ea24750dcf6e4e17edc383ffd7f786a988d063|
|observed-market-regime.js|1278ac4c3f0c4de9f7e18aaea787027726126ffaa7f789b23b51cbbe052455ca|
|DAT 驱动 recovery30b-held-originals.cjs|dd720901656649ffad6b7cd87bf140e26386408466c2db394c06e91642c06eac|
|DAT 结果 recovery30b-held-originals-result.json|f54d783f8c56df01f51484710c394b7e6aedeae05e803183ebc315dbdd76ea5d|
|DAT 勘误 recovery30b-source-label-errata.json|aa6a7a1c7d1a90a664c6cf23709820008241db004e84fcd469160aedf4bcf60b|
|独立检查 independent.py|e10a4bbccd24740ed6bb5ef0b4eb720ff655256e5066e0061bda8ca1a7461102|
|原件版本核实 verify-revision.cjs|2423a9763a3b9d61632b0308a85f2ad64670ef24e081414f5146737fa1ed010d|
|结果核对 compare.py|1a4157be1d62a67f4b85829f351d93697cc9b90f6d42064751fce060f28ef9f5|
|独立分数与时钟 independent.json|d2468059c7056f9e1be0af76ecf4c0c9a18e00358658db36eca5441a0ef6eea4|
|原件版本 revisions.json|1926f7b29c4cc97a1831337230e62bf7fdf2d2187dd27d791eec9d103a6017de|
