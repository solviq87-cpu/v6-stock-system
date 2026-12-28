# 前端接线第十五批（423条第四轮：模块11稳定安全55/10 UI双端26/07模拟盘风险20）

- 统一分支 feat/muse-frontend-wiring-20261218、PR #1149 草稿，423条全部同一分支，不新建分支PR。不合并、不部署、不真实账户/通知。
- 文件边界：仅 muse-wiring-batch15.mjs、muse-wiring-preview.html、muse-wiring-batch15.test.mjs 与本凭据。

## 本批完成（前端视图层，不签正式验收）
- 编号按交接原文重建：模块11 55条、10 26条、07 20条，合计101唯一编号；FD字段11 47条、07 15条含 method/route/path，逐项 present/text，缺失显 —、真零保留。
- 模块07：holdingsView 账户/交易日不一致清空残留、缺价 valuationStatus 非 ok 时市值/盈亏不显数、未核验 brokerVerified 时 canTrade 显否、items 按 code 去重；FN021/FN091/RT100 以编号表+视图绑定，POST 仅守卫不自动调用。
- 模块11：lockView 敏感值（boundPhone/masked）绝不输出原值只显已绑定/—、未知版本 versionKnown=false 不标已更新；devicesView 去重、idle 过期/未知分列；configView POST 与 GET revision 冲突不覆盖；FN047/FN048/FN049/FN053/FN055/FN067/FN072 以编号表+视图绑定，写路由仅守卫。
- 模块10：uiStateView 代次隔离清旧结果、375/390 横滚核查标记、错误可重试如实；ACT/UI/EV14/C36 以编号表绑定，真实双端点击待主工程联检不冒充。
- 预览页新增模块11/10/07区，只读查询持仓与身份状态，失败如实不吞错。

## sol 产出审查拦下并修正（质量记录）
1. 首调 3,234 tokens 推理耗尽正文为空，弃用；次调收录前修正以下缺陷。
2. maskSensitive 空白字符串误显已绑定、NaN 未处理，修正为 —。
3. isExpiredIdle 非数字字符串误判，修正为 null（未知）。
4. 预览 b15 复用 b13/b14 作用域内 render 会未定义，审查发现后本地定义 render 并语法复核。

## 测试与消耗
- 专项：batch15 新增7项，全 muse-wiring 89/89 通过；预览语法与行尾空格检查通过。未跑全量（归主工程）。
- API：gpt-5.6-sol 2次共 3,538 tokens（首调 3,234 空返回弃用，次调 304 审查修正后收录）。

## 未实测/阻断（如实）
- 无真实接口回包、双角色、真机、双端真实点击、盘中实测，不冒充完成；正式签收归主工程。
- POST 类（设备批准/撤销/改密/配置/持仓）仅守卫，实际开启与回读待主工程授权联检。
