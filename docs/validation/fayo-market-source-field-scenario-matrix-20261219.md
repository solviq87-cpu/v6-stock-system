# 行情分字段分场景多源互补矩阵 20261219（任务A）

依据：`fayo-market-source-wave2/3/4-20261219.md`、`fayo-market-source-matrix-20261219.md`
及 `V6_BO/public/nova/muse-source-*` 适配器口径。路由实现：
`V6_BO/public/nova/muse-source-field-router.mjs`（隔离模块，未接正式入口、未推送未合并），
测试 `V6_BO/test/muse-source-field-router.test.mjs`。

## 五条路由原则（代码强制，非口头约定）

1. **单项可用纳入**：某源只要一个字段在一个场景可用，就纳入该字段路由；
   缺主力/缺批量/缺五档不构成整体淘汰理由（`evaluateSourceRetention`）。
2. **重点股/日级不淘汰**：只够重点股（≤5–100只）或只够日级/盘后/校验的源，
   在全市场/盘中场景只登记 `retainedNotForScenario`（保留），在其适用场景正常参与；
   超容量（如 AllTick 上限5只却请求30只）同样只降保留、不淘汰。
3. **同上游通道备份标注**：同 `upstreamFamily` 的备源标
   `backupType='same-upstream-channel'`、`countsAsIndependentBackup=false`；
   上游未披露标 `unproven-upstream-backup`，同样不计独立备份。
   独立性相对主源判定：异族通道对异族主源独立、对本族主源不独立。
4. **自算涨速/异动标注 calculated**：`kind='calculated'` + 强制窗口标注
   （1/3/5分钟、双快照差分、tick扫描等），不得冒充厂商/原生；
   厂商涨速窗口未标定（东财 f22、通达信 Zangsu 约5分钟样本反推）降级补充并警告。
5. **主力只接受口径明确源**：须同时明确主力定义（如主力=超大+大）、单位、粒度；
   外盘/委差/s_pk/ETF净申购/热度/龙虎榜等 proxy 一律拒绝冒充主力；
   口径未公开（通达信 Zjl_HB）只登记待对账候选；锁定/付费（扶摇 code2004、
   开合会员工具、ashareapi 付费端点）不绕。主力恒为厂商分档计算，非交易所原生，
   跨厂商阈值不同不可互换、只比方向量级。

待验证不冒充已接通：`pending-owner`（待本人 Key/登录/积分）源不作 primary，
无 ready 源时 `primary=null`、只给 `pendingPrimary`。

## 分字段矩阵（主源 → 互补/备份；pending 标注待本人验证）

| 字段 | 主源 | 互补/独立备 | 同上游通道备（不算独立） | 拒绝/待对账 |
|---|---|---|---|---|
| 报价 quote | 腾讯（200/片） | 新浪（500/片自设）、东财（push2风控补充）、扶摇快照pending、通达信pending、开合pending（上游未披露） | MyQuant/妙想/封装（东财族）、TdxAiData（通达信族）、转债复用（腾讯族） | 海外延时、悟道早盘暂停（排除登记） |
| 五档 orderBook5 | 腾讯（量=手） | 新浪（量=股）、东财补充、富途订阅pending（≤33只三类型）、AllTick/iTick pending（≤5只）、上交所单只校验 | — | 扶摇快照无五档 |
| 涨速 riseSpeed | **自算 calculated**（腾讯/新浪序列1/3/5分钟） | 新浪双快照自算、MyQuant/富途 tick自算pending | — | 东财f22/通达信Zangsu厂商值窗口未标定只补充；另类不产涨速 |
| 主力 mainForce | 东财四档 vendor-calculated（元，分钟/日级分离，风控熔断如实报） | 富途四档pending（重点股，定义明确阈值未公开）、新浪日级（仅日级） | AkShare等封装=东财同一数，互证无效 | 腾讯proxy、通达信Zjl_HB口径未公开待对账、扶摇锁定、ETF申赎/热度/龙虎榜proxy |
| 个股异动 stockAnomaly | 东财push2ex vendor-calculated | 扶摇异动/涨停池pending、自算扫描calculated、富途/MyQuant逐笔自算pending | MyQuant与东财同族 | 异动站无合法API（乐咕仅收盘校验、问财Cookie不接） |
| 板块异动 boardAnomaly | 东财push2ex（zjl单位未对账禁当元） | 板块聚合calculated（异源冲突不合并）、扶摇快照自算calculated、富途家数自算pending | — | 新浪49行业无时点只能降级证据 |
| 板块 sector | 东财clist | 新浪49行业（无日期降级）、腾讯pt代码、扶摇pending、通达信/富途pending、成分贡献自算calculated | 封装（东财族） | 财联社无官方API未证独立 |
| 批量 batch | 腾讯200/片（全市场约28请求） | 新浪500/片+榜单100/页、东财clist分页、开合200/次pending（672积分/天测算，上游未披露）、通达信200自设pending | TdxAiData（通达信族） | 富途订阅100撑不起全市场（保留重点股）；EasyTick整篮子10次/天仅日级 |
| 日级 daily | BaoStock日线、官方日频披露（三时点防未来函数） | 交易所/中证日级、东财日主力/六池、新浪/腾讯日K、扶摇日K pending | 妙想/iFinD（东财/同花顺族）校验 | ashareapi/EasyTick/亚洲联动仅日级旁证；北向实时净已取消拒绝 |
| 重点股 focus | 腾讯五档+分时 | MyQuant 50只pending、富途订阅/逐笔pending、易方达50只低频pending、AllTick/iTick≤5只pending、iFinD≤10只pending | MyQuant（东财族）、iFinD（同花顺族） | 易方达15秒刷新超500次/日额度，只作低频备 |

