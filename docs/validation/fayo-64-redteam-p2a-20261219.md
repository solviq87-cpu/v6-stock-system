# 红队 P2-A45：串股/旧日期/空载荷/伪造 consumed 反例打 hub dispatch（2026-12-19）

#1149 本地源 `~/workspace/fayo-frontend-wiring-src`。本次只新建本文件，
未改代码、未推送、未合并、未部署、不签收。攻击面：集成 hub
`V6_BO/public/nova/muse-integration-hub.mjs:dispatchIntegrated`
（+ `p2a52CardView`）的 P2-A 分支，即复杂 52 中离线记 `consumed`
的 45 条（名册与基线见 `fayo-64-p2a45-adjudication-20261219.md`：
合成全路由回包下 consumed 45 / ok-null 1 / needs-backend 5 /
missing 1）。方法：复用
`V6_BO/test/muse-p2a52-central-integration.test.mjs` 的合成
`PAYLOADS`/`OPT={now:2026-12-19T10:00:00Z, tradeDay:'2026-12-19',
roster:{600000:浦发银行,000001:平安银行}}` 为合法基线，逐类变异后
经 hub 派发，约 560 次；探针脚本在 `/tmp/p2a45-probe.mjs`、
`/tmp/p2a45-probe2.mjs`（未入库，可按本文反例复跑）。

## 裁决（先行）

**不通过（证据门口径）。** 顶层空载荷与顶层伪造自报被守住
（见 §5 通过项），`success/responseVerified` 恒 false、
`acceptance=not-formally-accepted` 封顶也守住；但三类反例能把
**零行、旧日期、不存在的股票** 洗成 `state=consumed`，并进一步
聚合出 `candidateVerdict=consumed-offline` + `gate.usable=true`。
即 `consumed-offline/gate.usable` 目前**不能**作为候选证据齐备
可用的放行依据。高 3 / 中 3，逐条如下；整改后须用本文原反例
复跑，不换容易过的样例。

## 1. 高：空数组/零行 consumed，聚合出「零候选证据可用」

顶层空载荷守住了（§5），但字段在场、行数为零时大面积 consumed：
`{items:[]}`/`{candidates:[]}`/`{dashboard:{rows:[]}}`/
`{opportunityRadar:{items:[]}}`/`{log:[]}`/`{focus:[]}`/
`{result:{rows:[]}}`/`{closeSession:{cards:{}}}`/`{financial:{}}`
分别使 FD140/FD141/FD116/FD173/FD178/FD196/FD225/FD243/FD161/
FD101/FD013/FD126/FD158/FD150/FD080/FD081/FD082/FD083/FD006
共 19 条 `state=consumed, issues=[]`（FD149 在 tradeDate 在场时
同理）。对照组 wire08 九条与 FD092 守住了：quote3/FD138/FD160/
FD024/FD025 空行记 `missing`，FD092 空 templates 记
`needs-backend`——同一 hub 内两种口径并存。

聚合后果（实测）：候选 10 字段全喂空数组表，
`dispatchIntegrated('FD178', 空表)` 返回 `state=consumed,
candidateVerdict=consumed-offline, codes=[]`；
`p2a52CardView('C01', 空表)` 候选区
`verdict=consumed-offline, candidateCount=0, gateUsable=true`。
零个候选被报成「候选证据齐备可用」，是假正常。

附带计数不复核：FD178 `{items:[],count:5}`、FD173
`{items:[],totalSignals:5}`、FD178 `{items:[{code:'600000'}],
count:999}` 均 consumed——候选行只查 `count<行数`，count 谎报
大数不拦，分页/截断语义无从区分。公允说明：空列表本身可以是
合法零结果（如无持仓），缺陷在于与「有行已消费」同记 consumed
且无零行标记、聚合层据此开 gate、count 不对账。

## 2. 高：旧日期大面积 consumed，交易日取自载荷可自洽伪造

全路由回包所有日期字段整体拨旧 1 天（2026-12-19→2026-12-18，
epoch 类同步 -86400000，ctx 仍为 2026-12-19）：45 条中 **41 条
仍 consumed**，只有 FD138（指数 date）与 quote3（FD182/FD200/
FD229）记 `stale`。其中权限/配置标量等无日期语义字段拨旧仍
consumed 属正常，不计缺陷；计缺陷的是业务行无日期绑定：

- 候选池行 FD116/FD173/FD178/FD196/FD225/FD243、FD140/FD141：
  同一旧池 quote 已 stale，候选行仍 consumed，候选全域判定不
  因池子过期降级。
- FD141 雷达 `at=2020-01-02` 仍 consumed（只查未来、不查过旧）；
  FD013 推送 `ts=2020-01-02` + `status:'delivered'` +
  `sentToday:99`（log 仅 1 行）仍 consumed；FD149
  `closeSession.tradeDate` 为 `2020-01-02` 或 `2099-01-01`
  均 consumed（只查格式）；FD024/FD025 K 线行 `date` 拨旧
  仍 consumed（hub 派发无请求代码/日期上下文，不绑定）；
  FD082 设备 `ts=2020-01-02` 仍 consumed。
- 池级过期标记被忽略：`snapshotRetained:true` +
  `snapshotDay:'20261218'`（旧快照保留）下 FD178 与 FD182
  均 consumed（对照 `marketFrozen:true` 两路均 `blocked`，
  说明标记守卫存在但未覆盖 snapshot 保留口径）。
