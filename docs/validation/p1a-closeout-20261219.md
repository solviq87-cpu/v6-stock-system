# P1-A 业务视图 116 条收口分类与补接线（2026-12-19）

分支 feat/muse-frontend-wiring-20261218 / PR #1149，未合并未部署不签收。
基线：本地 batch81，远端至少 496f649。停指标/通用/测试扩充。
本批只新增独占文件：`V6_BO/public/nova/muse-p1a-closeout.mjs`、
`V6_BO/test/muse-p1a-closeout.test.mjs`、本文件。未改共享文件。

## 与 p1a-summary 的差异（最新代码复核）

- EV14/FN047 语义缺陷已在后续批次修复：EV14 required 已改
  errorText、FN047 真实 devices[].id 可过语义门（本地实测），
  不再登记为映射缺陷。
- C23 五期限/FN098 updatedAt·sampleCount/C21 modelVersion 已有
  batch71-line06 提取模块并经 batch72-wire06 接入分发；
  C03/EV08–EV12 已有 batch71-line07 审计模块（后端字段仍缺）。
- poolBoard 已透传 marketFrozen/snapshotDay 等 meta（shell 现行代码）。

## 本批实际补齐（10 条：中等→代码完整等集成）

新增纯提取接线，口径：缺失 null 不填零、比例不反推家数、
原号不输出、无证据风险不得确定、冲突标 conflict 不冒充 ready、
重复嵌套 id 由既有信封门拒绝不静默去重。

- FN072 pending-status：pendingCount/最老等待时长，0 与 oldest 矛盾标冲突。
- FN048 /api/devices 在线设备：offline 行排除并标冲突，与 FN047 分开。
- FN049 lock/phone：只认含 * 且无连续 7 位数字的掩码，原号永不输出。
- FN053 release/requests：只读提取 id/status/createdAt/commit，count 不一致标冲突。
- FN091 risk-center：riskLevel 枚举门，evidenceCount=0 非 unknown 标冲突。
- C33 三版本：页/服/部署提交独立，claimedUpdated 未齐或不一致标冲突。
- FN067 lock/status：authenticated/role/expiresAt/nowAt + 过期判定。
- REVIEW01 每日市场复盘：只提取显式 upCount/downCount/sampleTotal，
  upRatio 不反推；flatCount 为标注 derived 的差值。
- EV14 缺项呈现模型：五要素齐才 ready，errorText/cause 脱敏。
- C36 本机偏好：theme/density 枚举，cloudSyncClaimed 永不声称同步。

以上 10 条代码完整，剩余仅正式入口取数挂载 + 真实回包逐卡核对
（归主工程集成），不计签收。

## 116 条剩余工作量分类（机器可核：P1A_CLASSIFICATION）

- 简单 73（代码完整等集成/真实回包）：POOL01–22、FN003–009（29）；
  C01、C12、FN011、C20、C29、EV02、EV03、FN018、C05、C06、C40、
  EV07、EV13（13）；EV11、FN010、C38、FN016、FN017、R04、R05、
  REVIEW02–05、REVIEW08（12）；C08、C10、FN021、C11、FN050（5）；
  C21、C23、FN098（3）；本批 10 + FN047（11）。
- 中等 21（路由/规格已知，可独立补提取/对齐，未补）：
  EV08、FN085、FN015、FN079、FN080、FN084、C02、C17、FN081、
  REVIEW06、REVIEW07、C24、C30、C32、EV06、FN076、FN092、FN094、
  FN100、FN102、REVIEW10。
  下一批可按本批模式成组补：研究只读路由组（FN076/FN092/FN094/
  FN100/FN102 + C24/C30/C32）、研究证据组（FN079/FN080/FN084/
  FN085/FN015）、板块口径标注组（C02/C17/FN081/REVIEW06/REVIEW07）。
- 复杂 22（前端补不了，归后端契约/数据源/外部）：
  C03、EV09、EV10、EV12、C26、C04、C18、C19、R14、R15、R17、
  R18、R20、R22、C22、C31、C37、C39、REVIEW09、REVIEW11、
  REVIEW12、REVIEW13。
  主因：分母/胜率/cohort/封单等后端账本、ETF/政策新闻/运行日志
  无数据源、回测/助手/明日计划无来源、R22 真机双端。

## 分开统计

- 实际功能：116 条分类完成（简单 73/中等 21/复杂 22，合计 116
  无重复）；本批新补代码完整 10 条，累计代码完整等集成 73 条；
  剩余未补 43 条（中等 21 + 复杂 22）。
- 真实签收：453/1229 新增 0；1229 分布不变。正式入口集成、
  登录真实回包逐卡、真机、盘中、飞书实发归主工程/外部。
- API sol 小审查 1 次 536 tokens：三点风险（冒充签收、原号泄漏、
  无证据定级/填零）均已在实现口径中守住，未发现新增冒充点。
