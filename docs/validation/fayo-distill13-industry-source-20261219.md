# 13号再下一波：个股行业真源核查（2026-12-19）

成果只在 #1149 本地源，未推送、未合并、未部署，零新增费用。
326 转完整 0、还剩 326，签收新增 0，不虚报。

## 断点
筛选漏斗行业桶需要个股→行业成分映射。上一波实测：腾讯批量行/
新浪报价行无行业字段；新浪 49 行业榜只有板块聚合+领涨股、无
成分映射，不能反推个股所属行业。本波核查公开免费成分映射的
授权，口径：**授权明确才接，缺失未判定**。

## 候选核查结论：无一源可直接接
公开可看 ≠ 授权可程序化复用。逐项裁决（代码内
`INDUSTRY_SOURCE_CANDIDATES` 同步登记）：

| 候选 | 体系 | 裁决 | 依据 |
|---|---|---|---|
| 中国上市公司协会《上市公司行业分类结果》 | 证监会（门类/次类/大类） | 待授权 | 半年度公开 PDF、逐股权威口径（2026 年上半年版已发布）；未查到明确复用授权条款，不抓取 |
| BaoStock `query_stock_industry` | 申万一级 | 待授权 | 免费免注册 API；官网未见明确数据授权条款，第三方称非商用，申万分类授权链未证实 |
| 申万宏源行业分类成分 | 申万 | 待授权 | 分类体系与成分调整为申万宏源研究成果，未见开放授权 |
| 中证全指行业指数成分 | 中证 | 拒绝 | 指数成分/权重为中证指数授权商品，官网展示不等于授权复用 |
| 新浪行业板块成分（网页接口） | 新浪 | 拒绝 | 新浪财经用户协议：未经书面授权不得复制/抓取/数据使用（2025-09-17 版） |
| 东方财富行业板块成分（push2/clist） | 东财 | 拒绝 | 网页接口无开放授权且有风控封禁先例，不绕限制 |
| Tushare `stock_basic` 行业字段 | Tushare | 待所有者 | 需本人 token/积分，属所有者账号权益，未注入不接 |
| AkShare 行业成分封装 | — | 拒绝 | 封装代码许可证不转移底层数据授权（东财/申万同上游） |
| 所有者自备/已获授权映射文件 | 注入时声明 | 附证据可接 | 所有者确认权利来源并附证据说明 |

解除条件（任一）：所有者提供自备映射文件并确认权利来源；或
取得中上协/申万/BaoStock 书面授权；或所有者注入本人 Tushare
token 权益下导出的数据。条件满足后经下方门控层即接，不改代码。

## 落地（授权门控接入层，非只报告）
- 新增 `V6_BO/public/nova/muse-distill13-industry-source.mjs`：
  - `INDUSTRY_SOURCE_CANDIDATES` 候选裁决登记；
  - `buildIndustryMapping`：须同时带 sourceId/taxonomy/asOf/
    maxAgeDays/license{basis,evidence}。无授权、被拒源自报
    开放许可证、体系冒充（中上协数据标申万）、过期/未来/
    非法日历日、未声明保鲜期 → 整批未判定；行级代码归一
    （复用 `normalizeStockCode`，裸码歧义不猜）、同股冲突
    整股未判定不取任一、坏行登记；接判定真源
    `payloadRejection`，拒绝信封不跑。
  - `enrichRowsWithIndustry`：命中写 industry+出处三件套
    （source/taxonomy/asOf）；未命中 industry:null 未判定；
    行上自报行业不冒充真源，登记 discardedSelfReported。
- `muse-distill13-supply-scan.mjs` `runSupplyScan` 新增
  `industryMapping` 注入面：显式注入时只有映射命中行业进
  漏斗、未判定映射整批未判定；映射指纹折入缓存键（映射变
  旧扫描结果永不命中）；`industryAudit` 带 mappingStatus/
  mappedCount/coverage。未注入保持上一波审计口径。
- 真缺陷修复：`applySectorCap` 此前把空串/空白/非字符串行业
  当有效桶选中（探针复现），绕过未判定；现只有非空字符串
  行业成立，其余进 overflow `sector-missing-undecided`。

## 验证
新增 `V6_BO/test/muse-distill13-industry-source.test.mjs` 6 项：
候选无一可直连/被拒源须书面授权/体系冒充拒、授权映射成立与
冲突整股未判定、过期未来非法日未声明保鲜期、注入出处与自报
不冒充、行业桶空值绕过修复、扫描链有映射同行业只留 1/无映射
恒未判定且 signal:false。合跑 distill13 五文件+
architecture-convergence **45/45 pass**。

## 未验（如实）
- 真实授权映射文件注入（等所有者提供/授权，见解除条件）；
  当前生产行业恒未判定，不冒充已接真源。
- 正式入口/桥注入 industryMapping（待中央集成防并行冲突）。
- 对应原编号（代表，逐号验收另计）：POOL08/POOL14 行业分散
  与扫描筛选、MD13 供数、MD11/SYS42 供数契约。
