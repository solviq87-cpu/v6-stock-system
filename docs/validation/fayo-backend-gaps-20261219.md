# 后台接口缺口清单与补齐（2026-12-19 晚）

#1149 本地源，未推送、未合并、未部署、不签收。独占新增三件：
`V6_BO/public/nova/muse-backend-gaps.mjs`、
`V6_BO/test/muse-backend-gaps.test.mjs`、本文件。未改共享文件。

## 完成（可自主部分）

- P1-A 中等 21 条提取接线：并行线已补入 `muse-p1a-closeout`
  （simple 94/medium 0/extractionRemaining 0），本批不重复开发，
  改为机器核对 + 清单：21/21 extractorWired、空载荷无一假 ready，
  每条内部 API/必需字段/复核/剩余证据由 SPECS_423 派生
  （`p1aMedium21Inventory()`）。有独立 GET 路由 11 条：
  FN085 stock-memory、FN015 kline-marks、FN079 stock-observations、
  FN080 stock-observation-status、FN084 news-evidence、
  FN081 public-sectors、FN076 workspace、FN092 agent-status、
  FN094 adaptive-latest、FN100 learning-runtime、FN102 capabilities
  （均 /api/research/*，FN015 为 /api/kline-marks）；
  无独立路由 10 条（EV08/C02/C17/REVIEW06/REVIEW07/C24/C30/C32/
  EV06/REVIEW10）靠上游载荷字段，证据缺口在字段来源而非路由。
- 缺口清单模块：P1-A 复杂 22 + P2-A 复杂 52 逐字段
  路由/路径/类型/权限/缺口原因（`p2aComplexInventory()`），
  390 桶派生更新、已知缺陷探针，全部可机器复核。

## 发现的接线缺陷（未修，归文件所有线）

- FN100 `conditions:[{ok:false}]` 被全量 payloadRejection 误杀为
  error：嵌套业务 ok（条件未满足）非信封拒绝。batch83 口径字段
  提取应用 isRejectedOk 顶层判定；修复后应为 conflict。
  探针 `knownWiringDefects()` 可复现，本批不改共享
  muse-p1a-closeout（并行线所有，避免覆盖）。

## 剩余（后台/外部，前端补不了）

- P1-A 复杂 22：分母/胜率/cohort/封单后端账本、ETF/政策新闻/
  运行日志数据源、回测/助手/明日计划来源、真机双端。
- P2-A 复杂 52：对象/整行契约、单位样本定键、权限/配置后端真值，
  须后端真回包样本逐字段定子键/单位。
- 其余桶（晚间凭据 390，21 转代码完整后派生 369，中央更新凭据
  前不作正式分布）：P1-A22、P1-B113、P2-A52、P2-B69、P3-A77、
  P3-BC36；外部阻断 24 不变。
- 全部真实回包逐卡、正式入口挂载、盘中、真机、飞书、写闭环未验。

## 三计数（分开）

- 专项：backend-gaps + p1a-closeout + p2a-fdget158 = 21/21 通过，
  fail 0、cancelled 0（未跑全量，中央攒批统一跑）。
- 1229：已签 453 + 代码完整等集成 362（晚间凭据；+21 派生 383
  待中央更新）+ 还需开发 390（派生 369）+ 外部 24。
- 正式签收：453/1229，本批新增 0。
