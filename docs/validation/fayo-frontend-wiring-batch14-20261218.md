# 前端接线第十四批（423条第三轮：模块06雷达板块48/09复盘学习45）

- 统一分支 feat/muse-frontend-wiring-20261218、PR #1149 草稿，423条全部同一分支，不新建分支PR。不合并、不部署、不真实账户/通知。
- 文件边界：仅 muse-wiring-batch14.mjs、muse-wiring-preview.html、muse-wiring-batch14.test.mjs 与本凭据。

## 本批完成（前端视图层，不签正式验收）
- 编号按交接原文重建：模块06 48条、09 45条，合计93唯一编号；FD字段06 13条、09 7条含 method/route/path，逐项 present/text，缺失显 —、真零保留。
- 模块06：radarView 批次 fresh/stale/unknown/future、过期不显实时、rows code+condition 去重且无 code 不展示；receiverView C38 status/revision/focus/minimumPriority，POST回读与GET不一致 conflict 且不覆盖；capitalPolicyView C18 researchOnly 时 canTrade/canNotify 展示否（研究限定），估计值不冒充成交；FN082/FN083/FN016/FN017/FN081/REVIEW02-08/R04/R05/R14/R15/R17/R18/R20/R22/RT002/RT004/RT008/RT010/RT013/RT050/RT067/RT090 以编号表+视图绑定，POST 仅守卫不自动调用。
- 模块09：reviewView 复盘 rows 去重、day 不一致清空残留、windows 未到期/无法估值/零变化/已观察分列；learningView 未启用/缺失因子/样本外分列，缺失不显成功；FN019/FN077/FN093/FN108/FN101/FN105 等 POST 仅 actionGuard（edit 才允许、auto=false）；REVIEW01/09-13/EV06/RT012/RT020/RT021/RT024/RT026/RT057/RT059/RT060/RT063/RT066 以编号表+视图绑定。
- 预览页新增模块06/09区，只读查询雷达接收与选股复盘，失败如实不吞错。

## sol 产出审查拦下并修正（质量记录）
1. 首调 6,284 tokens 推理耗尽正文为空，弃用；次调收录前修正以下缺陷。
2. receiver 路径错位（C38.*），修正为 result.receiver.* 且 minimumPriority 在 preferences 下；POST 覆盖 GET 修正为冲突保留 GET。
3. capitalPolicy 路径错位，修正为 result.*。
4. review windows 取顶层错误，修正为 result.rows[].windows[]；day 取 result.day。
5. radar 无 code 行去重塌缩，修正为不展示；learning 空数据误判 success 修正。
6. missing 把空字符串当缺失，修正为与既有口径一致（空字符串保留展示）。

## 测试与消耗
- 专项：batch14 新增7项，全 muse-wiring 82/82 通过；预览语法与行尾空格检查通过。未跑全量（归主工程）。
- API：gpt-5.6-sol 2次共 7,799 tokens（首调 6,284 空返回弃用，次调 1,515 审查修正后收录）。

## 未实测/阻断（如实）
- 无真实接口回包、双角色、真机、盘中实测，不冒充完成；正式签收归主工程。
- POST 类（采集/回测/工作区/因子/扫描/模型检查）仅守卫，实际开启与回读待主工程授权联检。
