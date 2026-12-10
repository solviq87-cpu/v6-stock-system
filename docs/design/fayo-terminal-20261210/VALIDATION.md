# 验证记录

工作区 Node v24.22.3 / Chromium；非用户真实手机。本批不对自然交易日、供应商实时数据、实际飞书接收或生产发布作验收。测试数据只存在原隔离fixture或命名组件fixture，不进入生产页面。

## 已执行

- `npm run check`：通过；发现新浏览器入口须登记原CI目录后，保留原门禁修复登记，未改审核脚本。
- `node --test V6_BO/tests/fayo-product-contract.test.js V6_BO/tests/fayo-integration-gates.test.js V6_BO/tests/fayo-ux-acceptance-group1.test.mjs V6_BO/tests/decision-mini-kline.test.mjs`：27/27。原离线启动图首次拒绝新依赖；已将两个新模块加入原SW并递增缓存后复验。
- `node --test V6_BO/scripts/build-fayo-static.test.js`：20/20。首次环境缺V6_WEB依赖失败，随后按原lock安装现有依赖，未变依赖或lock。
- 原 `fayo-decision-browser-check.js`：1366 `/` 与390 `/m` 实际通过；原门禁拒绝、选择联动、只读身份、模拟预填/取消、账本不变断言保留。
- 新 `fayo-card-system-browser-check.cjs`：320/390/768/1366/1920 × light/dark 共10场景通过；实际测试零值、未知、文本注入、11类语义、OHLC表格值、键盘展开、44px目标、更新保持展开及整页无横向溢出。减少动效环境；价格表summary文本实测深浅均超过4.5:1。初次组件夹具遗漏原fy-decision-cards容器且主题属性挂错层，新增对比度断言暴露1.03:1；已按真实app类/容器/html主题修正fixture后10/10通过，未放宽断言。该组件检查不等于全站WCAG或真机。
- 三方向HTML结构原型：真实Chromium切换三方向、移除/恢复及固定风险卡通过；手机宽度与主题截图已生成。首次 file:// 被浏览器策略阻止，改用本地HTTP供稿测试，没有更改浏览器策略。
- 原全量 `npm test`：首轮15122测试，15076通过、41失败、5跳过；包含缺BO/Web锁定依赖、Python模型环境不符，以及本批两处离线/CI登记缺口。失败证据留在 `/workspace/qa/full-regression.log`，不能算全量通过。第二轮15122项：15109通过、8失败、5跳过，其中7项在BO依赖安装前启动，另1项原board-risk HTTP夹具读取未写完JSON；该HTTP测试独立复验1/1通过，未修改后台或夹具。失败不抹掉，也不将独立通过替代全量通过。最新dev04bfea4b整合后，齐备环境第三轮 **15153项：15148通过、0失败、0取消、5跳过**，327.6秒；原TAP完整性检查成功。跳过项保留原条件，不当作通过。日志 `/workspace/qa/full-integrated.log`。运行源码及测试脚本与91e14c49对应文件一致，随后仅补文档证据。
- `ci-smart-impact`/`ci-smart-runtime`：补齐BO现有typescript后31/31通过。
- 原 `fayo-browser-check.js`：通过，实际报告为6种宽度、8种场景（含横屏/紧凑视口），不是物理设备或全浏览器目录验收。原报告214份非fixture文字观测共39473次，38534通过、0失败、939未解析，62豁免；为跨路由/视口重复观测，非独立缺陷数。渐变、复合背景及SVG待人工/辅助技术复核。

## 构建

单文件 `/workspace/qa/fayo-review.html`，2,114,229字节，SHA256 `a8c3a8181f32a3a53deba2ba828b47f5e3506bb2bbb6ca9732a8630cae7f16ec`。保留原8MiB及预留门禁；没有发布。原数据/账户仍须同源后端，不能把静态HTML视为独立行情系统。构建源清单在 `/workspace/qa/build.log`。

## 回退与剩余范围

成组撤回本批nova card-system/daily-candle-chart/decision-view、product-shell增量及SW缓存列表/代次；保留所有原数据、运行新增档案、服务、权限和另一线修复。CI新增浏览器项可随测试撤回，不能删原断言。APP_VER保留，不改server.js或生产版本。

尚未完成全站卡片迁移与自定义布局编辑器、全部图表改造、竞品登录后功能验证、Bloomberg403缺口、无障碍辅助技术/200%文本/软键盘/物理手机验收、同版性能对比。普通/专业模式与身份边界仍按原代码；无核心业务变更。本地全量与受影响浏览器已成功；最终文档提交的远端准确HEAD原门禁及独立审查仍需通过才可合并。本目录是首批可评审成果，不宣称整个专项结束。

## 远端候选

草稿PR https://github.com/solviq87-cpu/v6-stock-system/pull/986 。91e14c49时已看到verify/verify-web/visual-geometry/per-commit-evidence成功，commit-status-coverage当时仍在进行；不把该旧头快照当最终文档头的全部绿色。保持草稿，不合并、不部署。本批运行文件散列与各类证据见evidence/receipt.json。
