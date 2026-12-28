# 架构收敛第七轮凭据（2026-12-18）

基线 batch17 480/480（64f9d8e），同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收。
清登记中风险 + 红方独立复攻（不复用蓝方测试）：红方发现新高风险 H1–H6，
本轮逐条整改；干净轮次归零（仍 0），连续两轮独立无新致命/高未达成，
须下一轮独立复攻确认。

## 登记中风险清零

1. 无 recordSecret 幂等伪造回放：记录恒带 HMAC MAC。未注入时按 store
   对象共享进程内临时密钥（recordMac=hmac-sha256-ephemeral），伪造规整
   verified 记录 503 store-corrupt 不执行；同 store 多 executor 互验重放；
   注入 claimStore 跨进程时构造期强制固定 recordSecret。残余：临时密钥
   不跨进程/重启/不同 store 门面，持久化集成仍须注入固定 secret。
2. parseSina 无 expectedDate 旧日期：undefined/null/'' 默认上海当日判
   stale，历史解析须显式传 expectedDate。
3. accountId/code/uuid 敏感争议：结构键保留（绑定核对），文本标签形态
   （含 JSON/空格 uuid）脱敏，值呈手机号等敏感形态按值脱敏。

## 红方 H1–H6 整改

- H1 预览页 errText 自递归崩溃+旧数据残留：改 redactText(e?.message||e)。
- H2 模拟标记枚举盲区：mode/kind/environment/env/dataKind/originType/
  channel/venue/dataset/dataMode 描述键值同 provenance 口径判定，
  sim/sandbox 词表补齐；validateEnvelope/semanticsEntryGate/候选链/
  pipeline 连带生效。
- H3 pipeline 时效完整性：池/行日期与双账日期须等于目标日；证据超
  期望条数判 unknown；账户锁定/未验证无 order 亦阻断；持仓无六位
  code 判不可信；bars/positions/account 纳入模拟扫描。
- H4 writeReadback 无规格门：动态接 planWrite 同 executeWrite 口径，
  未知写路由/夹带 token/paper 无 accountId 拒绝且不发请求；
  /local/ 本地偏好除外。
- H5 请求层去重串户：去重键含 headers 规范化；调用方 signal 不去重
  且 abort 联动 controller。
- H6 归属默认不强制：requireAccountOwnership 默认 true，无核定来源
  跨账户/id 资源写默认 403；显式 false 才降级。既有夹具补合法
  accountAuthority 配置，归属专项显式 null 保持拒绝断言。

## 中风险整改（部分）

- 信封弱状态 partial/incomplete/throttled/busy/not-ready/delayed/
  unverified/halted/paused + halted/paused/throttled 标志 + freshness
  delayed 不报 ok。
- 敏感同义词 imei/imsi/securityAnswer/motherMaidenName/latitude/
  longitude/clientId/userId/authenticator/driversLicense 等键与文本
  标签脱敏，软连字符归一。
- auth store 写后验读：签发落盘失败抛错，吊销/降级静默 no-op 如实
  false；accountIds 非数组记录 verify 拒绝。
- 隔离写闭环：receiver read 不是写、paper 须 accountId、ack 正向
  证据 + writePostcondition 后置条件，与正式写同口径。
- handler：绝对/协议相对 URL 拒绝；BigInt 响应转字符串可序列化。

## 跑通（分开统计）

- 专项测试：496/496（480 + 16 永久回归 muse-closure-batch18；
  旧夹具按新安全默认补归属核定/ack 正向证据/权威集合回读）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、盘中、
  飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立

- 红方中风险未全清：ack 无关嵌套 id/revision 正向证据、alerts history
  行证明、semanticsEntryGate rows/members/history 嵌套、classifyState/
  extractRows 数组拒绝模拟行、boards/shell/stock 视图层模拟透传、
  atomic claim 互斥陈旧回收竞态、fetchSina body 超时/大小上限。
- accountId/uuid 结构化出口仍保留原值（绑定核对口径）；ephemeral MAC
  跨进程/重启须注入固定 recordSecret。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、自然盘中、
  真机、正式签收与集成归主工程。