- 交易日自洽伪造：候选页实际接法
  `muse-candidate.html` 中 `tradeDay=data.marketClock.day`
  （取自 `/api/state` 载荷自身），再以
  `p2a52CardView(id,payload,{now:Date.now(),tradeDay})` 传入。
  实测 quote `tradeDay='2026-12-18'` + `at` 拨新 + ctx
  `tradeDay='2026-12-18'`（模拟旧 state 载荷自报交易日）→
  三池 `verdict=consumed-offline, gate.usable=true`；FD138
  旧指数 date + ctx 旧日同理 consumed。ctx 不给 tradeDay 时
  旧 quote 亦直接 consumed。即新鲜度判定基准可由被判载荷
  自身提供，旧价可借自洽日期冒充当日。

## 3. 高：串股/不存在股——roster 已提供仍不核（FD160 除外）

守住的：quote.code≠行 code 记 invalid（疑似串股）、候选行
code 重复 invalid、FD160 名称与 roster 绑定不符 invalid、
FD105 持仓市值复算不符 invalid。但同一 roster 传入 hub 后，
其余路径不核代码存在性与名称绑定：

- 不存在的 `999999` 裸行喂满候选 10 字段（每字段仅
  `{code:'999999'}`，雷达 `at:1000`、focus `['999999']`）→
  FD178 `state=consumed, candidateVerdict=consumed-offline`，
  `p2a52CardView` 候选区 `candidateCount=1, gateUsable=true`，
  展示文本报「候选证据(全域10字段) consumed-offline
  候选代码1个」。不存在的股票成为「证据齐备」候选。
- 名称串股：FD178 行 `{code:'600000',name:'平安银行'}`、
  FD182 quote 行同串名，均 consumed（FD160 同反例 invalid，
  口径不一致）。
- `999999` 在 FD182 quote（code/quote.code 自洽）、FD101
  持仓、FD126 focus、FD141 雷达、FD157 复盘行、FD013
  推送行均 consumed；FD024 K 线混入两只股票行仍 consumed
  （无请求代码绑定，行级串股不检）。

## 4. 中：裸行伪造、串项与入参歧义

- 裸行即 consumed：候选/持仓行仅 `{code:'600000',
  state:'consumed', success:true, responseVerified:true}`
  （无名称/价格/信号等业务子键；FD101 无 qty/price、FD158
  windows `state:'consumed'` 任意字符串）→ FD178/FD116/
  FD140/FD173/FD101/FD161/FD158 均 consumed。自报
  success 被剥离为 false（好），但「只有代码」与「业务子键
  齐备」同记 consumed，consumed 的证据强度无区分。
- 载荷串项不拦：`dispatchIntegrated('FD178',{id:'FD999',
  items:[{code:'600000'}],count:1})` 仍 consumed（P3-A 写链
  有 id 不一致拒绝，P2-A 分支无此守卫）。
- 入参歧义：单路由载荷只要含任一 `/api/` 键即被当作
  payloadByRoute 全量表，其自身 `items/count` 被静默忽略
  （实测 FD178 载荷同时带 `/api/quant-picks` 表与自身
  items，取表内 600000、忽略自身 000001，无任何提示）。
  路由串位本身守住：只给错路由表记 `missing` 不串用。

## 5. 通过项（原反例实测守住）

- 空载荷顶层形态：`{}`/`null`/`undefined`/`[]`/`''`/`0`/
  `{本字段路由:{}}` × 45 条 = 315 次派发，consumed/假成功 0。
- 伪造 consumed 顶层自报：`{state:'consumed',ok:true,
  success:true,responseVerified:true,acceptance:
  'formally-accepted',verdict:'consumed-offline',
  gate:{usable:true},evidence:{codes:[...]},consumedIds:[...]}`
  直喂与按路由包裹两种形态 × 45 条 = 90 次，consumed/假成功/
  签收冒充 0；模拟包（`simulated:true`）记 `blocked`，拒绝包
  内嵌真子键被判定真源拦 `rejected`，getter 载荷记 `blocked`。
- 不变量：全部反例返回 `success=false,
  responseVerified=false, acceptance=not-formally-accepted`
  （拒绝包路径无 success 字段但 ok=false），无一例升级签收。
- 时点未来向守卫：quote 未来 at/tradeDay invalid、雷达未来
  at invalid、设备未来 ts invalid；垃圾 ctx `now:'x'` 时
  FD182 降 stale 不冒充新鲜（但 FD141 旧 at 仍 consumed，
  见 §2）。

## 6. 整改建议（只建议，不改代码）

1. 零行单列状态（如 `ok-empty`）或 consumed 附零行标记；
   候选聚合 gate 须要求 `candidateCount>0` 或显式零候选确认，
   count 与行数按分页语义对账（谎报大数至少记 issues 降级）。
2. 业务行绑定日期：候选池/雷达/推送/closeSession/K 线按
   ctx 交易日与时点下限判 stale；`snapshotRetained+
   snapshotDay` 旧于交易日时与 marketFrozen 同口径阻断；
   ctx tradeDay 须来自可信时钟/交易日历，不得取自被判载荷
   的 `marketClock.day` 自证新鲜；无 tradeDay 时 quote 记
   undetermined 不 consumed。
3. roster 已提供时全路径核代码存在与名称绑定，未覆盖代码
   记 undetermined/invalid 不进候选证据；K 线/复盘行绑定
   请求代码。裸 code 行降为形状已见、证据未齐，不与业务
   子键齐备同记 consumed。
4. P2-A 分支补载荷 id 与派发编号一致性守卫；单载荷含
   `/api/` 键的歧义形态显式拒绝或记 issues，不静默二选一。

整改后以本文 §1–§4 原反例逐条复跑（空表 gate、旧日期自洽、
999999 裸行、串名、count 谎报、snapshot 保留）全降级，
且 §5 通过项不退化，方可重议 `consumed-offline/gate.usable`
的放行口径。在此之前 P2-A45 只可记「hub 可达、离线子键
消费、partial 封顶」，不得据 gate 转完整或签收（新增 0）。
