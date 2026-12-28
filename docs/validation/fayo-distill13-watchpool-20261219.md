# 13再下一波：漏斗入选正式入口消费（观察池 signal:false + 行业字段核对，2026-12-19）

成果只在 #1149 本地源，未推送、未合并、未部署，零新增费用。
326 转完整 0、还剩 326，签收新增 0，不虚报。

## 注入前三个真断点（已修）
1. `screenProfile` 从未注入任何生产调用方：ScanExecutor 每轮
   `runSupplyScan(profile:null)`，漏斗恒 null，入选结果不存在，
   正式入口无从消费。
2. 扫描桥 `createScanFetchBatch` 把腾讯批量行剥到只剩
   code/price/时点（名称/pe/量比/换手/成交额/市值全丢），
   即使注入 profile 因子也全缺只能未判定、观察池无名称。
3. 桥 `snapshot()/wiredLine()` 与正式页 `renderScanStatus`
   只报扫描库存/覆盖，漏斗入选零展示。

## 行业字段真实核对（2026-12-19 周六晚实测）
- 腾讯批量行（600000/000001/300750，12-18 收盘）：字段全集
  code/name/price/涨跌/pe/pb/量比/换手/成交额/市值等，
  **无个股行业字段**。
- 新浪报价行：status/code/name/开高低/量额/日期时刻，
  **无行业字段**。
- 新浪 49 行业榜实测 ok：只有板块聚合+领涨股
  （造纸行业 top，领涨顺灏股份），**无成分映射**，
  不能反推个股所属行业。
- 结论：行业桶只有行上真有行业字段时才成立。新增
  `industryFieldAudit` 逐轮审计 industry/sector/industryName/
  sectorName 在场数；缺失时入选进 overflow
  `sector-missing-undecided`、展示「未判定（行业字段缺失）」，
  不猜桶、不拿领涨股反推。状态名用 `absent` 不用 `missing`
  （判定真源深扫拒 missing，缓存会拒存，实测复现）。

## 落地
- `muse-distill13-supply-scan.mjs`：`industryFieldAudit` +
  `watchPoolView(scan)` 观察池视图模型（恒 signal:false、
  伪造 signal:true 忽略登记、profile 未注入恒
  profile-not-injected 未判定不自创阈值、候选带
  代码/名称/漏斗分/红旗封顶/行业/来源日期、overflow 原因）；
  `runSupplyScan` 结果自带 industryAudit+watchPool（含无新鲜行路）。
- `muse-distill13-screening.mjs`：漏斗结果带回 sectorBucket
  配置供展示核对行业字段。
- `muse-scan-core-bridge.mjs`：fetchBatch 保留筛选/展示字段
  （行业有才带无不造）；`setScreenProfile` 注入面
  （validateScreenProfile 校验、不过拒绝不覆盖旧 profile）；
  snapshot 暴露 watchPool/screenProfileInjected（全市场/重点
  取较新一轮 scan）；wiredLine 附观察池摘要 signal=false。
- `muse-live.html` 正式入口：宿主注入
  `window.__FAYO_SCREEN_PROFILE__`（声明式阈值归
  六形态/十四/36/22池，本页不自创；自报来源未核不升级
  正式选股）经 setScreenProfile 接入；扫描区渲染观察池候选表
  （代码/名称/漏斗分/行业/来源日期/signal=false）+ overflow
  原因，profile 未注入如实未判定。

## 验证
新增 `V6_BO/test/muse-distill13-watchpool.test.mjs` 6 项：
行业审计 present/absent、无行业不猜桶进 overflow、
真实行业字段同行业只留 1、profile 未注入/伪造 signal、
桥字段保留+注入校验+全市场轮 snapshot 观察池候选、
正式页渲染面。合跑 distill13 四文件+scan-bridge+
06-scan-trigger+live-formal-entry+live-ui-restore+
distill-hub-registration **39/39 pass**；
architecture-convergence 13/13 pass。

## 未验（如实）
- 正式策略 profile 真值注入（阈值归六形态/十四/36/22池，
  待主工程/宿主供给，本层不自创）；
- 个股行业真源（腾讯/新浪批量均无，待授权源如扶摇/东财
  成分或主工程名册字段；在此之前行业桶恒未判定）；
- 自然盘中全市场轮观察池真实候选、真机渲染。
- 对应原编号（代表，逐号验收另计）：POOL14/MD13 扫描筛选、
  MD11/SYS42/C26 供数契约。