## 分场景路由（`routeScenario` 输出摘要）

| 场景 | 报价/五档 | 涨速 | 主力 | 异动 | 板块 | 说明 |
|---|---|---|---|---|---|---|
| 全市场10分钟 | 腾讯主+新浪独立备+东财补充 | 自算calculated主，东财/通达信厂商值补充警告 | 东财唯一可用（无独立备，警告明示） | 东财主+自算/扶摇pending补 | 东财clist+新浪49行业降级 | 重点/日级源全部保留登记 |
| 重点股5–10秒 | 腾讯主；MyQuant/富途/易方达pending补 | 自算主，tick自算pending补 | 东财主+富途pending独立备 | 东财主+自算+pending补 | —（板块盯盘场景） | 容量按 maxSymbols 过滤，超限保留 |
| 决策15秒 | 腾讯/新浪新鲜报价 | 自算1/3/5分钟标窗口 | 同重点股 | 发现与15秒确认分离 | — | f22未标定不进决策主链 |
| 板块盯盘 | — | — | 板块主力不接受（zjl单位未对账） | 东财板块异动主+聚合calculated | 东财主+聚合+新浪降级+扶摇pending | 异源冲突不合并、无时点降级 |
| 日级/盘后 | 日级旁证（ashareapi/EasyTick校验） | — | 东财日四档+新浪日级独立备 | 涨停池落库（东财/扶摇） | 成分贡献自算 | BaoStock/官方披露主，三时点守卫 |
| 交叉校验 | 全源并列，标注同上游/未披露 | 自算与厂商值对照 | 东财+新浪+富途，封装标同上游 | 扶摇pending | 全源并列 | 校验不等于独立：同族一票 |

## 同上游家族（备份不得重复计数）

- **eastmoney 族**：东财 push2/push2his/push2ex、MyQuant、妙想MCP、AkShare/efinance/qstock/adata 封装。
- **ths 族**：扶摇 Financial-API、iFinD MCP（thsdk/问财已排除登记）。
- **tdx 族**：tqcenter 客户端通道、TdxAiData 积分通道（同字段同结构）。
- **tencent 族**：腾讯免费链、转债/REITs 复用层、NeoData（未入注册表，腾讯家族）。
- **上游未披露（unproven）**：开合OpenBox、AllTick/iTick、EasyTick、ashareapi 云插件——
  可用单项纳入，但永不计独立备份，待本人注册实测上游/延迟后重评。

## 保留清单（不淘汰的单项/重点/日级源）

重点股保留：富途、MyQuant、易方达、AllTick/iTick、iFinD。
日级保留：BaoStock、官方日频披露、交易所官网、EasyTick、ashareapi、亚洲联动、转债复用、妙想。
校验保留：AkShare封装（同上游通道）、上交所单只五档。
证据保留（非行情）：另类数据层——只作证据加权，永不填主力/涨速/异动缺口。

## 排除登记（防重复挖掘，见 `EXCLUDED_SOURCES`）

thsdk（无许可证+二进制+内嵌账号）、问财Cookie、集思录（明示禁抓）、雪球token、
Tushare付费、海外延时、悟道免费早盘暂停、mootdx/pytdx非授权、财联社/网易未证。

## 待本人/盘中验证（pending 不计完成）

扶摇Key延迟/限额/批量、富途境内LV1与快照批量、通达信批量上限/积分实扣/Zjl_HB盘中对账、
东财push2恢复/f22窗口/zjl单位、MyQuant五档北交所、开合上游、易方达Key、iFinD试用、
AllTick/iTick重点股校验、EasyTick同源性。全部零新增费用，未注册未付费未绕限制。

## 测试

`node --test test/muse-source-field-router.test.mjs`（在 `V6_BO/` 下）：
12 项覆盖注册表自检、单项纳入、重点/日级不淘汰、同上游标注、calculated标注、
主力口径门禁、pending不冒充、五档/板块/批量、矩阵完整性。结果见汇报。
