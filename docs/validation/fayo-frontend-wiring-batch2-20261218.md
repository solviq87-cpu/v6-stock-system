# 绯曜FAYO 独立前端接线 · 第二批交接（#168）
- 基线：分支 feat/muse-frontend-wiring-20261218（首批 4327c9c），草稿 PR #1149，base 为 #1148 集成分支；不合并 dev、不切生产、不发通知。
- 文件边界：仅新增 V6_BO/public/nova/muse-wiring-registry.mjs、V6_BO/test/muse-wiring-registry.test.mjs、本文件，并更新我方 muse-wiring-preview.html；不改 muse-live.js/html、market.js、operations.js、src/server/**、策略底层。
- 数据来源（只读提取，不虚构）：docs/validation/fayo-muse-handoff-20261215/integration/cards.csv（40 卡、105 唯一路由、验收判据、接口说明）、fields.csv（268 字段，覆盖 32 条路径）、API_CURRENT.md（合同更正已消费：持仓布尔键、ok=false 不保存等归主工程接口层）。
- 完成：卡片注册表 CARD_REGISTRY / 字段绑定 FIELD_BINDINGS / 路由索引；查询 API（关键词/优先级/路由/绑定状态筛选、fieldsForCard、cardsForRoute 同路由联动、stats）；buildCardViewModel 接入首批引擎 formatField（缺失显 —、真实零保留、pending 路由显「待后台确认」且字段为空不虚构）；预览页新增 40 卡搜索筛选、点卡展开路由/字段/判据、点路由联动同路由卡。
- 绑定状态统计：40 卡 = 已确认 7 / 部分确认 16 / 待后台确认 16 / 本地偏好 1（C36 外观无路由）；105 路由中 32 条有字段契约、73 条待后台补字段契约。
- 验收编号：对应 #168 前端接线范围 C01–C40 通用注册层；本批不宣称单卡正式签收，正式验收归主工程。
- 专项测试：node --test V6_BO/test/muse-wiring-registry.test.mjs V6_BO/test/muse-wiring-batch1.test.mjs → 10/10 通过。小范围集成检查：注册表与首批引擎同目录 import、预览页引用路径一致。
- API 消耗：gpt-5.6-sol 2 次调用共 7,272 tokens（首调 4,329 空返回已弃用，次调 2,943 产出查询层，Muse 审查实测后收录）。
- 待后台确认清单：73 条无字段契约路由（见 PR 说明/注册表 pending 状态）逐条补方法/参数/字段/权限/时点口径；117 功能逐项映射与 40 卡字段级联验归主工程集成后统一验收。接口变化请同步本文件。
