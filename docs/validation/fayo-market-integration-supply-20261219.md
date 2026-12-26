# A股行情统一供数层整合凭据（2026-12-19）

范围：仅 A 股行情。腾讯 / 新浪 / 东财 / ashareapi / EasyTick / 连板网六源
收成一个供数面。零新增费用、未注册、未付费、未绕风控、未抓取
EasyTick/连板网、未合并未部署、正式签收增量 0。

## 交付物

| 文件 | 作用 |
|---|---|
| `V6_BO/public/nova/muse-source-supply.mjs`（415 行） | 统一供数层：六源总表、字段矩阵、回包信封、额度守卫、健康跟踪、`fetchersByField(ctx)` 注入面 |
| `V6_BO/public/nova/muse-source-field-router.mjs`（改） | 补登记连板网 `lianban-ccby`（此前不在注册表）：盘后 daily/sector 候选、pending 不分发、不计独立备份 |
| `V6_BO/public/nova/muse-integration-hub.mjs`（改） | 转出口 `createMarketSupply/SUPPLY_SOURCES/SUPPLY_FIELD_MATRIX/MARKET_SUPPLY_WIRING` |
| `V6_BO/test/muse-source-supply.test.mjs`（213 行，10 测） | 假回包注入验证，不联网 |

复用关系（不新增适配器、不重复解析）：腾讯
`muse-source-tencent-extra`、新浪 `muse-closure-batch4` 报价 +
`muse-fund-flow` 日级主力 + `muse-sector-board` 行业、东财
`muse-source-eastmoney`、ashareapi `muse-source-cloud` +
`muse-source-wave9` 额度守卫、EasyTick `muse-source-easytick-guard`、
连板网 `muse-source-wave6`。路由/合并/主力门禁仍归
`muse-source-field-router` + `muse-source-core-bridge`，供数层只供数。

用法（宿主注入 fetch 后才真取数）：

```js
import { createMarketSupply } from './muse-source-supply.mjs';
const supply = createMarketSupply({ fetchImpl: (u, o) => fetch(u, o) });
const routed = await runRoutedCoreChain({ code, market, scenario,
  symbolCount, now, targetDay,
  fetchersByField: supply.fetchersByField({ code, market, targetDay,
    scenario, easytickRow, lianbanRow }), coreArgs });
supply.healthSnapshot(); supply.healthySourceIds(); // 实测健康才上报
```

统一回包信封：每条记录附 `supply{sourceId, field, fetchedAt, asOf,
ageMs, freshness, independence, attribution?}`。新鲜度档与场景绑定：
决策 15 秒 / 重点 10 秒 / 全市场 10 分钟 / 板块 60 秒；日级与交叉校验
不按秒判 stale；无时点恒 `no-timestamp`，不编造日期。

## 字段矩阵

`primary` 主源 / `supplement` 补充 / `daily-only` 仅日级 /
`crosscheck-only` 仅校验 / `ingest-only` 只收行 / `absent` 无此字段 /
`locked` 付费锁定不调用 / `proxy-rejected` 代理冒充被拒 /
`calculated` 本地自算须标窗口。

| 字段 | 腾讯 | 新浪 | 东财 | ashareapi | EasyTick | 连板网 |
|---|---|---|---|---|---|---|
| 报价 | primary | primary | supplement（仅批量 clist，无单股适配） | daily-only | crosscheck-only | absent |
| 五档 | primary（量=手） | primary（量=股） | supplement | locked | ingest-only | absent |
| 主力 | proxy-rejected（外盘/委差/s_pk 非主力，ff_ 已证伪） | daily-only | primary（分钟+日级四档） | locked | absent | absent |
| 涨速 | calculated | calculated | supplement（f22 窗口未标定） | absent | absent | absent |
| 个股异动 | calculated | calculated | primary（push2ex） | absent | absent | absent |
| 板块异动 | absent | supplement（无时点） | primary（zjl 万元已对账） | absent | absent | absent |
| 板块 | supplement（仅 pt 代码报价，排行/成分未验） | primary（49 行业无时点） | primary | absent | absent | daily-only（题材盘后） |
| 全市场批量 | primary（200/片） | primary（500/片自律） | supplement（分页+风控） | absent | daily-only（10 次/天） | absent |
| 日级 | supplement | supplement | supplement | supplement | crosscheck-only | supplement（须署名） |
| 涨跌家数 | calculated | calculated | supplement | supplement（无日期） | absent | daily-only |
| 连板梯队复盘 | absent | absent | supplement | absent | absent | supplement（须署名） |

主力口径红线不变：主力恒为厂商按单大小分档计算、非交易所原生；
东财四档与新浪日级（仅超大+主力）粒度严格分离、跨厂商不合并造值；
腾讯 proxy、EasyTick/连板网/ashareapi 免费层一律不填充主力。

## 授权 / 额度 / 回包时点 / 稳定性（逐源）

