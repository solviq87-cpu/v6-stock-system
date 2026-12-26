# batch84 本地攒批统一收口（2026-12-19 晚）

基线 batch83 远端 head `0e7a944`。本地多线攒批、统一测试审查、
单次推送，禁止小批；未扩 research（P1-A 中等 21 中含既有研究
编号的提取补齐为存量编号收口，非新增研究扩充）。
推送前已核远端 head 仍为 `0e7a944`，无并行远程推进覆盖。

## 本线 14 组离线缺陷（原反例复跑，muse-batch84-offline-defects）

1. hub 编号 trim/大写归一（FD/P2B/batch82 小写不再未接线；
   15.a/80.i 大小写敏感编号仍 find 归一）
2. hub 原型链编号（__proto__/constructor/toString）hasOwn 防误路由
3. hub opts 透传 P1-A（REVIEW01 串日、FN072 nowAt 此前经 hub 不可判）
4. MD01/02/03/11/13/27 与 batch82 重叠双核取严，codeComplete 同步降级
5. FN048 显式离线形态（'false'/0/'offline'）不计在线
6. FN049 有掩码但 bound 缺失不 ready
7. FN067 authenticated 不由 role 推导
8. FN091 evidenceCount 缺失确定风险等级不外露
9. FN067 role=none 与 FN049 bound/findState 矛盾标 conflict
10. C36 非布尔真值声称云同步冲突
11. UI05 流程 null/非对象入参全步 undecided 不抛错
12. p3bcCheck 原型链/未知编号不抛错
13. 卡片 classify/verify/execute 小写编号归一
14. 直调 extractField/auditMarketTimeliness/p2bGuard 小写归一+原型链防护

同批并行线（各自凭据在仓）：P1-A 中等 21 提取补齐、P2-A complex52、
P3-A 写收口、P3-BC36、P1-B recon/health9、backend-gaps、
card-evidence-display、batch84 core-closure 接线。

## 三计数（分开，不混）

- 专项测试：本地全量见推送提交信息（fail 0、cancelled 0，
  未排除任何文件）；本线相关专项 81/81，新增原反例 14/14。
- 1229 分布：已签 453 + 代码完整等集成 383（362+P1-A21）
  + 还需继续开发 369 + 外部阻断 24 = 1229。
  其余并行线接线补强未转分布，待主工程裁决，不冒充。
- 正式签收：453/1229，本批新增 0。

## 审查与未验

- API sol 整批单次小审查空返回（618 tokens），按规不重试，
  不冒充已审查通过；本地原反例回归为本批证据。
- 未合并、未部署、不签收。真实回包逐卡、正式入口集成、
  真机双端、盘中、飞书实发、写闭环仍未验，外部项不冒充。
