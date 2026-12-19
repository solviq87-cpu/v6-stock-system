# P3-A 写链 89 条最新代码分类 + 简单项补齐（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
本线只新增独占文件，未改共享代码、未发真实写、未操作真实账户、零新增费用（API 额度见末尾）。
依据：line05（四池 35）、line06（其余 54）、batch70（quote 三态/count/locked 终态已修）、
batch71-line09（键保留/inFlight 隔离/proof 独立守卫，未中央集成）；本线对最新代码机器复核
（白名单 9 路由、planWrite、executeWrite mock 干跑）后分类。分类口径 = 离线可完成难度，
不是签收难度；正式签收仍 453/1229，本线新增 0。

## 分类（互斥，合计 89，机器校验唯一）

| 档 | 条数 | 口径 | 编号 |
|---|---:|---|---|
| 简单 | 12 | 白名单+写规格+回读路由齐全，离线干跑可闭环 | FD163、FD164、FD165、FD166（watch）；FD128、FD129、FD130、FD131（receiver）；FD113、FD114、FD115（holdings）；FN019（backtest） |
| 中等 | 19 | 有规格/字段，但敏感身份、查询定性或副作用待主工程裁决，离线只能登记+拒绝/终态 | FD064、FD065、FD085、FD086（lock 敏感写，白名单内但须后台真实身份）；FN055、FD059、FD060、FD061、FD062、FD063（pending-list 查询型 POST）；FN086、FN087、FD093、FD094、FD095、FN093、FN108、FN101、FN105（research 读取/计算/扫描，落库与否未明） |
| 复杂 | 58 | 契约未定性或认证/敏感配置/真写副作用，须后台契约+授权 | 四池 POST 35：FD187–FD195、FD205–FD213、FD234–FD242、FD251–FD258；research 采集/封存 4：FN078、FN082、FN083、FN077；绑手机 3：FD074、FD075、FD076；改锁 4：FD054、FD055、FD056、FD058；忘记/验证码 5：FD067、FD068、FD069、FD070、FD073；授权码 2：FD088、FD089；配置 5：FD264、FD265、FD266、FD267、FD268 |

## 本线补齐（接近完成项 = 简单 12）

新增独占文件（未被共享代码 import，待中央集成）：

- `V6_BO/public/nova/muse-p3a-write-classify.mjs`：`P3A_GROUPS`/`classifyP3a`
  分类登记 + `runP3aDryRun(id, scenario)`。简单 12 条逐条走真实
  `planWrite`/`executeWrite`（mock client + 会话权威）：POST→GET 回读→
  后置条件→字段值绑定核对，`proof:'isolated'`、`countsAsReal:false`；
  非简单条直接 `not-simple`、零调用，不扩白名单、不新造规格。
- `V6_BO/test/muse-p3a-write-classify.test.mjs`：专项 4/4 通过
  （分类 89 唯一；12 条干跑 done 且 calls=2；每路由抽 1 条
  view 拒绝零调用/disabled 零调用/传输异常 error-unknown/回读不一致非 done；
  非简单零调用）。关联既有写链+line09 守卫测试合跑 18/18 通过。

诚实边界：12 条中字段与写入正文直接绑定者为 FD163（code）、FD131
（minimumPriority）、FD129（revision 推进口径）、FN019（runId 绑定）；
FD164/FD165/FD166（name/condition/limit）、FD128/FD130（status/focus）、
FD113/FD114/FD115（muted/fired/time）只核到回读字段存在与值一致，
真实 ack/回包形态未验、后置条件未逐字段绑定——干跑完成不等于真实回包
已核，更不等于签收。真实写开启（writeEnabled+服务端会话+隔离账号）归主工程授权。

## 完成 / 剩余编号

- 完成（离线干跑闭环证据）：简单 12 条 FD163、FD164、FD165、FD166、
  FD128、FD129、FD130、FD131、FD113、FD114、FD115、FN019。
- 剩余 77 条：中等 19（FD064、FD065、FD085、FD086、FN055、FD059、FD060、
  FD061、FD062、FD063、FN086、FN087、FD093、FD094、FD095、FN093、FN108、
  FN101、FN105）待主工程裁决敏感身份/查询定性/research 副作用；
  复杂 58（四池 35 + FN078、FN082、FN083、FN077 + FD074、FD075、FD076 +
  FD054、FD055、FD056、FD058 + FD067、FD068、FD069、FD070、FD073 +
  FD088、FD089 + FD264、FD265、FD266、FD267、FD268）待后台契约
  （四池 POST 定性、wash quote 不对称、认证/配置 revision 冲突契约）与授权。
- 另：batch71-line09 写守卫中央集成 5 项仍未做，本线未重复开发。

## API 消耗（gpt-5.6-sol，控额度：2 次调用）

- 第 1 次：prompt 1,372 + completion 3,500（全 reasoning，空返回）= 4,872 tokens，未采用。
- 第 2 次（精简提示产出模块代码）：prompt 1,042 + completion 2,970 = 4,012 tokens。
- 合计 8,884 tokens。测试与本文档为本地编写；发送内容无账户/凭据/真实数据。
