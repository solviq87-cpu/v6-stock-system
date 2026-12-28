# 绯曜FAYO 独立前端接线 · 首批交接（#168）
- 基线：PR #1148 最新 head（建分支时点）；独立分支 feat/muse-frontend-wiring-20261218，草稿PR待主工程集成，不合并dev、不切生产。
- 文件边界：我方仅新增 V6_BO/public/nova/muse-wiring-batch1.mjs、muse-wiring-preview.html、V6_BO/test/muse-wiring-batch1.test.mjs、本文件；不改主工程活跃文件（muse-live.js/html、market.js、operations.js、src/server/**、策略/底层）。
- 首批完成：通用卡片接线引擎（10状态、缺失不显零、搜索筛选/排序缺失置后/分页、fetch超时与权限/断网/异常区分、个股联动事件、XSS转义、卡片渲染展开收起）、22池/六形态注册表、真实接口预览页（/api/state、/api/mobile-digest、/api/kline?code=）。
- 验收编号：对应 #168 前端接线范围（40卡/117功能/268字段/105路由的通用层）；本批不宣称单卡正式签收，正式验收归主工程。
- 专项测试：node --test V6_BO/test/muse-wiring-batch1.test.mjs → 6/6 通过。
- 待后台确认：105路由逐条契约（方法/参数/字段/权限/时点口径）、40卡字段映射表、Radar/复盘/模拟盘只读接口清单；接口变化请同步本文件。主工程集成时只需在 muse-live.html 引入模块并逐卡绑定。