| 源 | 授权 | 额度 | 回包时点 | 稳定性 |
|---|---|---|---|---|
| 腾讯 | 公开端点无 Key；无交易所授权声明，自用展示口径 | 无公开额度；自律 200/请求、并发≤2、片间隔≥300ms、空响应熔断 | 行内秒级 quoteTime；盘后漂移为更新戳（探针 16:14:53），非末笔成交 | utf8 镜像可达；裸 qt/proxy 域本机超时（环境相关，国内出口待复验）；名称可能截断以码表为准；旧北交所僵尸行已剔除 |
| 新浪 | 公开端点须带 Referer；无 Key、无授权声明 | 无公开额度；实测 600 只/请求全回，自律 500/片；榜单 100/页 | 报价带日期+时刻（探针 15:34:58 更新戳）；行业聚合无日期无时刻恒降级 | hq 域稳定；`sort=speed/volumeratio` 静默回退假榜单已设防不用；分钟主力已证伪只有日级 |
| 东财 | 公开页面接口（ut 为公开参数非凭据）；无授权声明 | 无公开额度；自律串行≥1200ms，风控码熔断 10 分钟，不换镜像不重试轰炸 | clist 无行内时点 `asOf=null`；分钟主力/板块异动带时点；个股异动仅时刻无日期不编造 | **push2 IP 风控反复：2026-12-19 探针 clist 与分钟主力均 502**；push2ex 同日可达（异动总 1589、板块异动 asOf 2026-12-18T15:00+08:00） |
| ashareapi | 免费端点免 Key；厂商条款许自有应用/研究/商用，禁原始转售与规模抓取再分发；上游 `multi` 未披露，不计独立 | 匿名 5 次/分、2000 条/天（文档口径，供数层内计数封顶）；主力/五档/L2 付费端点不调用 | quote 实测日级序列无时刻；changedist 无日期字段、约 5 分钟档 | 探针 200（上涨 1631/下跌 3726/涨停 57/跌停 22，与 12-18 收盘一致）；曾见 6ms 缓存疑似，不作盘中实时 |
| EasyTick | 免 Key 体验档；上游与交易所授权未公开，商用展示未明 | 按 IP 滚动 24h 整篮子 10 次/按代码 60 次/批量≤10 只（守卫硬封顶） | 快照须带 quoteTs，过期/无时刻/未来时刻一律未判定 | **未实测**（不烧额度）；只收调用方已取得行作收盘交叉校验，不进盘中主链 |
| 连板网 | CC BY 4.0 免费商用**须署名**（供数层强制附署名）；二次聚合，题材标注取自开盘啦等上游，不计独立 | MCP/opendata 额度与字段范围未验 | 盘后复盘层，非盘中行情 | **未实测回包**；连板数口径（除权/ST）未核；只收已取得行，路由 pending 不分发 |

## 2026-12-19 当日探针（周六，数据为 12-18 收盘，小量只读）

经供数层实跑：腾讯 600519 价 1516.44、时点 2026-12-18 16:14:53，
1435ms；新浪同价、时点 15:34:58，1521ms（两源价一致、更新戳不同，
异时点不冒充同时点验证）；ashareapi 涨跌家数 1631/3726 无日期，
1217ms；东财分钟主力 push2 **502**，4684ms 后判
`available=false, data=null` 不返空冒充，健康态 degraded。
另探：东财 push2ex 个股异动/板块异动可达（见上表）；
ashareapi quote 最新行 2026-12-18 日级 1516.44、30 行、无时刻。
EasyTick/连板网未调用（额度与字段未验，不烧不抓）。

探针抓到并已修复一处真缺陷：新鲜度分类中日级/交叉校验的 null
上限被 `??` 吞成 15 秒，收盘校验被误判 stale；已改 `Object.hasOwn`
并加断言。另两处：东财主力失败未带不可用信封、批量新浪校验未传
期望日期，均已修供数层（不改测试迁就）。

## 路由与故障语义

- 分发归桥：就绪源并行、同上游家族只分发首个、pending（连板网、
  EasyTick 盘中）不分发如实登记；单源抛错/超时/串股/串日只隔离该源。
- 报价合并归桥：独立源同时点（≤15 秒）价差≤0.5% 才 verified；
  冲突标 conflict 不挑赢家；主源失败切备源标 failover 单源。
- 东财不可用：抛带 `supplyUnavailable` 的错误，桥记 error/missing，
  主力字段如实缺失，不以腾讯 proxy 或旧值顶替。
- 额度：ashareapi 5 次/分封顶后返 null；EasyTick 滚动 24h 守卫
  封顶后 `quota-exhausted`；两者都不重试轰炸。
- 健康：`healthSnapshot` 按实测尝试计 healthy/degraded/down/unknown，
  未探针源（EasyTick/连板网）恒 unknown，`healthySourceIds` 只报
  最近一次成功者，可直接喂路由 `healthySourceIds`。

## 测试证据

- `muse-source-supply` 10/10：六源总表/矩阵与注册表一致、连板网
  pending 不分发、腾讯+新浪经桥合并 verified、东财分钟主力过门禁、
  东财 502 不冒充、ashareapi 额度封顶、EasyTick 额度/过期/主力字段
  拒绝、连板署名、新鲜度分类、批量覆盖与抽样校验。
- 关联回归：field-router/core-bridge/eastmoney/easytick-guard/
  wave6/wave9/tencent-extra/sina-extra 合计 83 过 1 跳过（LIVE）；
  central-shared/live-formal-entry/central7-hub 17/17。

## 未完成 / 未验证（如实登记，不计签收）

1. 正式入口 `muse-live.html` 仍为手写腾讯+新浪 quote 取数器，未切到
   供数层 `fetchersByField`（入口有防回归测试锁定接线形态，切换须
   中央集成统一改入口与测试）；供数层目前经 hub 转出口、模块层可用。
2. 盘中实时性未验：今日周六，全部探针为 12-18 收盘快照；重点股
   5–10 秒、全市场 10 分钟一轮、决策 15 秒须交易日自然盘中复验。
3. 东财 push2 当前 502：主力/板块 clist 在本出口不可用，push2ex
   异动可用；国内出口与风控恢复后须复测，不换镜像规避。
4. EasyTick 未实测回包、连板网 opendata 字段/额度未验：两者只收行，
   待本人/盘后验证后才可考虑真取数；上游未披露前不计独立备份。
5. 腾讯裸域超时、板块排行/成分、s_pk 语义、限频阈值仍未验
   （见 `muse-source-tencent-extra` 头注）；ashareapi 盘中 quote
   是否变实时快照未验，即便实时 5 次/分也不改其日级定位。
