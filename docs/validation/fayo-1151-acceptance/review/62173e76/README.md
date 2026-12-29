# 复盘、次日计划、学习、资讯和私密通知

验收版本为 `62173e76e5444f167160ac534e5da738b634b6b8`。下文行号均按该版本，文件相对 `V6_BO/`。正式路由 `/m` 在隔离服务器中渲染 `public/nova/tianshu.html`。用 Chromium 375 × 844 触控视口、北京时间 2026-12-29 10:17 的固定业务时钟，真实计时用单调钟。没有接入行情商、生产账户、个人设备或外部通知服务。

**结论**　发现条件性错股展示、未扫描误报空结果、独立资料跟着行情或复盘故障消失。前端差异补丁 [readout.patch](readout.patch) 仅在临时副本试用。事故构造用于复现界面如何处理异常输入，不能据此认定生产发出过错误信号，也不能归因于用户 10:17 的现场事件。

## 如何复现及修复

|级别与入口|固定版本位置|复现、实际显示及应有行为|
|---|---|---|
|P0 次日计划身份或日期冲突时仍显示主推| `public/nova/tianshu.html:10665–10673`、`public/nova/market.js:984–1001`、`public/nova/home-layout.js:171–185`，对照 `market.js:673–697` | `/m` 首页。仅改隔离 `GET /api/state` 的 `nextplan`，一条 `code=600000` 的计划同时给 `symbol=600001`、`participationPlan.code=600001`。另一轮改为生成 12 月 28 日、适用 12 月 27 日。两轮都显示绿色“主推 1 只”及进场、失效价。相同输入调用 Nova 首页摘要也计入一只，详情却拒绝。两处摘要应复用详情对证券身份、生成日和适用日的核验，冲突时不显示名称、数量和价位。见 `plans[conflict,wrongDay]`。|
|P1 计划名单缺失被当成 0 只| `public/nova/tianshu.html:10665–10673`、`public/nova/market.js:984–1001` | 同一入口给 `{date:"2026-12-28",plan:null}`。手机把生成日当适用日，显示“主推 0 只（无主推，不凑数）”。Nova 首页写“计划 0 只”再加待核验。应区分名单缺失与确有空数组，适用日缺失不借生成日。见 `plans[missing,zero]`。|
|P1 空库次日计划文案错报，后台接手| `server.js:13929,14014–14018,14072–14074,14585–14598,27850–27858` | 空库编辑身份 `GET /api/nextplan`，`date=null,plan=null,cand=universeN=missKline=0`，消息却称“候选 0 只里没有一只达到 55 分门槛”。同实例 `/m` 首次为空时正确显示“未判定”。建议根据已完成计算的证据区分未运行、无候选、样本不足和真实未达门槛。缺少计算结果时不要生成阈值判断或无依据的数量。见 `planEmpty`、`defaultHome`。未改服务端、未请求重算或发送。|
|P1 行情缺失连带丢失已返回的计划与学习记录| `public/nova/tianshu.html:3537–3595,3615–3621,3940,5859,6352–6354,6534–6538,10665` | 同一个已登录的 `/api/state` 保留核对一致的次日计划和当日学习流水。仅移除隔离板块，使指数、板块和情绪均缺失。首页变成“次日计划未下发”，更多 → C23 → 读取真实数据，显示“暂无记录”。补回一个板块两项同时恢复。应只在已认证的所有者回包内保留独立字段，计划要继续标生成日及用途，不能把这些数据当作行情可用。见 `noMarketWithPlan`、`cards[no-market]`。|
|P1 一路复盘服务失败会清掉学习日报| `public/nova/tianshu.html:4441–4457,5731,5836–5881,9535` | 更多 → C23 → 读取真实数据，第一次可见“可用学习流水”。仅令 `/api/decision-center/pick-review` 返回 503，重读后整卡仅剩“服务暂不可用，请稍后再试”。解除故障后流水恢复。应明确标注复盘不可用、分母未知，保留当次合法学习读数。403 拒绝或会话失效时不得使用降级分支。见 `cards[fail,denied,slow]`。|

[原始运行](before.json) 与 [临时补丁运行](after.json) 的 `plans[].mobile` 是实际首页 DOM。为便于检查摘要与详情是否一致，`plans[].nova` 独立运行同版 `homeCommandReadout` 和 `nextPlanCards`，未将函数调用当成第二套浏览器跳转。测试用 `createFixture` 创建临时设备、临时通道绑定与空股票列表。仅在临时服务的内存日志初始化位置预填四种模拟回执。浏览器拒绝非 GET 请求以及离开本机的请求，故障注入和响应改写见 [check.cjs](../check.cjs)。

## 入口与数据范围

