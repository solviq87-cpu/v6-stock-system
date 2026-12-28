# 40卡 candidate 组批量验收（2026-12-20 加速批）

本地源只 #1149，未推送/未合并/未部署，工作台未写仓库。
剩余307不变，转完整0（待中央滚动裁决），签收453/1229
新增0，responseVerified 0/40，countsAsReal=false。

## 同一次真实运行（统一采集，逐卡验收）

新模块 `muse-card40-candidate-batch.mjs`：一次运行并行
采集整批 runBatchD + C01/C02/C07C17/C38 卡级闭环，
逐卡登记 valued/total、category、closureStatus、
backendMissing、missingFields，并做同批交叉核。
拒绝/模拟只查顶层信封（整批内含逐卡 ok=false 合法判定，
深扫误拒已实测修正，同 checkpoint-realrun 口径）。

实跑 2026-12-20 01:25 CST，tradeDay 2026-12-18，
errors={} 五路全到：
- 整批 valued 112/missing 179/undecided 6，真达8卡
  （C01/C02/C03/C05/C06/C07/C17/C38），裁决真正完整0、
  离线组装1、组装中7、外部登录14、待供数18。
- 交叉核：广度涨家数整批1631=C02 1631 一致；
  名册5582/5582（C02），searchItems 5581（如实登记，
  与名册差1，疑零价行剔除，待供数线确认不掩盖）；
  C06 amount filled 59、skipped []；bSupplyGaps=[]；
  腾讯榜单 TimeoutError 如实、名册兜底标注。

## 逐卡（candidate 5 / last-step 3）

| 卡 | valued | 状态 | 差最后一步（后端真值） |
|---|---|---|---|
| C01 | 14/27 | candidate-public | /api/state、/api/diag 快照时点字段登录回包 |
| C02 | 14/20 | candidate-public | snapshot 5字段登录回包 |
| C03 | 22/65 | last-step | 池成员资格/hit规则后端真源 |
| C05 | 5/5 | candidate-public（离线组装） | /api/search 登录回包逐项对账 |
| C06 | 23/25 | candidate-public | paperHidden 登录 /api/analyze 回包 |
| C07 | 3/21 | last-step | config/holdings 17会话字段登录回包 |
| C17 | 14/20 | last-step | 板块数据日+snapshot 5字段登录回包 |
| C38 | 17/28 | candidate-public | receiver字段/watch condition/触发词表定版 |

C01 三指数时点15:43:57/15:00:03/15:00:03 同日、
切后台旧时点保留；C02 广度1631/3725/225 有效5581
剔零价1；C07/C17 板块49行业、指数同日、两融沪市单市
partial（深市同日未出不拼异日）；C38 missing=[]。

## 中央滚动裁决请求（一次备齐，逐卡二选一）

candidate-public 5卡（C01/C02/C05/C06/C38）：A 按
REVIEW02-05 先例有条件转真正完整（每次运行候选门全过
否则回落、恒标 adapter-mapped、countsAsReal=false、
后端回包另计不冒充）；B 维持 last-step 等登录真实回包。
last-step 3卡（C03/C07/C17）不送裁，缺口如上。
无论 A/B，40卡与剩余307交集口径由中央台账定，
本批不自报销账、不整包扣减。

## 验证
- 新增专项2项（逐卡不冒充完整、空/模拟不送候选）+
  C01/C02/C07C17/C38/C05 关联合跑23/23 pass。
- 架构门禁复跑12过1红后自愈全绿（并行线中间态，
  本模块已直连判定真源）。
- 明细 JSON：同目录 fayo-card40-candidate-batch-20261220.json

未验：登录真实回包逐卡、深市两融同日、盘中、真机、
飞书实发、公开接口授权。
