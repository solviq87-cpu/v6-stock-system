# 首发接口范围核对

本页更正前次交付中对接口差异的首发归属判断。原始 API 和失败回执保留原文，阅读时以本页的范围判定为准。未新增需求或验收。

- 助理总开关原范围仅为已接入的助理生产者。独立风险、验证码和原通道管理分别保留。当前时段已准备消息的预览已属原能力，不要求覆盖全部通道的全局总开关或自选逐条发送前确认。依据 V6_BO/docs/validation/fayo-assistant-business-integration-20261130/preferences/ui-audit/UI_API_MATRIX.md 第 7、12、22–25 行。
- 原 117 功能只登记 backtestStart 与 backtestRead，见 docs/function-integration/tasks.tsv 第 39–40 行。原 452 条 07.a–d 的边界暂停与续跑已有原验收，不另造 HTTP 强制停止作为 C22、C30 首发条件。
- 原 141 的 A27、A38、B30、L37 和 Radar R21 没有列明量比或证据分独立订阅。当前单向价格条件按 fast-stock-watch.js 的实际合同接入。页面将正负双向幅度转换为单向价格，或丢弃预览、量比及证据分后提示已保存，属于明确的页面误报。MUSE 应按实际能力标注、限制保存并回读，禁止声称已保存不受支持的规则。

上述通用差异不再列为首发后台阻塞。已复现的锁页成功误报、外部字体门禁和双端真实集成要求继续保留。其他已核实的行情、决策、通知、复盘、归档与恢复问题按各自原条件验收。后台首发尚未签交。

## 原 09.r 与 15.b 的分期更正

原 09.r「研究行情异常导致漏选」和 15.b「验证风险识别、数据更新、策略响应和通知延迟」属于 DTL 隔离实验。两句均保持未验，研究部分跨期保留。原分期快照与 Excel 中的「2 条一期必验、16 条跨期」现更正为 18 条跨期、33 条纯二期，共 51 条原句未验。首发现行控制照常核验，未增加新的生产事件、额外实发或等待成熟周期的前置条件。

09.r 首发核晚价不可覆盖、撤销、扫描记录、拒因和缺数状态，见 src/server/opportunity-radar.js 的扫描证据与时钟处理、src/core/pick-producer-freeze.js 的拒因证据和 server.js 的留存身份及落盘成功后锁日。原研究仍需异常、漏选决定和影响因果的同一身份，缺席哨兵不证明漏选。

15.b 首发核现行风险否决、回执时钟、退避、通知权限和重复保护。src/server/feishu-delivery-audit.js 保留 attempt、receipt、settled，终端确认另列。feishu-archive-admission.js 对落盘失败保留未知且不盲目重发。原研究由 observed-market-timing.js 和 dtl-original-research-consumers.js 读取五时钟计算四段，缺段保留 null。SUGGESTIONS.md 第161–170行明确可后续使用已存的同事件回执。

MUSE 联验、新版本现场回执、真机接收以及 Radar-R24、41-F07 的发布后证明，按原交接顺序分别办理。实际在用功能缺陷、备份与恢复能力不因此免验。此次更正不提升原80/452计数，不授权部署。

## 本轮接口行为补充

持仓接口继续使用原布尔字段。行内 action=mute 必须提供 muted，setlocked 必须提供 locked。add、lock 的 item 或原平铺表单以及 update.data 使用 mute 和 locked。字符串、错键、缺失的动作必填开关、冲突值均返回 ok=false，拒绝时不保存或触发同步。原268条字段记录仍原样保留。

marketRecovery 新增可空的 lastArchiveMemoryPressure，仅在本轮归档因内存余量不足而失败时提供。它包含 bytes、stage、availableBytes、heapBytes、systemRequiredBytes、heapRequiredBytes。stage 为 read 或 write，其余为字节整数。所需量沿原门槛计算，返回值不含私有路径或原始异常。成功、其他错误与换日均显示为空。此字段供定位恢复问题，不能据此判断已有新鲜行情或已保存成功。
