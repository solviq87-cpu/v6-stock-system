# 后端38其余29号采集包逐号组装（2026-12-20，只 #1149 本地）

剩余 307 不变（ready100+blocked207），未推送/未合并/未部署、
零新增费用、不打真实源。后端样本 38 = checkpoint9 冻结 9 号
（另包）+ 本包 29 号；**新增验收候选 0（空供数）、销账 0、
签收新增 0，countsAsReal=false。**

模块 `V6_BO/public/nova/muse-backend38-rest29-sample-pack.mjs`：
逐号采集包（路由/整行字段槽/分母对账/哈希归档槽全 null
不代填），规格全派生真源不手抄：next11 组 11 号路由/字段
取 b1 组装、c3 内键 7 号路由/内键契约取 P2A7_CONTRACTS
（need 键取 q5）、direct11 组 11 号形状/分母取
DIRECT11_SHAPES（无登记路由，route 如实 null 不编造）。
与 checkpoint9/kit 对接防重复计数：9+29=38、互斥并集恰
后端 38；29 中 11 号 ⊂ kit-backend-sample-b1（20 号）、
18 号在 b1 外；checkpoint9 号与已销 FD025 供入本包整包拒
并单列（checkpoint9IdsInSupply/unknownIds），不另计。

| 组 | 号 | 路由/字段要点 |
|---|---|---|
| next11（11） | FD006/149/150/092/096/126/013/157/158/262/263 | /api/diag financial、/api/state closeSession(.cards)、evidence-workbench result.templates[]、capital-policy result、receiver result.receiver.focus、/api/push-log log[]、pick-review result.rows[].price/windows[]、/api/config cfgSet/cfgRange |
| direct11（11） | EV09/EV10/R14/R15/R18/REVIEW09/11/13/R20/REVIEW12/C26 | 无登记路由，宿主直供（supplyChannel=host-direct），整行字段=DIRECT11_SHAPES 必填路径，分母=denominatorBasis |
| c3内键（7） | FD005/118/119/091/261/017/004 | /api/diag dayGuard/backoff、/api/shortline timing/cycle、evidence-workbench result、/api/config investmentAssistant、/api/push-log result |

分母对账单列：FD119 sampleSize（up/limit 计数 ≤ 分母、
breadthUpRatio 与 upCount/sampleSize 一致）、FD092/FD091
templateCount/gapCount 与行数、EV10 kept+invalidated 恰为
inputCodes 全集、R15 scannedCount ≤ denominator、行集
count 若供须 = 行数、行代码 6 位唯一。

## 缺陷修复（严检层，不改共享 b1/q5/kit/direct11）

- next11 形状校验仅验 path 在场：空对象、FD157 行缺 price、
  FD158 windows 空、重复代码、count/templateCount 不对账、
  FD263 min>max 可漏过 → 本包整行/分母严检叠加。
- c3 仅验 need 键非空：内键缺失/类型/枚举错、FD119 分母
  不对账可漏过 → 按 P2A7_CONTRACTS 逐字段严检（null 样本
  不算到账）；**FD017 q5 need=detail 与契约 path=result
  不一致，双槽必填并标注，口径待中央确认**，不擅自取舍。
- direct11 借 /api 路由回包冒充直供 → 整包拒，须明示
  host-direct；kit route 槽以 `host-direct-supply/<id>`
  标记（非路由），口径待中央确认。
- 逐号判定绕过 kit 批量哈希检查：同 payloadHash 跨路由/
  跨组复用整组冻结（同路由同回包共享多号允许，kit 同口径）。
- 信封守卫全扫 payloadRejection 误伤 EV10 合法字段
  invalidatedCodes → 只取顶层信封键（q5/next11 同口径），
  行内模拟标记仍由各组校验器深扫。

样本+kit 证据（哈希/归档/反例/checks 三项）+严检全齐才
candidate-for-central-ruling，仍不销账。空供数 29 号全冻结。

## 测试与消耗

`muse-backend38-rest29-sample-pack.test.mjs` 4/4（组装对接
38、空供全冻结、缺陷反例、全齐候选+checkpoint9/已销拒+
同哈希跨路由冻结）；关联复跑 checkpoint9 4/4 + b1 5/5 +
q5 4/4 + next11 2/2 合计 19/19，kit+direct11 12/12，
0 fail/0 cancelled，离线合成夹具零真实取数。API 消耗 0。
关键阻塞：29 号后端真回包/宿主直供真实载荷（外部条件）；
FD017 双槽口径、direct11 kit route 槽口径待中央确认；
登录回包/盘中/真机/飞书/正式签收另计不解除。