|入口|实际操作与观察|证据及局限|
|---|---|---|
|C23、C37 复盘和学习|目录进入并点击读取，空日均显示未冻结、入选数未知。用原临时档案工具生成 2026-11-20 的隔离冻结记录，向 `/api/decision-center/pick-review?day=…&view=central&asOf=…` 查询，入选 1 条，复盘及冻结哈希均与存档相等。复制到 11 月 23 日目录后状态为 unavailable，未借用旧记录。| `review`、`cards` 和 `targeted.txt`。回包均禁止交易和通知。学习状态来自 `/api/learn-status`、`/api/learnall-status`、`/api/learn-fused` 及助手状态。演练日期及样本不足以证明真实收盘计划、日收益或因子改善。|
|C20 策略、C21 因子|打开并读取。策略仪表盘、原策略统计和复盘接口没有提供核实过的策略归属、成熟评价或权重变化。因子页展示注册表、研究预检及未验证状态。| `cards[].trace` 和文字。没有运行公开因子计算、调权或实验。缺失项未计作可用。|
|C24 研究档案|未选股时提示先选择个股。单独查 `/api/research/workspace?view=archive&symbol=600000` 返回 422 并保留原档。| 本例临时数据仅有复盘输入，无合格研究封存记录。未证有效封存档案回放、导出或正式历史覆盖。|
|C19 政策与新闻|从目录重读并展开证据。原始记录 10:16:52 发布，10:16:55 接收，10:16:58 更正。接收前两个代码均不命中，首版仅 600000，修订后仅 600001。更早时点拒绝未来档案，不可信网址不生成入口。| `news` 和 `cards[C19]`。原新闻日志 → `/api/research/news-evidence` → 页面分类。政策接口 `/api/research/deep/capital-policy` 返回无归档阶段，页面亦未认定政策有效。外部原文、全国覆盖、盘中政策识别未实证。|
|C07 偏好、C25 私密飞书、C11 通知|打开偏好，手动重读通道状态和查看回执。配置仅私密，归属已绑定，连接未验证。旧角色读 `/api/settings/feishu` 和 `/api/push-log` 均 403。队列、结果未知、网关受理、拦截分别显示，网关受理筛选仅有一条，均未确认设备收到。| `private`、`targeted.txt`。原 C37 通知用例通过内存计数器验证触发生成、源端否决、入队复核、过期和重放。未保存设置，未实际排队、调用发送器、连接网关或核实生产回执。|

## 时延与接入

P2，`public/nova/tianshu.html:4441–4453,9548–9554`。在 `/m` 的 C23 重新读取时，只给 `/api/learnall-status` 增加 1,200 毫秒延迟。原版从开始点击算起，学习状态 110 毫秒、复盘 474 毫秒、账户摘要 657 毫秒、拖慢的请求 1,288 毫秒收到响应头，整卡 1,317 毫秒才读完。这里第一个数值含触控滚动和调度，不代表服务端处理时长。`cards[].trace` 各项为路径、HTTP 状态、相对毫秒。该组只用于定位等待关系，单次故障不计算分位数。

`Promise.all` 等待最后一路。建议让学习状态、复盘分区先显示，逐块带回原始时点，复用现有页面、日期与权限失效检查。补丁保留了这处等待，慢路仍耗 1,401 毫秒，未作性能提升结论。

**临时补丁复核**　同一组输入复跑，冲突和倒序日期均拒绝展示名称与价位，一致的计划保留生成时区间。缺失名单和空数组分别提示未核实、需核实扫描范围。仅缺行情时仍能读取计划和学习流水。仅复盘 503 时学习流水仍在，复盘明确显示入选数未知。复盘 403 时不回显学习流水。两次最终运行均无脚本错误或被拦的非预期请求。排查中早期一次 C24 点击等待超时，脚本改为等待目标窗口并识别折叠状态后复跑成功，暂无稳定证据证明是应用故障。

主工程按当前文件版本核对差异，只合入需要的片段。两处首页共享与详情相同的身份和日期判断。空档案的服务端文案需在主工程处理。若接入，按实际静态资源版本更新缓存，并复跑原权限与日期回归。没有改动正式代码、服务或台账。

## 复跑

从仓库根目录运行，使用 Node 22、Playwright、Chromium、Linux 隔离网络与 `patch`。非默认浏览器路径通过 `CHROMIUM_PATH` 指定。第二条运行只向 `createFixture` 的临时目录应用差异。

```bash
set -e
d=docs/validation/fayo-1151-acceptance/review
# 在旧版本工作树运行，将本目录内 readout.patch 及上一级 check.cjs 放在 $d/ 下
git apply --check "$d/readout.patch"
unshare -rn bash -ec 'ip link set lo up; node "$1/check.cjs"' _ "$d" > /tmp/review-before.json
unshare -rn bash -ec 'ip link set lo up; node "$1/check.cjs" --patch' _ "$d" > /tmp/review-after.json
```

[定向结果](targeted.txt) 中 `targeted` 54/54、`more` 13/13、`after` 8/8。最后一组是两个相关文件在临时补丁副本复测，不计新增用例。

```bash
cd V6_BO
node --test --test-concurrency=1 tests/{c19-stock-news.test.mjs,c19-declared-news.test.mjs,fayo-c23-learning-clock.test.mjs,feishu-private-config-guard.test.js,notification-delivery-view.test.js,fayo-push-log-readout.test.mjs,fayo-1151-review-{archive,day}-binding.test.mjs}
node --test --test-concurrency=1 tests/{fayo-1151-paper-plan-notices.test.js,phoenix-home-stock-fields.test.mjs,fayo-c23-rule-rates.test.mjs}
scratch=$(mktemp -d)
mkdir "$scratch/tests"
cp -R public package.json "$scratch"
cp tests/{fayo-c23-learning-clock,phoenix-home-stock-fields}.test.mjs "$scratch/tests"
patch --batch --fuzz=0 -p2 -d "$scratch" < ../docs/validation/fayo-1151-acceptance/review/readout.patch
(cd "$scratch" && node --test --test-concurrency=1 tests/*.test.mjs)
```
