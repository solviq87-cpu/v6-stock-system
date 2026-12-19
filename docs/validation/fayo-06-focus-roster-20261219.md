# 06再下一波：持仓/自选重点名单真源核对接重点扫描（2026-12-19）

06 上一波遗留：重点名单仅选中股，持仓/自选真源未接。本批先全仓
核对真源，再把有真源的接进重点扫描、无真源的如实标注。只 #1149
本地源，未推送/未合并/未部署，待中央统一攒批。

## 真源核对结论

| 来源 | 真源 | 权限 | 结论 |
|---|---|---|---|
| 申报持仓 | `GET /api/holdings` items[]（FD101） | edit-only（权限表 EDIT_ONLY） | 有真源，`holdingsView` 校验；brokerVerified 非 true 为申报口径，不冒充券商核验 |
| 模拟盘持仓 | `GET /api/paper` + `/api/paper/ledger` 双账 | edit-only | 有真源，`paperView` ready（双账对账一致）才认；模拟口径与申报持仓分开 |
| 自选/关注 | 无 | — | **无真源**：全仓无 `/api/watchlist` 类路由、无自选回包契约；`watchlist` 仅出现在判定真源的集合键名单里。state=`no-route`，不造名单、不拿股票池/观察池/选中股冒充 |
| 选中股 | 页面当前选中 | — | 单独来源标注，非持仓/自选全集 |

## 改动

- 新增 `V6_BO/public/nova/muse-focus-roster.mjs`
  `deriveFocusRoster({holdingsPayload,paperPayload,ledgerPayload,
  watchlistPayload,selectedCode,role})`：
  - role 非 edit 不认持仓/模拟回包（编辑路由查看者不发请求，
    本层再拦一层）；未取数/判定真源拒绝/模拟源/串账户/双账
    未 ready 一律不产名单并逐来源登记 state+note，不单边取数。
  - qty 为 0 或缺失不证明持有，排除并计数
    （excludedZeroQty/excludedQtyUnknown）。
  - 自选误传 payload 也不认（无契约校验口径，认了就是造名单）。
  - 代码带来源标签去重合并（entries[].sources）；label 逐来源
    报数：`重点名单=N只[申报持仓x只·模拟持仓y只·自选无真源
    未判定·选中股z只](非重点全集)`；complete 恒 false。
- `muse-live.html` 重点按钮：点击时 edit 角色新鲜取
  `/api/holdings`+`/api/paper`+`/api/paper/ledger`（查看/未知
  角色不发请求），派生名单喂 `coreScanBridge.startFocusRound(
  roster.codes,{rosterLabel})`；身份/扫描代际守卫防旧身份名单
  写回；名单为空如实不触发不造名单；手动触发不冒充异动插队。
  按钮/说明文案同步更新（自选无真源未判定）。

## 验证（构造夹具，不冒充真实回包）

- 新增 `test/muse-06-focus-roster.test.mjs` 4/4：四来源派生
  去重/零量排除/自选 no-route、查看角色与各拒绝路径不造名单、
  派生名单真进 startFocusRound 应扫/实收/wired 标签、正式入口
  静态守卫。
- 关联：06-scan-trigger（旧静态断言更新到新真源口径）+
  focus-roster + scan-core-bridge + market-scheduling 26/26；
  architecture-convergence + live-formal-entry + live-ui-restore
  17/17。

## 未验（如实）

- 真实登录回包（/api/holdings、双账）未实调，名单真实内容待
  本人登录环境验证；盘中重点轮 5–10 秒真刷新待下一交易日。
- 自选仍无真源：需主工程提供自选路由/契约后才能接，本批不预埋
  假入口。名单 complete 恒 false，不声称重点全集。
- 真机双端未验。326 转完整 0、还剩 326，签收新增 0，不虚报。
