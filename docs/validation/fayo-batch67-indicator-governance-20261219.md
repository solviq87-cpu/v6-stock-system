# batch67：指标治理与开发方式调整（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
本批为方式调整后的首个攒批：本地模块化完成、统一测试审查、单次推送，
不再每完成一组指标就触发 CI。

## 核对结论：新增指标与原 1229 条/策略需求的对应

核对方法（机器检索，非印象）：723 条语义标题关键词检索 +
卡片字段契约核对（40 卡/268 唯一绑定/105 路由）。

- 标题有命中：量比（分时量比复算）、换手（流通盘时点与换手率独立复算）、
  回撤（最大回撤及失败案例）、形态（六大形态专项验证）、十四（EV02）、
  36 规则（C29/EV03）、板块/指数/雷达/复盘/证据。
- 标题无命中：RSI、MACD、KDJ、ADX、MFI、OBV、CCI、Williams、
  Ichimoku（一目）、SAR、Aroon、Vortex、Chaikin、Ultimate、Keltner、
  布林、ATR、VWAP、均线（均线粘合属六形态名称，标题以形态专项表述）。
- 卡片契约：主工程 `/api/analyze` 已供 `ma.ma5/ma10/ma20`，均线正式
  口径已有主工程来源，本地 technical 只作离线交叉核对，不重复造正式口径。
- 十四条件与 36 规则的具体条目内容未确认（op 契约待主工程），
  不能以"常见指标大概在里面"推测 RSI/MACD/ADX 属策略需求。

## 三档治理（`muse-indicator-governance.mjs`，20 组）

| 档 | 组数 | 组 | 处置 |
|---|---:|---|---|
| strategy | 2 | technical（MA/量比）、volumeStructure | 可继续接策略计算与卡片证据；均线正式口径以主工程为准 |
| business | 6 | returns、pricePosition、volatility、costStructure、gapStructure、candleStructure | 只作复盘/风控/证据上下文，不自创阈值 |
| research | 12 | oscillators、trendStrength(ADX)、moneyFlowIndex、accumulation、cciWilliams、ichimoku、parabolicSar、aroon、vortex、chaikin、ultimateOscillator、keltner | **冻结扩充**：保留已有研究证据，不升级裁决，不再新增同类；去留由主工程按正式策略决定，不擅自删除（删除会破坏既有证据链与测试） |

API sol 分类意见已参考（966 tokens）：sol 以"常见触发"把
oscillators/ADX/volatility 判 strategy，本线从严修正——十四/36
内容未确认前推测不算依据，oscillators/ADX 降 research，
volatility 降 business。分歧如实记录，不冒充一致。

准入硬约束（代码实现 `admitNewIndicator` + 永久回归）：
新指标无 1229 任务编号/正式策略依据、与已有组重复、或与已有组
重叠的，一律拒绝新增；优先复用主工程已有指标与成熟模块。

## 开发/提交方式（即日起）

1. 同类指标如确需新增，10–20 组本地攒批，统一测试、增量红蓝审查后
   由统一代理单次批量推送；不逐组触发 CI。
2. 十路并行开发保留，推送与 CI 查询只由统一代理串行执行，
   减少 GitHub API 重复请求（限流教训见 batch52/54）。
3. 优先原未完成任务：按并行线 B 分桶顺序推进
   P1-A 业务视图接核心链复核 116 条（FN33/C29/EV11/POOL22/R8/
   REVIEW13，编号见 fayo-parallel-b-1229-partial-20261219.md 附录）
   → P1-B 对账 35 + 策略健康 39 → 雷达 21 → P2-A FD-GET 映射 158。
   不再以新增指标组数/测试数代替业务进展汇报。
4. 每批汇报：实际任务编号、业务功能、剩余缺陷；测试数只作附带。

## 本批实际完成与剩余

- 完成：指标三档台账+准入约束+审计（3 条永久回归），
  冻结 12 组 research 指标扩充，明确均线复用主工程口径。
- 业务功能增量：无新业务闭环（本批为治理收口，如实不邀功）；
  核心链已接组数不变，partial 715 / missing 477 不变。
- 剩余缺陷：已知登记 12 项不变，重大新增 0；干净轮次仍 0。
- 真实业务签收：453/1229，新增 0。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中、飞书、
  写闭环、6 卡契约、RT095、453 清单、D24、十四/36 正式条目、
  全量回归与签收归主工程。

## 可复用清单

- 直接复用：`muse-indicator-governance.mjs`（台账/审计/准入）。
- 修改后复用：research 12 组模块（主工程确认策略需要时启用，
  否则可整体移除，移除须同步 pipeline 证据段与测试）。
- strategy/business 8 组继续按证据用途复用，均线以主工程
  `/api/analyze` ma 字段为正式口径。

API sol 消耗：分类审查 966 + 红方 273 = 1,239 tokens。红方成立项（改档位/伪造编号洗白）已补编号格式与去重校验+回归；档位变更本身须主工程确认，代码层无法证明编号真实对应，登记为治理边界。
