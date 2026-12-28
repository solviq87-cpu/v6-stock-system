# 12再下一波：116审计 missing103 逐项取数推进（2026-12-19）

> 边界：新增 `muse-p1a-public-supply.mjs` + 本路专项 +
> 本凭据；本地源 #1149，未推送、未合并、未部署、零
> 新增费用。116 与 326 交集 0，**转完整仍 0/326、
> 剩余 326，正式签收 453/1229 新增 0**。partial/ready
> ≠ 转完整/签收，acceptance 恒 not-formally-accepted。

## 结论先行

missing 103 逐项分类完成（与审计基线逐号对账）：
**公开可取 14 / 公开部分 31 / 登录后端真值 32 /
内部账本策略 22 / 视图真机 4**。公开 14 条已真取
（2026-12-19 晚实测，源失败 0），喂回审计：
**missing 103→89，realPayloadVerified 7→21**
（ready 5 + partial 16，rejected 6 不变）。登录真值
32 条只列清单，开发侧不自产、不冒充。

## 公开真取 14 条（adapter-mapped，来源/范围/口径标注）

| 条目 | 真取来源 | 实测值（2026-12-18） |
|---|---|---|
| REVIEW01 每日市场复盘 | 腾讯 getBoardRankList 全分页扫描 | 涨1477/跌2919/样本4605，scope 明示沪深主板+创业板不含科创板/北交所，不冒充全市场5582 |
| C02 市场脉冲 | 腾讯扫描广度+新浪三指数 | 上证3619.74/深证10722.548/创业板2338.389，同日同批次 |
| REVIEW02 涨停池 | 东财 push2ex ZT | 50 只，tc 对账完整 |
| REVIEW03 炸板池 | 东财 push2ex ZB | 17 只 |
| REVIEW04 跌停分析 | 东财 push2ex DT | 12 只 |
| REVIEW05 连板梯队 | ZT 池 lbc 分组 | 3板2只/2板8只/1板40只 |
| REVIEW06 题材主线 | ZT 池 hybk 聚合 | caliber=industry 明示、claimedTheme=false，行业聚合不冒充题材；电力/IT服务Ⅱ各4只居首 |
| REVIEW07 龙头榜 | ZT 池 lbc 排序 | scoreCaliber=limitUpDays 明示，国光电器/汇源通信3板居首 |
| FN084 新闻证据 | 巨潮公告（600000） | 《绿色金融债券发行完毕的公告》2026-12-17 发布，knownAt=取数时点 |
| C05 全局搜索 | 腾讯 smartbox | 600000→浦发银行，前导零保留 |
| C06 个股详情 | 新浪日K+MoneyFlow | 30 根末根2026-12-18，volumeKnown=true，fundFlowKnown=false 如实（MoneyFlow 形状未命中不填） |
| EV13 分时 | 新浪5分钟K | 48 点目标日排序 |
| R04 公开扫描批次 | 腾讯扫描 | scanned=total=4605 对账 |
| R05 过期识别 | 新浪报价时点 | generatedAt=12-18 15:00，claimedStale=true 复算一致 |

防假绿：信封过判定真源 payloadRejection；池 tc 与
行数不一致、扫描不完整、指数串日整源不供；逐源失败
隔离登记 errors，该条保持 missing 不填零（专项 C3
实测涨停池挂→相关4条保持 missing）。公开供数经
supplyById 直供，不改名内部路由/内部池。

## 登录后端真值清单 32（须本人登录/后端回包，不自产）

- 锁/设备/发布：FN072 FN048 FN049 FN053 FN067 FN047
  （敏感值不入供数）
- 持仓/资产/模拟：FN021 C08 C10（账户锚点只认会话）
- 推送回执：FN050 C11（须真实通道+发送回执）
- 研究档案/证据：FN085 FN079 FN080 FN076 C24 C40 EV07
- 研究运行/容量/日志：FN091 FN092 FN094 FN100 FN102
  C30 C32 R14
- 策略标记/统计/仪表盘：FN015 FN011 FN018
- 订阅/助手/学习：C38 C39 FN098

解除条件统一：本人登录后宿主取声明路由回包，以
sourceKind=fetched 复跑 `auditP1aRealPayloads` 登记。

## 公开部分 31（公开字段可供，关键真值内部，不拼凑）

- 逐池 12：POOL03 POOL04 POOL08 POOL09 POOL12
  POOL13 POOL14 POOL15 POOL16 POOL17 POOL18 POOL19
  （分母公开名册可供，count/items 内部池判定，公开池
  不得改名冒充；解除=poolBoard 行+逐池同日分母）
- 内部候选路由 5：FN004 FN005 FN006 FN007 FN008
- C03 七池、EV08 池状态、EV12 晋级核验、C01 切后台
  状态、C12 采集归档、C17 成分生效区间、FN081 板块
  档案日、C18 大资金口径、C19 撤回/结论、C26 采集
  动作、C04 冻结信号、FN016/FN017 竞价归档、
  REVIEW08 竞价复盘口径

## 内部账本策略 22 / 视图真机 4

- 内部：REVIEW09 REVIEW10 REVIEW11 REVIEW12 REVIEW13
  R15 R17 R18 R20 C20 C21 C23 C29 EV02 EV03 EV09
  EV10 EV11 C22 C31 C37 EV06（复盘账本/Radar 口径/
  策略判定，公开行情不得反推，阈值 spec 不自创）
- 视图真机：C33 版本三元组、EV14 缺项呈现、C36 本机
  偏好、R22 双端真机

逐条 need/unlock 在 `P1A_MISSING103_CLASSIFICATION`
（classifyP1aMissing103() 汇总），与审计 missing 集
逐号对账由专项 C1 守卫，分类漂移即红。

## 验证

- 新增专项 `muse-12-public-supply103` 3/3：103 分类
  逐号对账、公开14供数 missing103→89/verified7→21、
  源失败隔离。
- 关联：本路+extractor116+live-supply 11/11；
  architecture-convergence 13/13（新模块接判定真源
  实调用）。未跑全量（20 路并行同目录，待中央攒批）。
- 真实取数实跑 1 次（上表），源失败 0。

## 剩余 / 中央待办（如实）

- 中央：`muse-live.html` 审计区尚未接
  fetchP1aPublicSupply（本路未直改共享页防并行冲突）；
  宿主刷新后可调用公开供数合并 supplyById 再审计，
  登录回包与公开供数来源须分列标注不混拼。
- REVIEW01/C02 广度范围为腾讯 aStock 4605，非全市场
  5582；全市场广度待名册全集扫描口径裁决。
- 未验：登录真实回包 32 条、正式入口实测、真机双端、
  自然盘中、全量回归与 CI、中央/主工程裁决。
  转完整 0、326 剩余 326、签收新增 0。
