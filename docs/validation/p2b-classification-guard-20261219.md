# P2-B 权限契约 134 条复核分类 + 简单项守卫（2026-12-19）

范围：423 路由权限 32 + rolePermission 102（33+27+42）=134。
方法：对最新本地代码（batch81 后）逐条探针 audit/edit/view/空/
错路由/错 method/垃圾值，原反例实测。只新增独占文件，未改共享
文件、未推送、未合并、未部署、不签收、零新增费用。
新增：`V6_BO/public/nova/muse-p2b-permission-guard.mjs`、
`V6_BO/test/muse-p2b-permission-guard.test.mjs`、本文件。

## 分类口径（下一步可独立推进难度，非签收层级）
- 简单：离线判定假通过可堵死，本守卫已补，待中央接线。
- 中等：须共享接线/契约词表/白名单逐条裁决，离线可做但超独占文件。
- 复杂：须主工程裁决或真实后端/预认证承接面，离线不可闭合。
三类剩余都仍含正式入口/真实回包/后端鉴权/全量回归/正式签收，
不因分类靠前冒充完成。正式签收仍 453/1229，本线新增 0。

## 简单 65（守卫已补，待中央并入判定真源后原反例复跑）
- 423 路由权限 31：RT052 RT101 RT022 RT076 RT084 RT085 RT086
  RT096 RT047 RT104 RT015 RT002 RT004 RT008 RT010 RT013 RT050
  RT067 RT090 RT100 RT048 RT012 RT020 RT021 RT024 RT026 RT057
  RT059 RT060 RT063 RT066。缺陷：dispatch423 不核入参 method/
  身份来源，DELETE、method 数组、authenticated=false、
  sessionRole 不一致、自报 executed 均 partial。守卫全拒，
  对载荷 partial（后端未验）。
- mod0912 路由类 14：RT025 RT051 RT058 RT061 RT062 RT064 RT068
  RT069 RT070 RT074 RT075 RT080 RT083 RT089。缺陷：batch70
  三份 routeCheck 收敛漏了第四份，route() 无 route 串项校验、
  method 数组 String() 强转，错路由+对 method 仍 partial。
  守卫拒串项；edit 对载荷如实 partial（未入白名单），view 拒。
- C13：仅凭 role、垃圾 action 即 executed/ok=true。守卫须
  action 枚举 + clearedProtectedState=true +
  staleResponseRestored=false，最高 partial。
- SYS 值域 14：SYS07 SYS10 SYS12 SYS16 SYS17 SYS19 SYS20 SYS22
  SYS28 SYS30 SYS34 SYS35 SYS36 SYS44。存在性判定/值域过宽，
  垃圾值、truthy 非布尔、负预算、超容量此前 executed。
  守卫逐条值域，合法最高 partial（恢复/长稳实操仍未验）。
- FD 敏感字段 5：FD057 FD066 FD071 FD072 FD087。view 角色此前
  partial。守卫仅 edit 可判、原值不回显、后端签发未验。

## 中等 61（剩余编号，待中央/主工程接线裁决）
- 路由未入白名单/契约逐条 34：RT073 RT016 RT003 RT019 RT049
  RT105 RT088 RT072 RT081 RT082 RT017 RT018 RT078 RT079 RT091
  RT092 RT094 RT005 RT009 RT027 RT028 RT029 RT032 RT033 RT035
  RT053 RT054 RT055 RT056 RT097 RT098 RT102（32）+ RT077 RT103
  （专用业务参数域已实，待真实回包/通道契约）。禁止批量加白名单，
  尤其 release/source/auth 写路由须后端身份校验先行。
- 动作/流程 21：C14 C34 C35 FN051 FN052 FN054 FN056 FN057 FN058
  FN059 FN060 FN061 FN062 FN064 FN068 FN069 FN070 FN071 FN073
  FN074 FN075。判定层已多为 partial/fail-closed；剩余 step-up/
  accountAuthority 契约、confirm 重放过期、预认证动作
  （FN068/070/071 等现须 edit，登录前不可达）窄入口设计。
- SYS/报告 6：SYS11 SYS25 SYS26 SYS27（判定已实，待接正式
  会话/入口）、REPORT09（自报四域，待证据来源绑定）、
  STATE07（待统一分发正例载荷口径与原反例复跑）。

## 复杂 8（剩余编号，离线不可闭合）
RT095（V/E 期望冲突待主工程裁决，守卫不放开）；
A 类匿名/受信 7：RT030 RT031 RT034 RT036 RT037 RT038 RT039
（字母定义、预认证承接面、OTP 滥发/枚举/限流、后端鉴权）。

## 分开统计
- 专项测试：新增 6/6 通过（原反例逐组复跑，含现行 dispatch
  仍假通过的对照断言，中央接线后须改断言为拒绝）。
- 1229 分布与正式签收：未变（full37/partial715/missing477；
  签收 453/1229 新增 0），干净轮次仍 0，不申请交付。
- API gpt-5.6-sol：911 tokens（首调 659 返回空、复核 252
  答无绕过），本地实施控额度。

## 剩余缺陷/外部项
守卫未接共享派发/正式入口，接线前正式路径假通过仍在；route
带 query 的合法载荷会被守卫精确匹配拒绝（fail-closed，中央
接线时按 permissionFor 规范化口径决定）；SYS 恢复/长稳、
FD 后端签发、C13 真实会话失效均未实操。RT095、字母定义、
敏感写 step-up、真实登录回包逐卡、真机、飞书实发、写闭环
实调、全量回归与正式签收归主工程/外部，未冒充。
