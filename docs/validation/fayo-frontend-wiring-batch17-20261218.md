# 前端接线第十七批（423条强制双轮自查第一轮：API主查+Muse整改+模拟可用性验证）

- 分工：第一轮 gpt-5.6-sol 为主要检查者（清单+源码审查），Muse 负责机器审计、模拟驱动、整改落地与测试；第二轮 Muse 独立复查后续另行执行，不依赖本轮 API 结论。
- 分支 feat/muse-frontend-wiring-20261218、草稿 PR #1149。不合并 dev、不部署、不真实账户/通知、零新增费用（API 用既有额度）。
- 文件边界：仅我方 muse-wiring-*.mjs / muse-wiring-preview.html / muse-wiring-*.test.mjs 与本凭据，不改共享底层/核心风控。

## 检查范围与方法
- 机器审计：423 编号无重复（306 已完成视图层/28 待验证/89 待后台）；235 条 FD 字段规格 method/route/path 与清单逐条一致、0 错位；无 TODO/随机数/假零占位。
- API 主查：喂 423 清单 + batch14/15/16/write 源码 + 预览 b13–b16 段 + 机器审计与模拟结果，产出 F1–F12（高 6/中 5/低 1）。
- 可用性验证：本地模拟回包（明确模拟、非真实数据、不签收）+ 严格按主工程真实 client 契约 {api,invalidate}（无 get/post，仓库 client.js 核实）的 DOM 驱动，逐项操作预览 19 条路径。

## 发现与整改（编号/严重度）
- F1 高 b15/b16 用不存在的 client.get 必挂 → 改 client.api，模块07/11/08/12 预览恢复可达。
- F2 高 executeWrite 用 client.post/request 与真实契约不兼容 → 改 client.api(route,{method:'POST',body})，无 api 明确报错；预览仍禁写。
- F3 高 push-log 守卫后置且缺角色默认放行 → 请求前 ensureRole 守卫，view/未知零请求；pushLogView 改 fail-closed（非 edit 拒绝）。
- F4 高 b14 字段未按 route 过滤，FD096 串包假 present → method+route 双过滤，capital-policy 独立查询独立回包。
- F5 高 b16 未渲染 FD013–017 与明细 → 逐字段表+去重明细行+result 全展示。
- F6 高 306 中 41 编号无字面出现（FN003–009/FN015/FN079/080/084/085/EV07–13/POOL01–22）、devices/config/uiState/report 函数未挂载 → 新增 BINDING_EVIDENCE 41 条绑定证据表（编号→视图/路由）；b15 挂载 devicesView/configView/uiStateView（独立查询）；b16 挂载 reportView+FOUR_STATE 四态数据源。注：306 口径仍偏宽，逐条「已挂载/仅注册表」分层留第二轮独立复查与主工程签收，不在本轮冒充。
- F7 中 b15 双接口同 try 串行遮蔽 → holdings/lock/devices/config 各独立 try 分区展示。
- F8 中 countMismatch 分页误报 → 改 shown 与原始 log 行数比对，新增 rawCount/dedupRemoved 分列。
- F9 中 雷达写动作挂 C13 与清单 C38 不符 → 改 C38（预览选项同步）；planWrite receiver V 权限与 actionGuard edit 口径差异保留待主工程契约确认。
- F10 中 89「待后台」混杂后台缺失/前端未接/待开启/POST 查询/FD 回包字段 → 本轮已修前端写契约（F2）并将四态标签改为「待后台/待开启联调」；逐条责任拆分需后台路由清单，登记外部依赖，不擅自改数。
- F11 中 REPORT04 条称完成又列待验证、reportView 未绑数据 → 以待验证为准，reportView 已绑 FOUR_STATE（306/28/89/0=423）在预览展示。
- F12 低 预览标题仍第十批 → 改「423条第一轮自查整改版」。
- 补充：FN078/FN086/FN087 原代码无字面/路由不存在 → 新增 RESEARCH_ACTION_IDS（capture/publicContext/linkedIntelligence 路由+守卫，auto=false 不自动调用）。
- API 审查修正我方一处：无字面编号实为 41 条非 45 条，已按 41 落地并测试锁定。

## 实际可用性验证（模拟回包，非真实签收）
- 整改前：19 路径中 b15/b16 必挂（client.get is not a function）、b14 串包假 present、写执行器契约不兼容；其余 16 路径走通。
- 整改后复验 19/19 走通：初始渲染、b1 state、b3 K线、选卡 C03/C05、bboard 展示区、bov 总览、bgq 搜索+点结果联动 C06/C40、brev、blearn、bshell 40卡外壳+写演示、bpool 22池、bwact 写卡守卫、b10 专用读数、b13/b14/b15/b16 字段视图、注册表筛选。
- 查看角色专项：b16 零请求不展示；b10 编辑路由不发请求。C03 七池中模拟仅 matches 有回包、其余如实显加载失败（模拟缺档，非缺陷）。
- 未走通/未实测：真实接口回包、真实双端点击（375/390 真机）、写闭环实调（预览禁写）、飞书实发——均待主工程联检，不冒充。

## 测试与消耗
- 专项：node --test V6_BO/test/muse-wiring-*.test.mjs → 98/98 通过（原 93 + 新增 audit1 5 项）。未跑全量（归主工程）。
- API：gpt-5.6-sol 1 次，26,895 tokens（prompt 19,429 / completion 7,466，含 reasoning 2,048），无空返回；产出 F1–F12 经 Muse 核对源码后整改，未照抄。

## 剩余问题与外部依赖
- 306 逐条分层（已挂载可执行/视图模型未挂载/仅字段注册表）与 89 责任拆分：第二轮 Muse 独立复查 + 主工程后台路由清单。
- 28 待验证（ACT15/UI9/REPORT4）需真实双端/逐卡验收；写开启、回读冲突、正式签收归主工程。
