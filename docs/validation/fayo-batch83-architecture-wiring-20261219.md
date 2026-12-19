# batch83 本地并行线收口 + 判定真源架构扫描（2026-12-19）

基线 batch82 `e819a3b`。本地全量曾唯一 fail 为架构扫描
「业务模块必须 import state 或经 runtime businessRejection」，
未接模块为并行线新模块。本批攒 18 组统一测试审查单次推送，
禁止小批；未扩 research。

## 18 组

1. card-wiring-tiers 接判定真源（拒绝路由不计接线完成）
2. flow-market-pool-stock（市场/十四/36 拒绝回包未判定）
3. p2a-fdget158（信封 ok 非真值字段不消费，FD001 的 ok 字段本身豁免）
4. p2b-permission-guard（拒绝载荷守卫不放行）
5. p3a-write-classify（ack/回读拒绝闸门）
6. p3bc-closeout（信封拒绝不复核、拒绝证据不送审）
7. batch82-market-timeliness（ok 非真值 + 模拟载荷拒绝）
8. card-tier-verify（拒绝载荷 verdict=rejected 且不计）
9. integration-hub（统一派发信封闸门）
10. radar-review-paper-risk-core 四域（拒绝回包整包隔离）
11. p1a-closeout 集成
12. p1b dispatch 接线
13. p3bc dispatch 集成
14. p2a-card-candidate
15. core-chain
16. candidate.html
17. batch83 架构原反例回归测试
18. 1229 晚间进度凭据

口径说明：字段提取/证据复核/统一派发用顶层信封判定
（isRejectedOk），因嵌套 status/staleRate 等是业务数据，
全量 payloadRejection 会误杀合法证据（p2a/p3bc 原反例已证）；
权限守卫/流程/卡核验/四域用全量 payloadRejection。

## 三计数（分开，不混）

- 专项测试：本地全量 1340/1340，fail 0、cancelled 0
  （未排除任何文件；相关专项 115/115）。
- 1229 分布（晚间进度凭据口径）：已签 453 + 代码完整等集成 362
  + 还需继续开发 390 + 外部阻断 24 = 1229。
  代码完整等集成不等于签收。
- 正式签收：453/1229，本批新增 0。

## 审查与未验

- API sol 整批单次小审查空返回（534 tokens），按规不重试，
  不冒充已审查通过；本地原反例回归为本批证据。
- 未合并、未部署、不签收。真实回包逐卡、正式入口集成、
  真机双端、盘中、飞书实发、写闭环仍未验，外部项不冒充。
