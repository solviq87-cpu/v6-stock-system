# 40卡下一批：契约层供数接线（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，零新增费用，工作台未写仓库。剩余307不变，转完整0，签收453/1229新增0，responseVerified 0/40。

## 根因（接线缺口，非数据缺失）
`runBatchD` 此前只拿 GET 载荷验 contract18/route24，两层回执恒 0/99、0/79——已有真实供数（18卡公开扩供 `supplyCard18Expanded`、C17 板块/指数组装）从未进整批，整批报告把「没接线」误报成「没数据」。

## 落地
- 新模块 `muse-card-c17-payloads.mjs`：`buildSectorContextPayload`/`buildReferenceIndexesPayload` 自 c07-c17-assembly 原样抽出（口径不变），assembly re-export 兼容旧引用，避免 real-cards-d ↔ assembly 循环 import。
- `muse-real-cards-d.mjs` 新增 `buildContractLayerSupply`：selected/breadth/sectors（均为本批已真实取到）进 expanded，boards/indexes 组 route24 两路由，合并后验两层；板块/指数隔离取数，失败只降级该层登记 error，不拖死整批、指数异日整包不供。
- 防假绿：无本机 storage 时 expanded 默认 `local` 主题（dark）剔除不计，防默认冒充 C36 本机真值；合并只影响契约层计数，不进 GET valued、不计签收/销账，`countsAsReal=false`。

## 新鲜复跑（2026-12-20 01:2x CST，tradeDay 2026-12-18）
- GET valued 112/missing 179/undecided 6 不变，真达8卡、全指标仅C05。
- contract18 **0→12/99**（C04 2/6、C26 7/12、C30 3/6）；route24 **0→5/79**（C17 板块2/3 date=null 如实、指数3/3）。
- boards/indexes 均 ok，广度5582全册（涨1631/跌3725/平225，剔零价1），bSupplyGaps=[]，腾讯榜单 TimeoutError 如实。

## 验证
- 新增永久回归（契约层合并/默认主题不计/空与异日不假绿）；real-cards-d + c07-c17-assembly + integration-next6 合跑18/18 pass。
- 架构门禁11/13，2红为并行线新模块 `muse-43-four-conditions-collection`/`muse-handler5-assembly` 未接判定真源，非本批引入，已登记待其线修复。
- 中途并行线 `muse-309-asset-graph` 改名中间态语法红，落盘后复跑自愈，非放宽。

## 差最后一步/外部
contract18 其余87字段、route24 其余74字段须本机记录/会话/后端真值逐组供数；C17 板块 date、C01/C02/C17/C38 state 5字段、登录真实回包逐卡、深市两融同日、盘中、真机。候选0新增，不自报销账。
