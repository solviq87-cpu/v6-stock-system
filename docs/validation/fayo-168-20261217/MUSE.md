# 绯曜 FAYO · 12 月 18 日批量开发交接

请先读下列三份 UTF-8 纯文本。沿用原编号，分工和冲突范围以本次交接为准。下方早期记录用于核对既有证据。

- [Muse 独立开发任务交接书](./Muse独立开发任务交接书.txt) · 423 条，含授权路径、105 个原路由和专项测试。开发沿用 #1149。
- [剩余任务总清单](./绯曜FAYO剩余任务总清单.txt) · #1148 的 [4686ba0](https://github.com/solviq87-cpu/v6-stock-system/commit/4686ba0b54ed1e9e7a1647b6db1a4599064b8ec1) 为代码基线。禁止从本文档分支开发。
- [代码审查及主工程集成准则](./GPT-6.3代码审查及主工程集成准则.txt) · 第十、十一批 f355c3e 需要整改。优先处理换股乱序、账本版本、换手证据与诊断分区，修正后按新提交复核。

---

# 绯曜 FAYO · Muse 前端交接
2026-12-18 北京时间 · 由主工程集成，沿用 [#168 原评论](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7801310973)

## 12 月 18 日 20:13 · C29 收盘换手与导入

主工程 [eeaab5c](https://github.com/solviq87-cpu/v6-stock-system/commit/eeaab5cfa67a7a91aedf6530c105d8c1dc9739c1) 和 #1149 的 200d234 已联检。沿用共享战法实验台，勿另写控件。编辑 GET /api/research/strategy36?symbol=300470&date=2026-12-18&basis=szse-turnover 只读。核 result.scope、quoteRecordId、evidence.capital 及源时点。深交所流通 A 股复算仅核对换手。收盘研究不可作实时信号，日线与量比仍走原核对收盘规则。缺同日合格快照或股本不符返回 422，旧结果清除。

FN089 已签。预览不发 POST，编辑显式转到原实验台重新选股与导入，跳转只传固定 focus。查看身份无此入口。FN090 采集仅接受同会话与正文，成功回执有 requestedSymbol。断源时 36 项未运行，不能写成零命中。RT088、FN090 待成功采集和回读。

## 12 月 18 日 19:55 · C03 / C06 日线和分时

主工程 [09c1545](https://github.com/solviq87-cpu/v6-stock-system/commit/09c154559abd20c93f52175665f157c21f9a0d01) 与 #1149 的 200d234 隔离联检。FD040、FD041 已签。保持 currentQuote 的价格显示逻辑，缺值显示未知，0% 保留。没有可核现价时切勿把顶层 daily-bar 画入行情栏。该档案涨幅仅在 pctBasis=qfq-adjacent-session 时提供相邻定稿日线口径，分母 adjustedPreviousClose。分时 GET /api/kline 仅传 code、period=minute、day。日月年仅传 code、period、n 及可选 end。交易日历关闭时返回 no-closed-session，未通过身份或冲突核验的整批分钟线为 unavailable。分页 ma 仅对应可见日期，使用此前完整周期预热。未完成月年线不出均线。现有 Muse 文件未改。RT022 的分钟取数恢复未签。

## 12 月 18 日 19:43 · C10 / C27 模拟账户资金

#1148 [5416869](https://github.com/solviq87-cpu/v6-stock-system/commit/5416869971dc3968b39c6f125d87bced311b1ba2) 与 #1149 的 200d234 联检。共享面板已展示，勿重复实现。编辑 GET /api/paper 及 /api/state 的 paper[pool 或 pre] 与 /api/paper/ledger 的 paper[同键].accounting 使用同口径 availableCash、reservedCash、cashEvidence。仅 status=reconciled 且 accountId 一致时核对 checkedAt、revision、fingerprint。副本或缺完整对账时金额留空并显示 reason。请求头、查询、正文不得混用身份。仅签 RT043 和 FN033。切换时关闭原账户确认框，预览继续禁写。见 paper-cash-20261218.json。

## 12 月 18 日 19:33 · C10 按执行日期核对

#1148 [c58355a](https://github.com/solviq87-cpu/v6-stock-system/commit/c58355a081a292cc8278895aa27149042c925987) 与 #1149 的 200d234 联检。C10 策略跟踪账户共享面板已可点选日期，勿重复接线。GET /api/paper/execution-report 和 /api/paper/execution-score 只读，编辑身份，date 使用 YYYY-MM-DD，缺省为当天，空字符串、重复日期、休市及未来日均拒绝。检查 ok 和 day 再读 dailyReport、reportHistory 与评分接口 paper.pool。missing 及无冻结计划保留原意，不补零分。当前只签 RT044、RT045，成交、拒单和有内容的日报仍待实测。见 paper-date-20261218.json。

## 12 月 18 日 19:28 · C29 的收盘日量比

#1148 [ecc7e41](https://github.com/solviq87-cpu/v6-stock-system/commit/ecc7e414d23170e8e5134f2ba2cb69ac98e295bd) 与 #1149 的 200d234 联检。原共享工作台已接好，无需再加按钮。指定日 GET /api/research/strategy36 的 result.evidence.dailyVolume 为 null 或六日凭据。observations 每行含 date、volumeShares，value 为当日股数除以前五日均量。volumeRatio 条件回指该份 evidenceId，quoteRecordId 仍关联同笔收盘。规则超时保持未判定。仅编辑可读，不进入即时判断。见 rule-volume-20261218.json。

## 12 月 18 日 19:19 · C29 共享工作台

#1148 [a147ff5](https://github.com/solviq87-cpu/v6-stock-system/commit/a147ff5d6a6cfe28b446e65ae164d87ad7b8057d) 已与 #1149 的 200d234 隔离联检。直接复用原 C29 → lab/strategies → 战法实验台。编辑身份可点「载入规则目录」，或填股票和日期后点「核对收盘规则」。无需另写展示器，保留原只读身份隔离和工作台输入失效处理。原正式入口未改。[目录与判据逐条实测](https://github.com/solviq87-cpu/v6-stock-system/blob/a147ff5d6a6cfe28b446e65ae164d87ad7b8057d/docs/validation/fayo-168-20261217/rule-close-20261218.json)。

- 600000，2026-12-18。两宽核对原目录 36 条规则及 100 个条件。桌面另验 100 项实际回包，390 触控模拟验 36 项展开和 3 个可得实值。换手承接未满足，35 条缺证。000586 与错日样本未执行，全页及时清空。
- C12、C39、C40 相关证据只读接口限定 GET，用同一会话。RT096 的 code/date/id/limit 各传一次，RT008 的 list=1 不能与 date 或 retained 混传。重复或歧义参数返回 400。财务来源错误、投递历史不可验证分别保留原错误。FN088 只签目录，RT014 只签路由。请继续按下表接通其余通用字段。

## 12 月 18 日 19:08 主工程联检

#1148 [cd8a7f3](https://github.com/solviq87-cpu/v6-stock-system/commit/cd8a7f30a294b2a5f8c05512f0c66187578363c8) 与 #1149 第八批 51cc27b、第九批 2fb922d 在隔离服务联检。200d234 只改行末空格，合成树 28821bbd70274b7727c04f2d4456294931dad97d 无冲突。保留原分支、文件归属及禁写预览。请在同一 #1149 补接，勿重做布局、策略、状态或账户模型。见 [原编号、字段、路由及逐项页面结果](https://github.com/solviq87-cpu/v6-stock-system/blob/cd8a7f30a294b2a5f8c05512f0c66187578363c8/docs/validation/fayo-168-20261217/muse-integration-20261218.json)。

第九批 35 个通用查询均在 1440 编辑和 390 触摸模拟查看实际操作。C04/10/19/20/21/22/26/27/29/30/32/35/39 没有通用字段行，C12/24/40 编辑查询行均无文本值。分别补映射和专用读数，勿把字段缺失显示成成功。C14/28/31/34/36 仍按原有受控操作验证，不能为增加可查询数开放敏感读写。

| 原编号 | 已验证契约与接线重点 |
|---|---|
| C03 | 专用表 22 池齐，涨停图谱正确显示 12 月 17 日 48 行。通用查询仍把 freezeUnavailable 报数据正常。与 poolBoard 共用状态判断，先判锁定、缺档、未就绪，最后才判真实空池。 |
| C06 · FN013 | GET /api/analyze?code=600000 读取 fourteenReview。status=available 时核对 tradeDate、quoteRecordId、quoteAt、receivedAt、evaluatedAt、evaluatorVersion，逐项展示 items[].i/name/val/note，unknown 优先于 ok。两股均已在原入口逐项对照 14 条。标注收盘复算，原始筛选用同日 state.myrules.all/items。 |
| C10 / C27 · RT043–046 | 编辑 GET /api/paper 读 paper.pool 与 paper.pre，展示 name/initial/cash/equity/marketValue/totalPnl/totalPct/positions/trades/pxBasis。GET /api/paper/ledger 同键按 accountId 核对 accounting/events/eventCount。execution-score 取 paper[账户].day/status/score/assessed/unknown/rows。execution-report 取 day/dailyReport/reportHistory。两者都支持 ?date=YYYY-MM-DD。原入口 A→B→A 已实点，查看者不发账户请求，禁止自动创建委托。 |
| C29 · RT087 | 编辑 GET /api/research/strategy36 无参数只读 catalog.strategies。选定股票和已收盘日再 GET /api/research/strategy36?symbol=600000&date=2026-12-18。取 result.code/tradeDate/quoteRecordId/asOf/catalogVersion/evidence，按 evaluations[].id/name/version/status/checks/support/opposition/missing 展开，checks[] 有 field/op/threshold/unit/value/pass/evidence/missing。insufficient_data 是未判定。400 参数错误，422 无适用原档，503 未能读取。保留目录，换股换日清空判定。600000 只可判换手承接，未命中。000586 缺有效凭据拒绝计算。保持研究只读，严禁用于通知、自动入池或训练。 |
| C24 / C40 · RT072 / RT096 | 传码、改词清码已通过。/api/research/evidence-workbench?mode=templates 不传 symbol。个股缺口使用 ?mode=evidence-gaps&symbol=000586。信号证据须 /api/signals/evidence?code=000586&date=2026-12-18，核 records 与 total。选日由原上下文提供。没有未复权原档时 automatic-evidence 仍会拒绝。 |
| C26 · RT086 | /api/research/stock-observations?symbol=000586&provider=tencent。provider 也可选 eastmoney。缺来源会拒绝，按实际档案读，空档不计有效观测。 |
| C01 / C12 | /api/diag 可能 HTTP 200 且 ok=false。复用 muse-live.js 的诊断例外，仅对该路由且 error.status===200、error.body.financial.error 明确时分区显示错误与其他可读信息。绝不能全局吞错。 |
| C24 · RT072 写入 | 保留禁写预览。在另行授权的隔离写入场景复用 command-selection.mjs。client.api(path,{method:'POST',body})。仅编辑显式确认。save-template 传 raw、expectedRevision、requestId，delete-template 传 id、expectedRevision、requestId。校验回执 id、revision、canTrade=false，随后读取模板确认。已联检电脑保存、重启、窄端读回及删除、重启核对删除凭据。只读拒绝、同请求重试不重复、错版拒绝。不得自动重放写操作。 |

## 12 月 18 日 18:40 联调更新

主工程 [9c38d11](https://github.com/solviq87-cpu/v6-stock-system/commit/9c38d117d859fc873d327b746c378cac465ba303) 与 Muse [f938ccb](https://github.com/solviq87-cpu/v6-stock-system/commit/f938ccba2b050e65d5b0fe2f09244cd0570f5ff9) 仍共用下述基线。双方改动文件交集为空，临时合成树无冲突，未合并。沿用 [#168 实测记录](https://github.com/solviq87-cpu/v6-stock-system/blob/9c38d117d859fc873d327b746c378cac465ba303/docs/validation/fayo-168-20261217/pool-search-20261218.json)，原联调入口与试接页分开核对。

| 原编号 | 请在 Muse 文件中接入 | 复测动作 |
|---|---|---|
| C05、C06、C40，FN012–014，RT093 | 单次 GET /api/search 只传一个 q。重复或带控制符的 q 返回 400，写方法 405，混用凭证拒绝。沿用现有会话。选股后同时传到个股和证据区，改词先清旧上下文。 | 第六批 390 查看和 1440 编辑，真实 000586 迟于 600000 回来，旧响应已拦。选 600000 后 C40 已切换但 qcode 为空，改词后旧代码仍在。 |
| C06，FD018–032，UI03 | 第五、六批 60 根原日线到达，主图仍在加载。client.js 的 createLatestReadGuard 用同一显示位的 begin(key)、current(key,token)、finish(key,token)、reset()。删除无效的 isCurrent / invalidate 调用。复用原 K 线日期和估算额标识。 | 逐个请求完成后检查表格和图。切股、改错码、换周期或退出时清理旧结果。选择股票后第六批文档宽度比视口多 1197 / 311 CSS 像素，排查表格和长文本。 |
| C03，UI05/11，FN003–009 | 只读引用 [market.js 的 POOLS](https://github.com/solviq87-cpu/v6-stock-system/blob/9c38d117d859fc873d327b746c378cac465ba303/V6_BO/public/nova/market.js#L25) 和原 readPool。路径见下表。盘后先取 closeSession.cards[id]，手动查档才用 archiveOnly=1。量化、竞价、盘中和洗盘按单一 board 和 max 查档。board 仅限 all/main/gem，回退标记不完整，禁补扫。 | #1149 不要把系统精选接到量化发现、形态前沿接到全部命中。查看者不发私密请求。12/17 涨停图谱 48 股，封单额排序、筛板块、搜 000586、看日线并返回，保留筛选。另核七池缺档与未就绪。 |
| UI12/13 | 第七批 390 查看实点禁写列表，无外发。createClient() 只有 api 和 invalidate。获准联调时适配 api(path,{method:'POST',body})，勿调用不存在的 post 或 request。先按真实角色、授权、必要字段、二次确认和业务回执校验。 | 本批继续禁写。不得自行开启或试发。仅预览列表无法证明实际执行成功。 |

### C03 原 22 池读法

复用 [readPool](https://github.com/solviq87-cpu/v6-stock-system/blob/9c38d117d859fc873d327b746c378cac465ba303/V6_BO/public/nova/muse-live.js#L1263)，不另建池表或调度。下列只注明前端读取。池内查看权限和底层路由权限分开，保留 RT095 原判据。

| 原池 | 同一份 state 或原有路径 | 池内权限 |
|---|---|---|
| ranked · 系统精选 | systemPicks(state) 用 dashboard.rows，回退 pool | 查看、编辑 |
| quant · 量化发现 | /api/quant-picks | 查看、编辑 |
| auction · 竞价引力 | /api/auction-resonance | 查看、编辑 |
| intraday · 盘中动量 | /api/intraday-strong | 查看、编辑 |
| relay-first · 一进二 | poolStateResult 读取 yierList | 仅编辑 |
| relay-second · 二进三 | lianbanList 按 isSecondBoard 过滤 | 仅编辑 |
| relay-next · 连板接力（含高板） | poolStateResult 读取 lianbanList | 仅编辑 |
| movement · 异动轨迹 | poolStateResult 读取 abMove | 查看、编辑 |
| conditions · 十四条件 | poolStateResult 读取 myrules | 查看、编辑 |
| focused · 重点跟踪 | dashboard.rows 取 focused | 查看、编辑 |
| matches · 全部命中 | /api/v6/matches 同一 snapshotId、日期、asOf 及分母分页 | 查看、编辑 |
| trend · 趋势轨道 | poolStateResult 读取 trendPool | 查看、编辑 |
| ztpre · 形态前沿 | poolStateResult 读取 ztPre | 查看、编辑 |
| scan · 全市场扫描 | poolStateResult 读取 trendScan | 查看、编辑 |
| steady · 稳态上行 | poolStateResult 读取 steadyUp | 查看、编辑 |
| smallyang · 小阳线 | poolStateResult 读取 smallyang | 查看、编辑 |
| pre · 蓄势池 | poolStateResult 读取 pre | 查看、编辑 |
| buzhang · 补涨链 | poolStateResult 读取 buzhang | 查看、编辑 |
| limits · 涨停图谱 | review() 取 ztReviewPool 与 ztReviewPoolMeta.tradeDate，逐行同日且只读 | 查看、编辑 |
| wash · 洗盘观察 | /api/wash-trend/published 仅查已发布结果 | 仅编辑 |
| preseal · 封板前哨 | /api/preseal | 仅编辑 |
| shortline · 短线信号 | /api/shortline | 仅编辑 |

## 12 月 18 日 18:22 联调更新

主工程 [07f8f35](https://github.com/solviq87-cpu/v6-stock-system/commit/07f8f3540d18a09043065f2e243918bf6caa1f39) 与 Muse [50442f5](https://github.com/solviq87-cpu/v6-stock-system/commit/50442f51b23db3692ccbdd753c867ec08c4155f5) 共用下列起点。临时合树 `96505db` 无文件冲突，双方继续原分支。主工程未修改 Muse 文件，未合并、未部署。

| 原编号 | Muse 下一批对照现有实现修复 | 小范围验收 |
|---|---|---|
| C06 · FN013–015 · FD018–032 | [四批实测](https://github.com/solviq87-cpu/v6-stock-system/blob/07f8f3540d18a09043065f2e243918bf6caa1f39/docs/validation/fayo-168-20261217/stock-detail-20261218.json) 中的 branch1149。选 C06 查询 600000，两个接口显示正常，7 个数组字段却全空。muse-wiring-registry.mjs 的 readField 只按点号取值。复用原 muse-live.js 逐行处理，行内保留证券、日期、单位及缺项，禁止把预估额当实报。 | 390 触控仿真查看与 1440 编辑分别核对日期、开高低收、量额。390 试接页实测横向溢出 193 CSS 像素。关联检查 17 路由 58 条数组路径，只按实际结果登记。 |
| C05/C06 · FN012–014 | 同一显示区域使用 client.js 的 createLatestReadGuard。输入变化、选股、离页、未通过校验时使旧请求失效。绘制前复核当前请求、证券、周期、角色。 | 先查 000586 再查 600000，先返回后一只。旧回包不得重画。再输入 6，旧表及图不能留在新查询下。 |
| C06 · RT001/022/023 · FD042–047 | 只用原 GET 与同一会话，不拼接额外身份。analyze.asOf 只对应已核日线截止日，缺档或标识未核时为空。报价日期为 currentQuote.tradeDate。未核日线不出均线或关联资金。只读沿用 paperHidden。 | 300009 的原收盘样本为真实 0%，无有效日线时保留零值。600519 报价日 12/18、档案截止 12/17。换用其他数据时按各自原时点核验，禁止写死上述数值。 |
| C22 · FN019–020 · RT006/007 | [原结果](https://github.com/solviq87-cpu/v6-stock-system/blob/badd27a3cc62f61f7036d4b5b34a8f28c32c06ce/docs/validation/fayo-168-20261217/backtest-20261218.json)沿用 GET /api/backtest/result。只读预览不得启动。编辑原 POST /api/backtest 使用空正文或 {}。参数错误 400，方法错误 405。inputQuality.scoreVersion 对应原评分摘要。 | 实际读取后核对 runId、pendingRunId、failedRunId、recordedAt 和原始评分样本。关闭页面仅停止等待。重启后最近成功结果不归于中断任务。 |

保留原接口、字段与判据。联调页已核的独立读取不外推到试接页。只在原 #168 回填提交、实际操作、证据和缺口。

## 从这里开工

共同代码基线为 [`e9815c2d85f4ea8dd964feb727359515181d9d35`](https://github.com/solviq87-cpu/v6-stock-system/commit/e9815c2d85f4ea8dd964feb727359515181d9d35)，基于 dev `e59f7a0`。主工程在 [#1148](https://github.com/solviq87-cpu/v6-stock-system/pull/1148) 的 `integration/fayo-1147-delivery-20261218-276d6cb` 继续。**Muse 只在 [feat/muse-frontend-wiring-20261218](https://github.com/solviq87-cpu/v6-stock-system/tree/feat/muse-frontend-wiring-20261218) 提交**。[Muse #1149](https://github.com/solviq87-cpu/v6-stock-system/pull/1149) 已由该基线切出，首批提交 `4327c9c`。主工程保管的 `feat/fayo-muse-ui-168` 只存交接文档，不在其上开发。#1147 保留历史及其 CI 修复，不作为本轮开发基线。

在独立工作副本中操作，先读两级 AGENTS.md。以下命令用于第一次取得分支，已有工作副本先检查未提交改动，不覆盖其他人的工作。

```bash
git fetch origin feat/muse-frontend-wiring-20261218 integration/fayo-1147-delivery-20261218-276d6cb
git switch feat/muse-frontend-wiring-20261218
git merge-base --is-ancestor e9815c2d85f4ea8dd964feb727359515181d9d35 HEAD
git status --short --branch
```

正式接线只在隔离服务打开 `/nova/muse-live.html`。布局、图表、交互和双端设计按 [#1146 冻结九件](https://github.com/solviq87-cpu/v6-stock-system/tree/fd1d89804c6746978c1002d67ba6f060532c1205/docs/validation/fayo-ui-handoff-20261217) 延续。先读原交接，直接复用 [现有页面](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js)。冻结目录在交接分支，切勿把演示 index.html 复制到运行入口。

## 文件归属

| 唯一修改方 | 可修改范围 |
|---|---|
| Muse | `V6_BO/public/nova/muse-live.html`、`muse-live.js`、`muse-charts.js`。确需拆分时，在同目录添加仅该入口引用的 `muse-*.js`、`muse-*.mjs`、`muse-*.css`。首批 muse-wiring-preview.html 只作隔离验证，muse-wiring-batch1.mjs 归 Muse。 |
| Muse | `V6_BO/tests/muse-brief-scope.test.js`、`muse-focus-receipt.test.js` 与新增的纯页面 `V6_BO/tests/muse-ui-*.test.js`。原断言保留。#1149 的 `V6_BO/test/muse-wiring-*.test.mjs` 和 `docs/validation/fayo-frontend-wiring-batch*-20261218.md` 亦归 Muse，主工程不改。 |
| 主工程 | 其余文件，含 server.js、em.js、src、数据源及调度、策略、22 池、模拟盘、风险、学习、复盘、通知、权限、存储、CI、发布、共享测试、文档和台账。主工程不在并行期改上述 Muse 文件。 |

共享前端 `client.js`、`market.js`、`ui.js`、`research-extensions.js`、`operations.js`、证据组件和全局 CSS 只读复用。发现共享层缺口，由主工程在原编号下处理。禁止改正式入口、认证、令牌和权限校验，禁止直接请求行情供应商、另设轮询、复制后台计分、伪造缺值、放宽阈值或引入付费依赖。不得操作真实账户、外发、部署或自行合并。

## 同一份接口契约

用 [client.js](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/client.js#L60) 的 createClient 和现有 api、取消机制与身份失效处理。以下为常用读路径。完整对照见 [原 117 功能和字段表](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-muse-handoff-20261215/FAYO.xlsx)、[接口约定](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-muse-handoff-20261215/API.md)、[既有更正](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-muse-handoff-20261215/API_CURRENT.md)、[原编号及方法路径](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-168-20261217/items.csv)。旧稿与最新响应不一致时，记录差异和原编号交主工程确认，禁止前端猜造字段。

| 原编号 | 读取与展示职责 |
|---|---|
| FN001 / RT099 | GET `/api/state`。核对 sessionRole、marketClock.day、snapshotDay、exchangeListing、marketAcquisition、fastStockMoves。基础每 10 分钟，重点股目标 5–10 秒，瞬时资格用 15 秒原时点。三种口径分列。 |
| FN012 / RT093 | GET `/api/search?q=`。items[] 的 code 保留六位，name、price、pct 和 currentQuote 对照同股。价格可空，pct 为百分点，真零保留。 |
| FN013 / RT001 | GET `/api/analyze?code=`。核 currentQuote 的 quoteRecordId、quoteAt、receivedAt、quoteSource、priceBasis 和 sourceFields。冲突显示双方，不取平均。 |
| FN014–015 / RT022–023 | GET `/api/kline?code=&period=&n=120&end=`，end 按现有游标选传。GET `/api/kline-marks?code=&date=`。按证券、日期和复权核对，历史切换不得带回当前证据。 |
| C06、C38 / RT015 | 复用现有 state 重点批，按需要复用 `/api/fast-stock-moves`。nativeTicks 可缺，f22、f11、f10 与 minuteSpeeds、fiveMinuteReturns 分列。不能把自算动量或资金排行标为上游原始异动。 |
| C22 / FN020 / RT007 | GET `/api/backtest/result`。展示 runId、pendingRunId 对应的历史成功与当前任务。停止查看不代表后台已取消。 |
| C10、C11、C13–16、C40 | 沿用原方法与角色裁剪。只读不能显示编辑私有值。仅隔离身份、隔离数据验证操作和回读。C16 待验证码不得显示已换绑，网关受理不能标成用户实收。没有安全隔离的写入口保留待验。 |

**每次接口变更**由主工程在原 #168 对应编号标注路径、方法、旧新字段、类型、单位、可空性、角色、时间含义、生效 SHA 和兼容区间，同时在当前联调 PR 同步。Muse 回填消费提交与读屏差异；未经确认不切换新契约。双方按 SHA 对齐后再做联合检查。只读契约不能由前端自行升级为写权限。

### 首批小范围联检 · #1149 4327c9c

主工程在 390 像素 Chromium 触控仿真中，以隔离只读身份实际点过系统状态、移动摘要和 000586 K 线。三处均收到对应数据，K 线 60 行。**这是预览工具的接口联检，未签卡片。** 现有工具把三个响应都标为“数据正常”，只显示 JSON 前 4000 字符。请在原卡片接入完整字段和图表，缺项单列；不要把客户端 fetchedAt 当行情原钟。原始 JSON 不应直接展示私有或未授权字段。

该次身份由隔离代理提供，未检验普通客户端的登录保持。首批 fetchCard 仅传同源凭据，接到原页面时改用 createClient 的 api，继承角色变化失效、取消与旧响应隔离。复用现有行情缓存、POOLS 和策略编号，展示名不能作为业务身份。不得把诊断页升为正式入口。

## 交付顺序及核对

先打通 C01–06、C17、C38、C40 的市场、选股、个股和证据路径。其后按下表覆盖其余卡片。优先复用已有结果链和可安全回读的功能。FN012、FD033–037 已有 [本批证据](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-168-20261217/search-20261218.json)，仅在影响其结果时回归。C05 快速连搜乱序和真实手机操作仍须验证。

原台账中的 FN001–117、FD001–268、RT001–105 按“关联路径”和“同路径编号”反查。ACT01–17、STATE01–08、EV01–15、UI01–14 核对原操作与证据。POOL01–22、R01–24、REVIEW01–13 仅迁移展示及操作，计算归主工程。下表直接取自现有目录和台账。415 次字段关联对应 268 个唯一字段，跨卡共享不重复计数。“见原功能”表示原字段表没有单列该卡字段，仍须按原功能、路由和冻结稿逐项核对。

| 原卡片 | 既有独立核验要求 | 对应 FD 编号 |
|---|---|---|
| [C01 刷新与时点状态胶囊](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L14) | 交易日、行情时点、收件时间分列，切后台再返回不能刷新旧时点 | 001–007、132–151 |
| [C02 市场脉冲](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L15) | 同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定 | 132–151 |
| [C03 机会池（七池）](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L16) | 七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分 | 116–123、167–258 |
| [C04 竞价复盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L17) | 同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因 | 见原功能 |
| [C05 全局搜索](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L18) | 保留六位代码前导零，快速连搜只显示最后一次的结果 | 033–037 |
| [C06 个股详情](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L19) | 日线与标注按所选日期对齐。无成交量或资金流保持未知，只读不展示私有成交 | 018–032、038–047 |
| [C07 自动推送偏好与实发](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L20) | 按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发 | 101–115、159–166、259–268 |
| [C08 持仓资产簿](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L21) | 持仓申报与其他账户分开。资本、仓位与缺价状态一致，修改受权限与回读保护 | 101–115 |
| [C09 风控巡检](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L22) | 静音按 muted 布尔值回读，风险证据缺失时不报安全，巡检与通知分别核对 | 101–115 |
| [C10 模拟盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L23) | 按独立模拟账户及原始交易日核委托、成交和拒绝。杜绝切换后显示上一账户结果 | 见原功能 |
| [C11 推送记录与回执](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L24) | 以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列 | 008–017 |
| [C12 检测中心](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L25) | 采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致 | 001–007 |
| [C13 身份与访问](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L26) | 退出或失效时立即清除受保护状态，旧请求返回不得恢复旧身份数据 | 048–053 |
| [C14 口令安全（修改密码）](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L27) | 校验原操作步骤和权限，未完成验证前不得提示修改成功。使用隔离身份 | 054–058、066–073 |
| [C15 设备授权与管理](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L28) | 批准、拒绝及撤销按真实动作二次确认，核对目标唯一性、返回计数并回读 | 059–065、080–089 |
| [C16 找回手机](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L29) | 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发 | 066–079 |
| [C17 板块主线与指数](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L30) | 板块日期只传一次，与成分生效范围、个股、指数交易日匹配 | 132–151 |
| [C18 ETF 及大资金](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L31) | 资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录 | 096–100 |
| [C19 政策事件与新闻公告](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L32) | 区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断 | 见原功能 |
| [C20 策略竞争](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L33) | 按策略版本和样本量展示竞争结果，未校准分值不称为胜率 | 见原功能 |
| [C21 AI 研究与因子](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L34) | 当前模型、样本外验证、缺失因子与未启用功能分别列示 | 见原功能 |
| [C22 历史回测](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L35) | 核对任务身份和结果归属，查询取消不能显示已停止后台作业 | 见原功能 |
| [C23 复盘进化与学习](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L36) | 按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列 | 152–158 |
| [C24 研究档案](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L37) | 指定工作台 mode 后再读，标明原件、来源与不可用原因 | 090–095 |
| [C25 通知路由与通道](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L38) | 公共与私密通道独立。编辑需版本和验证，失败与超时不得自动重发或换通道 | 008–012、259–268 |
| [C26 数据采集与研究证据](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L39) | 股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响 | 见原功能 |
| [C27 权威账本](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L40) | 以各自权威账本为准，模拟、申报和正式账户不可拼接或互写 | 见原功能 |
| [C28 风险证据导入](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L41) | 导入校验、拒绝和重复提交给出实际结果，未接入能力不生成成功提示 | 见原功能 |
| [C29 36 规则](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L42) | 各规则观察记录与正式选股分列，未运行、无证据和零命中分列 | 见原功能 |
| [C30 自适应与完整实验](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L43) | 验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务 | 见原功能 |
| [C31 缓存磁盘实验](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L44) | 区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态 | 见原功能 |
| [C32 模型运行与容量检测](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L45) | 资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列 | 见原功能 |
| [C33 系统就绪与版本](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L46) | 页面版本、服务运行版本、部署提交独立显示。未知版本不能标为已更新 | 048–053 |
| [C34 受控源码](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L47) | 核对授权显示与受限状态，不抓取受控源码作为页面示例，不在附件保留内容 | 见原功能 |
| [C35 发布收件箱](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L48) | 本阶段只对照权限与流程，不入发布队列或触发命令。正式部署仅限 WorkBuddy | 见原功能 |
| [C36 外观与本机偏好](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L49) | 只核本机偏好与不同屏幕适配，保留定版设计，不声称云端同步 | 见原功能 |
| [C37 决策中心与每日选股复盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L50) | 按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母 | 152–158 |
| [C38 机会雷达与异动盯盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L51) | 雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读 | 124–151、159–166 |
| [C39 投资助手](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L52) | 只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达 | 见原功能 |
| [C40 证据工作台与深度研究](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L53) | 提供代码、日期和实际模式，区分长任务超时和查无证据，确认回包归属后展示 | 090–095 |

## 每批交接，不等最后一次

- Muse 只跑本批相关页面测试。按需选用 Node 22 的 `node --test V6_BO/tests/muse-brief-scope.test.js` 或 `node --test V6_BO/tests/muse-focus-receipt.test.js`。不运行 npm test、全量回归、发布或重复打包。
- 在隔离新版入口用实际数据操作对应卡片，按读者和编辑两种身份核对。记录电脑与手机宽度、操作、实际返回、原时点和页面值，注明真机或仿真。查不到数据时保留原因、影响与原编号。禁止提交原始行情、账户数据、口令或令牌。
- 每批将同一分支的提交和原编号通过现有联调交接，按“结果、证据、剩余卡点”提交。交接前用 `git diff --name-only origin/integration/fayo-1147-delivery-20261218-276d6cb...HEAD` 检查文件范围，本交接文档由主工程维护。
- 主工程逐批在临时工作副本合入两方精确提交，检查文件边界、受影响接口和页面、角色裁剪及真实读回。发现冲突退给文件归属方，不覆盖、不强推。主工程唯一负责 #168 记账、集成、最终全量回归和正式验收。最终失败先集中修复再确认，未签收不放行。

## 接口速查 · 直接取自原 #168 与 FAYO.xlsx

以下按原 105 个路径列出方法、角色、查询键、正文和动作、主要返回键及功能号。按方法与路径关联，勿按历史行号猜测。A 登录或独立校验，V 授权查看，M 按角色裁剪，E 编辑，T 受信编辑并校验敏感操作，S 同步专用。— 表示未单列。字段是原合同的跨分支并集，缺少实际响应不得补默认值。查看契约不授予调用写操作的权限。

<details>
<summary>只读查询与带副作用的历史 GET</summary>

| 原编号 / 角色 | 路径 / 功能 | 查询键 | 正文 / 动作 | 主要返回字段 | FN |
|---|---|---|---|---|---|
| RT001 GET M | /api/analyze 个股分析 | code | — | ok code name price pct asOf ma algo flow flowWhy wash brief paper paperHidden | FN013 |
| RT002 GET V | /api/auction-log 竞价历史 | n | — | ok count items | FN016 |
| RT003 GET M | /api/auction-resonance 竞价共振 | force max board | — | items count note sentinel auctionObservations marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | FN004 |
| RT004 GET V | /api/auction-review 竞价复盘 | code date | — | ok code date signal outcome sigDay | FN017 |
| RT007 GET V | /api/backtest/result 回测结果 | — | — | recordedAt pending empty error | FN020 |
| RT008 GET E | /api/close-review-evidence 收盘证据 | list date retained | — | ok needAuth latestDay recentDays archivedDays result archived | — |
| RT009 GET E | /api/config 用户设置 | — | — | ok revision writable cfgSet cfgRange workbenchLayout mailReady favoriteWorkspaces investmentAssistant optionalResearchWorkers | — |
| RT010 GET M | /api/decision-center 决策中心与扫描阶段 | scanCode scanDay | — | ok cards authority schemaVersion calculatedAt ruleVersion ruleFingerprint resonanceByCode conclusions qualityByCode evidenceByCode approvedFactorRanking authorityNote code day stage finishedAt poolFunds fundsArchive | — |
| RT011 GET E | /api/decision-center/account-summary 账户概要 | — | — | ok summary | — |
| RT012 GET E | /api/decision-center/pick-review 选股复盘与冻结版本 | day revision code asOf caseOffset caseLimit caseCode caseCategory | — | ok result | — |
| RT013 GET V | /api/decision-sector-context 交易日板块联动 | date | — | ok rows canTrade | — |
| RT014 GET V | /api/diag 数据源诊断与投递存档状态 | — | — | ok at ts backoff dayGuard financial notificationArchive | — |
| RT015 GET M | /api/fast-stock-moves 快速异动 | — | — | schemaVersion servedAt trading isSnapshot fastStockMoves providerLimits | — |
| RT016 GET E | /api/fast-stock-moves/watch 自选监控 | — | — | ok items limit | — |
| RT017 GET E | /api/holdings 申报持仓、估值、阈值与巡检 | view | — | ok items summary cfg allTags level time valuationStatus recordKind userConfirmed brokerVerified pnlBasis holdingPeriodKnown canTrade | FN021 |
| RT018 GET E | /api/holdings/ops 持仓操作流水 | n | — | ok ops snapshots count | — |
| RT019 GET M | /api/intraday-strong 盘中强势 | force max board | — | items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | FN005 |
| RT020 GET E | /api/investment-assistant 助理状态 | — | — | ok readOnly canTrade revision preferences defaults session center rules deliveryReadiness preview runtime channel dispatch history historyStatus historyCoverage integration | — |
| RT021 GET E | /api/investment-assistant/history 助理投递历史 | limit cursor q status reportKey fromAt throughAt | — | ok readOnly canTrade schemaVersion scope coverage wholeHistoryComplete priorHistory query archiveRevision archiveDigest capturedTransitions matchedTransitions offset rows nextCursor receiverConfirmed | — |
| RT022 GET V | /api/kline 日K与指定日分钟线 | code period day end n | — | ok code name rows n asOf hasMore nextEnd offlineTheme ma dataQuality | FN014 |
| RT023 GET M | /api/kline-marks K线标注 | code date | — | ok code name asOf replica canSeePaper syncedAt algo flow flowWhy wash focus paper paperHidden | FN015 |
| RT024 GET E | /api/learn-fused 融合学习报告 | — | — | ok report emp la cache | — |
| RT025 GET E | /api/learn-status 学习状态与重算 | — | — | ok status total voided resolved pending samples ran seeded | FN098 |
| RT026 GET E | /api/learnall-status 全量学习状态 | — | — | ok ver n hits hitsZt rate rateZt buckets updatedAt lastDay days codes labelThr kline rulesUp3 rulesZt | — |
| RT029 GET E | /api/lock/devices 授权设备与清理 | — | — | ok readOnly items groups ips viewIdleHours viewIdleSoon | FN047 |
| RT034 GET A | /api/lock/phone 绑定状态（编辑可见掩码） | — | — | ok bound masked ownershipVerified | FN049 |
| RT036 GET A | /api/lock/status 身份状态 | — | — | hasPassword hasViewPassword local role hasBoundPhone boundPhone appVer pushRole feishuReady gen viewGen viewIdleHours | FN067 |
| RT040 GET M | /api/mobile-digest 移动摘要 | — | — | dashboard now trading ready isSnapshot snapshotDay stocksAt stocksAgeSec mood auction ztPool marketRecovery snapshotSchemaVersion sessionRole marketClock closeSession systemReadiness configRevisionHint learningRevision pushLogRevision | FN002 |
| RT041 GET M | /api/opportunity-radar 雷达研究与设置 | view day fromDay code until step | — | ok locked frame result groups | — |
| RT042 GET V | /api/opportunity-radar/receiver 雷达已读与关注 | day | — | ok locked result | — |
| RT043 GET E | /api/paper 模拟账户操作 | — | — | ok ts appVer paper | FN033 |
| RT044 GET E | /api/paper/execution-report 模拟执行报告 | date | — | ok replica dailyReport note day reportHistory runtime | — |
| RT045 GET E | /api/paper/execution-score 模拟执行评分 | date | — | ok replica paper note day dailyReport reportHistory checklist reportRuntime observer | — |
| RT046 GET E | /api/paper/ledger 模拟账务 | — | — | ok ts paper | — |
| RT047 GET E | /api/preseal 封板前哨 | — | — | day sealedN preN preRate items note marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | FN007 |
| RT048 GET E | /api/push-log 推送流水与计划回溯 | planNotice n only | — | ok result replica count sentToday shown log gov | FN050 |
| RT049 GET M | /api/quant-picks 量化候选 | force max board | — | items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | FN003 |
| RT050 GET V | /api/reference-indexes 指数参照 | — | — | ok source asOf asOfKind crossValidated items missing | FN010 |
| RT052 GET V | /api/reference-strategy-stats 策略统计 | — | — | ok items | FN011 |
| RT053 GET E | /api/release/command 命令队列 | — | — | ok pending status queue files at from force id | — |
| RT055 GET E | /api/release/requests 发布请求读取 | — | — | ok date count requests syncedAt lastRelease onlineVer | FN053 |
| RT057 GET E | /api/research/adaptive-latest 最新自适应报告 | — | — | ok status revision reportFingerprint asOf ageDays maxAgeDays stale sourceStatus result | FN094 |
| RT059 GET E | /api/research/agent-status 研究进程状态 | — | — | ok agent catalog | FN092 |
| RT060 GET E | /api/research/automatic-evidence 自动证据 | symbol | — | ok result reuse | — |
| RT063 GET E | /api/research/capabilities 研究能力与历史覆盖 | — | — | ok verifiedLive capabilities memoryKlineCount diskKlineCountAtMost100 diskError note | FN102 |
| RT066 GET E | /api/research/deep 深度研究 | — | — | ok result | — |
| RT067 GET E | /api/research/deep/capital-policy ETF份额与政策 | — | — | ok result | — |
| RT072 GET E | /api/research/evidence-workbench 证据工作台 | mode symbol runId asOf window board include | — | ok result | — |
| RT075 GET E | /api/research/learning-runtime 学习运行状态 | — | — | ok result | FN100 |
| RT076 GET E | /api/research/news-evidence 新闻证据 | asOf offset symbol limit | — | ok result status | FN084 |
| RT079 GET E | /api/research/paper-account 历史模拟账户 | accountId | — | ok empty account report updated reconciliation | — |
| RT081 GET E | /api/research/public-sectors 板块存档与采集 | — | — | ok result | FN081 |
| RT083 GET E | /api/research/shortline 短线研究档案 | — | — | ok result | — |
| RT084 GET E | /api/research/stock-memory 个股记忆 | symbol | — | ok result archive | FN085 |
| RT085 GET E | /api/research/stock-observation-status 个股观察任务 | — | — | ok enabled running researchOnly canTrade | FN080 |
| RT086 GET E | /api/research/stock-observations 个股原观察 | symbol provider | — | ok result | FN079 |
| RT087 GET E | /api/research/strategy36 策略目录与评估 | 无参数取目录，symbol 与 date 同传取收盘复核 | — | ok catalog 或 ok result | FN088 |
| RT089 GET E | /api/research/workspace 研究工作区 | symbol runId compareId screenId asOf offset experimentOffset limit status minScore export | — | ok result | FN076 |
| RT090 GET V | /api/review-detail 复盘详情 | code date | — | ok code date name auction nextDayK | — |
| RT091 GET E | /api/risk-workbench 风控证据 | account code | — | ok result locked readOnly | — |
| RT093 GET V | /api/search 代码名称检索 | q | — | ok items | FN012 |
| RT094 GET T | /api/settings/feishu 通道设置、验证及私密候选确认 | — | — | ok revision requiresOtp public private diagnostics continuity pending stage gatewayStatus testedChannel | — |
| RT095 GET V | /api/shortline 短线周期与候选 | — | — | strongPositiveRate cycle timing candidates generatedAt marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | FN008 |
| RT096 GET E | /api/signals/evidence 信号证据 | code date id limit | — | ok schemaVersion canTrade records total | — |
| RT097 GET E | /api/source 白名单源码 | file | — | ok file content | FN051 |
| RT098 GET E | /api/source-all 源码导出 | — | — | ok count size source | FN052 |
| RT099 GET M | /api/state 行情主状态 | — | — | dashboard now trading snapshotDay marketClock marketRecovery sectors external opportunityRadar exchangeListing auction auctionObservations dabanke intradayDiscoveries indexChannels snapshotSchemaVersion sessionRole closeSession systemReadiness configRevisionHint learningRevision pushLogRevision isSnapshot snapshotRetained snapshotCapturedAt snapshotSource canTrade stocksAt stocksAgeSec sectorsAt sectorsAgeSec sectorsDay fastStockMoves | FN001 |
| RT100 GET V | /api/stock-news-risk 新闻风险 | code | — | ok code schemaVersion status canRecommend matches reason scope | — |
| RT101 GET V | /api/strategy/dashboard 策略看板 | — | — | ok code updatedAt market regime items evidence | FN018 |
| RT102 GET E | /api/system/readiness 系统就绪度 | — | — | ok result | — |
| RT104 GET V | /api/v6/matches 六规则快照分页 | limit cursor | — | ok source scope completeForScope liveCertified coverage snapshotId asOf totalScanned totalStocks totalSignals offset limit items hasMore nextCursor | FN009 |
| RT105 GET E | /api/wash-trend 洗盘趋势 | force max board | — | items count total note boardFallback marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | FN006 |

</details>

<details>
<summary>其他方法，仅按原授权在隔离实例处理</summary>

| 原编号 / 角色 | 路径 / 功能 | 查询键 | 正文 / 动作 | 主要返回字段 | FN |
|---|---|---|---|---|---|
| RT003 POST E | /api/auction-resonance 竞价强制重算 | force max board | — | items count note sentinel auctionObservations marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | — |
| RT005 POST E | /api/auth/code 创建设备授权码 | — | role | ok code role expMin | FN058 |
| RT006 POST E | /api/backtest 回测启动 | — | — | pending | FN019 |
| RT009 POST E | /api/config 用户设置 | — | expectedRevision investmentAssistant favoriteWorkspaces workbenchLayout optionalResearchWorkers cfgSet及cfgRange白名单键 qqMail currentPassword password otpToken 单通道兼容键 | ok revision writable cfgSet cfgRange workbenchLayout mailReady favoriteWorkspaces investmentAssistant optionalResearchWorkers config | FN062 |
| RT016 POST E | /api/fast-stock-moves/watch 自选监控 | — | code enabled condition | ok items limit | — |
| RT017 POST E | /api/holdings 申报持仓、估值、阈值与巡检 | — | action item code data capital cfg codes remote locked muted tags / add update capital cfg removeMany clear purgeOps lock setlocked mute tags remove check | ok msg muted fired time | FN022 FN023 FN024 FN025 FN026 FN027 FN028 FN029 FN030 FN031 FN032 |
| RT019 POST E | /api/intraday-strong 强制刷新盘中强势 | force max board | — | items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | — |
| RT025 POST E | /api/learn-status 学习状态与重算 | — | force seed limit | ok status total voided resolved pending samples ran seeded | FN099 |
| RT027 POST T | /api/lock/bind-phone 更改找回标识 | — | action phone password currentPassword otpToken / bind unbind | ok bound masked ownershipVerified note | FN061 |
| RT028 POST T | /api/lock/change 口令变更 | — | role password currentPassword newPassword otpToken | ok readOnly role unchanged note code token | FN059 FN060 |
| RT029 POST E | /api/lock/devices 授权设备与清理 | — | action days / prune | ok readOnly removed note | FN054 |
| RT030 POST A | /api/lock/forgot 私密验证发起 | — | purpose phone authCode password fp | ok ticket expiresIn resendAfter deliveryStatus deliveryChannel note | FN073 |
| RT031 POST A | /api/lock/otp-delivery 验证码投递状态 | — | purpose fp ticket | ok deliveryStatus expiresIn | — |
| RT032 POST E | /api/lock/pending-approve 批准或拒绝 | — | req allow | ok state name | FN056 |
| RT033 POST E | /api/lock/pending-list 待审设备 | — | — | ok list stats recent | FN055 |
| RT035 POST E | /api/lock/revoke 撤销授权 | — | id | ok readOnly revoked | FN057 |
| RT037 POST A | /api/lock/trust 设备信任 | — | password name role fp otpToken | ok role deviceToken token | FN069 |
| RT038 POST A | /api/lock/unlock 解锁 | — | password role fp name otpToken | ok role token deviceToken note needViewSetup needSetup | FN068 |
| RT039 POST A | /api/lock/verify-code 验证码校验 | — | purpose fp ticket code | ok otpToken expiresIn resetToken | FN074 |
| RT041 POST E | /api/opportunity-radar 雷达设置更新 | — | action revision watch id feedback code day / watch-save watch-remove feedback | ok locked frame result groups | — |
| RT042 POST V | /api/opportunity-radar/receiver 雷达已读与关注 | day | action revision items preferences focus / read preferences | ok locked result | — |
| RT043 POST E | /api/paper 模拟账户操作 | — | account action orderId expectedRevision planId requestId code day decisionId amount / queuePlan cancelConditionalOrder preparePlan executePlan reset setInitial setInitialKeep toggle repairPositions archivePhantomTrades | ok msg plan reused enabled changed notes | FN034 FN035 FN036 FN037 FN038 FN039 |
| RT049 POST E | /api/quant-picks 量化强制重算 | force max board | — | items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | — |
| RT051 POST E | /api/reference-strategy-research 参考策略研究 | — | history snapshots pythonEvidence splitDay | ok research note | FN116 |
| RT054 POST E | /api/release/publish 发布排队 | — | files | ok queued count dedup existingId note checkResult | FN065 |
| RT056 POST E | /api/release/update 请求状态变更 | — | file stage detail | ok file stage detail | FN066 |
| RT058 POST E | /api/research/adaptive-market 自适应市场分析 | — | 市场研究数据对象 | ok result | FN095 |
| RT061 POST E | /api/research/cache-ledger 内存账本 | — | limit codes | ok selected accepted skipped verifiedLive provenance warning result | FN106 |
| RT062 POST E | /api/research/cache-scan 内存扫描 | — | limit codes | ok selected accepted skipped verifiedLive provenance warning result | FN105 |
| RT064 POST E | /api/research/complete-run 组合研究 | — | history calendar paperConfig snapshots pythonEvidence | ok result | FN096 |
| RT065 POST E | /api/research/decision-pipeline 决策研究 | — | scores scoreSource scoreDate minCoverage | ok candidateInputScope | FN114 |
| RT068 POST E | /api/research/disk-ledger 磁盘账本 | — | codes | ok verifiedLive provenance selected skipped result | FN109 |
| RT069 POST E | /api/research/disk-save 日K缓存存盘 | — | codes | ok saved skipped verifiedLive | FN107 |
| RT070 POST E | /api/research/disk-scan 磁盘扫描 | — | codes | ok verifiedLive provenance selected skipped result | FN108 |
| RT071 POST E | /api/research/eastmoney-breadth 市场广度 | — | — | ok verifiedLive | FN112 |
| RT072 POST E | /api/research/evidence-workbench 证据工作台 | — | action + 模板/解释/反馈参数 / save-template delete-template explain save-feedback | ok result | — |
| RT073 POST E | /api/research/history-refresh 历史补采 | — | codes | ok verifiedLive source retrievedAt requested success accepted rejected warning | FN110 |
| RT074 POST E | /api/research/import-workbook 工作簿导入 | — | 已解析工作簿对象 | ok result | FN117 |
| RT075 POST E | /api/research/learning-runtime 学习运行状态 | — | probeModel | ok result | FN101 |
| RT077 POST E | /api/research/observe-stock 个股采集 | — | symbol provider historyDays includeContext sectorCode | ok result | FN078 |
| RT078 POST E | /api/research/order-account 研究账户与风控证据 | — | accountId action initialCash order riskContext orderId eventId quote query evidenceList expectedRevision evidence configuration settlement pagination state reason acknowledge / initialize submit fill risk-evidence-status preview-risk-evidence-import import-risk-evidence-batch import-risk-evidence configure settle audit reconcile set-defense cancel read | ok paperOnly verifiedLive brokerConnected result | FN040 FN041 FN042 FN043 FN044 FN045 FN046 |
| RT079 POST E | /api/research/paper-account 历史模拟账户 | — | accountId action history config | ok empty account report updated reconciliation | FN097 |
| RT080 POST E | /api/research/public-factors 公开因子 | — | 公开因子数据对象 | ok result | FN093 |
| RT081 POST E | /api/research/public-sectors 板块存档与采集 | — | boards | ok result | FN082 |
| RT082 POST E | /api/research/sector-capture-relations 板块关系 | — | sectorIds | ok result | FN083 |
| RT083 POST E | /api/research/shortline 短线研究档案 | — | revision action payload | ok result | — |
| RT087 POST E | /api/research/strategy36 策略目录与评估 | — | stock asOf config | ok result | FN089 |
| RT088 POST E | /api/research/strategy36/observe 36策略观察 | — | symbol provider historyDays config | ok result | FN090 |
| RT089 POST E | /api/research/workspace 研究工作区 | — | action requestId symbol provider nativeEvidence runId prediction problemId expectedRevision evidence hypothesis validUntil value name revision / review freeze-forecast register-research-problem preferences restore-preferences preset restore-preset | ok result | FN077 |
| RT092 POST E | /api/risk-workbench/alerts 风险提醒状态 | account code | action accountId accountEpoch rootCauseId classification mutedUntil expectedRevision | ok result locked readOnly | — |
| RT094 POST T | /api/settings/feishu 通道设置、验证及私密候选确认 | — | channel action expectedRevision webhook secret oldPassword otpToken recoveryCode ticket code / save disable test confirm | ok revision requiresOtp public private diagnostics continuity pending stage gatewayStatus testedChannel | — |
| RT097 POST E | /api/source 白名单源码 | — | file content | ok file time | FN064 |
| RT103 POST E | /api/test-push 私密飞书实发自检 | — | — | ok time detail gatewayStatus mask channel tip | FN063 |
| RT105 POST E | /api/wash-trend 洗盘趋势 | force max board | — | items count total note boardFallback marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify | — |

</details>

<details>
<summary>268 个页面字段的取值路径、口径和角色。按上表的 FD 范围检索</summary>

| FD | 方法与路径 | 字段 | 原口径 | 角色 |
|---|---|---|---|---|
| FD001 | GET /api/diag | ok | boolean | V |
| FD002 | GET /api/diag | at | epoch ms | V |
| FD003 | GET /api/diag | ts | ISO 8601 | V |
| FD004 | GET /api/diag | backoff | object \| null | V |
| FD005 | GET /api/diag | dayGuard | object \| null | V |
| FD006 | GET /api/diag | financial | object \| null | V |
| FD007 | GET /api/diag | notificationArchive.receiverDeliveryCertified | false | V |
| FD008 | POST /api/test-push | ok | boolean | E |
| FD009 | POST /api/test-push | gatewayStatus | accepted \| rejected \| unknown | E |
| FD010 | POST /api/test-push | channel | string | E |
| FD011 | POST /api/test-push | mask | masked string | E |
| FD012 | POST /api/test-push | tip | string | E |
| FD013 | GET /api/push-log | log[] | delivery | E |
| FD014 | GET /api/push-log | count | integer | E |
| FD015 | GET /api/push-log | shown | integer | E |
| FD016 | GET /api/push-log | sentToday | integer | E |
| FD017 | GET /api/push-log | result | plan notice detail only | E |
| FD018 | GET /api/kline | code | symbol | V |
| FD019 | GET /api/kline | rows[].date | date string | V |
| FD020 | GET /api/kline | rows[].open | price | V |
| FD021 | GET /api/kline | rows[].close | price | V |
| FD022 | GET /api/kline | rows[].high | price | V |
| FD023 | GET /api/kline | rows[].low | price | V |
| FD024 | GET /api/kline | rows[].volume | number \| null | V |
| FD025 | GET /api/kline | rows[].amount | number \| null | V |
| FD026 | GET /api/kline | n | integer | V |
| FD027 | GET /api/kline | hasMore | boolean | V |
| FD028 | GET /api/kline | nextEnd | YYYYMMDD \| null | V |
| FD029 | GET /api/kline | dataQuality.priceBasis | string | V |
| FD030 | GET /api/kline | dataQuality.learningEligible | boolean | V |
| FD031 | GET /api/kline | dataQuality.quoteAt | null | V |
| FD032 | GET /api/kline | dataQuality.amountMethod | reported \| close-times-volume-estimate | V |
| FD033 | GET /api/search | items[] | symbol and name, price and pct may be missing | V |
| FD034 | GET /api/search | items[].code | symbol | V |
| FD035 | GET /api/search | items[].name | string | V |
| FD036 | GET /api/search | items[].price | price \| null | V |
| FD037 | GET /api/search | items[].pct | percentage points \| null | V |
| FD038 | GET /api/analyze | code | symbol | M |
| FD039 | GET /api/analyze | name | string | M |
| FD040 | GET /api/analyze | price | price \| null | M |
| FD041 | GET /api/analyze | pct | percentage points \| null | M |
| FD042 | GET /api/analyze | asOf | last bar date | M |
| FD043 | GET /api/analyze | ma.ma5 | number \| null | M |
| FD044 | GET /api/analyze | ma.ma10 | number \| null | M |
| FD045 | GET /api/analyze | ma.ma20 | number \| null | M |
| FD046 | GET /api/analyze | flowWhy | string \| null | M |
| FD047 | GET /api/analyze | paperHidden | string | M |
| FD048 | GET /api/lock/status | role | edit \| view \| null | A |
| FD049 | GET /api/lock/status | hasPassword | boolean | A |
| FD050 | GET /api/lock/status | hasViewPassword | boolean | A |
| FD051 | GET /api/lock/status | hasBoundPhone | boolean | A |
| FD052 | GET /api/lock/status | boundPhone | masked string \| null | A |
| FD053 | GET /api/lock/status | appVer | string | A |
| FD054 | POST /api/lock/change | ok | boolean | T |
| FD055 | POST /api/lock/change | role | edit \| view | T |
| FD056 | POST /api/lock/change | unchanged | boolean | T |
| FD057 | POST /api/lock/change | token | private session string | T |
| FD058 | POST /api/lock/change | purpose | change-password | T |
| FD059 | POST /api/lock/pending-list | list[].req | request id | E |
| FD060 | POST /api/lock/pending-list | list[].name | string | E |
| FD061 | POST /api/lock/pending-list | list[].ts | epoch ms | E |
| FD062 | POST /api/lock/pending-list | stats.pending | integer | E |
| FD063 | POST /api/lock/pending-list | recent[] | prior decision | E |
| FD064 | POST /api/lock/pending-approve | state | allowed \| denied | E |
| FD065 | POST /api/lock/pending-approve | name | string | E |
| FD066 | POST /api/lock/forgot | ticket | private string | A |
| FD067 | POST /api/lock/forgot | expiresIn | seconds | A |
| FD068 | POST /api/lock/forgot | resendAfter | seconds | A |
| FD069 | POST /api/lock/forgot | deliveryStatus | string | A |
| FD070 | POST /api/lock/forgot | deliveryChannel | private-feishu | A |
| FD071 | POST /api/lock/verify-code | otpToken | private string | A |
| FD072 | POST /api/lock/verify-code | resetToken | private string only for reset-password | A |
| FD073 | POST /api/lock/verify-code | expiresIn | seconds | A |
| FD074 | POST /api/lock/bind-phone | bound | boolean | T |
| FD075 | POST /api/lock/bind-phone | masked | masked string \| null | T |
| FD076 | POST /api/lock/bind-phone | ownershipVerified | false | T |
| FD077 | GET /api/lock/phone | bound | boolean | A |
| FD078 | GET /api/lock/phone | masked | masked string \| null | A |
| FD079 | GET /api/lock/phone | ownershipVerified | false | A |
| FD080 | GET /api/lock/devices | items[].id | opaque device id | E |
| FD081 | GET /api/lock/devices | items[].role | edit \| view | E |
| FD082 | GET /api/lock/devices | items[].ts | epoch ms | E |
| FD083 | GET /api/lock/devices | items[].idleLeftHours | number \| null | E |
| FD084 | GET /api/lock/devices | viewIdleHours | number | E |
| FD085 | POST /api/lock/devices | removed | integer | E |
| FD086 | POST /api/lock/revoke | revoked | integer, verify affected count and reread authorized devices | E |
| FD087 | POST /api/auth/code | code | private 6-digit string | E |
| FD088 | POST /api/auth/code | role | edit \| view | E |
| FD089 | POST /api/auth/code | expMin | 5 minutes | E |
| FD090 | GET /api/research/evidence-workbench | ok | boolean | E |
| FD091 | GET /api/research/evidence-workbench | result | mode-specific object | E |
| FD092 | GET /api/research/evidence-workbench | result.templates[] | template in templates mode | E |
| FD093 | POST /api/research/evidence-workbench | ok | boolean | E |
| FD094 | POST /api/research/evidence-workbench | result | mode-specific object | E |
| FD095 | POST /api/research/evidence-workbench | result.templates[] | template in templates mode | E |
| FD096 | GET /api/research/deep/capital-policy | result | object | E |
| FD097 | GET /api/research/deep/capital-policy | result.mode | string | E |
| FD098 | GET /api/research/deep/capital-policy | result.researchOnly | true | E |
| FD099 | GET /api/research/deep/capital-policy | result.canNotify | false | E |
| FD100 | GET /api/research/deep/capital-policy | result.canTrade | false | E |
| FD101 | GET /api/holdings | items[] | holding | E |
| FD102 | GET /api/holdings | valuationStatus | pending \| incomplete, may be omitted | E |
| FD103 | GET /api/holdings | summary.capital | CNY | E |
| FD104 | GET /api/holdings | summary.positionPct | percentage points \| null | E |
| FD105 | GET /api/holdings | summary.market | CNY \| null | E |
| FD106 | GET /api/holdings | summary.profit | CNY \| null | E |
| FD107 | GET /api/holdings | cfg.maxPosPct | percentage points | E |
| FD108 | GET /api/holdings | cfg.stopPct | percentage points | E |
| FD109 | GET /api/holdings | cfg.reducePct | percentage points | E |
| FD110 | GET /api/holdings | cfg.takePct | percentage points | E |
| FD111 | GET /api/holdings | brokerVerified | false | E |
| FD112 | GET /api/holdings | canTrade | false | E |
| FD113 | POST /api/holdings | muted | boolean for mute response | E |
| FD114 | POST /api/holdings | fired | integer for check response | E |
| FD115 | POST /api/holdings | time | string | E |
| FD116 | GET /api/shortline | candidates[] | candidate | V |
| FD117 | GET /api/shortline | generatedAt | epoch ms | V |
| FD118 | GET /api/shortline | timing | object | V |
| FD119 | GET /api/shortline | cycle | object | V |
| FD120 | GET /api/shortline | marketFrozen | boolean | V |
| FD121 | GET /api/shortline | freezeUnavailable | boolean | V |
| FD122 | GET /api/shortline | snapshotRetained | boolean | V |
| FD123 | GET /api/shortline | snapshotDay | YYYYMMDD \| null | V |
| FD124 | GET /api/opportunity-radar/receiver | result.receiver.status | available \| unavailable | V |
| FD125 | GET /api/opportunity-radar/receiver | result.receiver.revision | integer \| null | V |
| FD126 | GET /api/opportunity-radar/receiver | result.receiver.focus | array&lt;symbol&gt; \| null | V |
| FD127 | GET /api/opportunity-radar/receiver | result.receiver.preferences.minimumPriority | 1 \| 2 \| 3 | V |
| FD128 | POST /api/opportunity-radar/receiver | result.receiver.status | available \| unavailable | V |
| FD129 | POST /api/opportunity-radar/receiver | result.receiver.revision | integer \| null | V |
| FD130 | POST /api/opportunity-radar/receiver | result.receiver.focus | array&lt;symbol&gt; \| null | V |
| FD131 | POST /api/opportunity-radar/receiver | result.receiver.preferences.minimumPriority | 1 \| 2 \| 3 | V |
| FD132 | GET /api/state | snapshotSchemaVersion | 1 | M |
| FD133 | GET /api/state | sessionRole | edit \| view | M |
| FD134 | GET /api/state | marketClock.day | YYYY-MM-DD | M |
| FD135 | GET /api/state | marketClock.trading | boolean | M |
| FD136 | GET /api/state | snapshotDay | YYYYMMDD \| empty \| null | M |
| FD137 | GET /api/state | dashboard.observedAt | epoch ms \| null | M |
| FD138 | GET /api/state | dashboard.indices[] | observation | M |
| FD139 | GET /api/state | dashboard.mood.upRatio | percentage points \| null | M |
| FD140 | GET /api/state | dashboard.rows[] | candidate | M |
| FD141 | GET /api/state | opportunityRadar.items[] | signal | M |
| FD142 | GET /api/state | external.items.margin.note | string | M |
| FD143 | GET /api/state | external.items.margin.rzBalance | CNY \| null | M |
| FD144 | GET /api/state | external.items.margin.rqBalance | CNY \| null | M |
| FD145 | GET /api/state | external.items.margin.totalBalance | CNY \| null | M |
| FD146 | GET /api/state | external.items.margin.date | string \| null | M |
| FD147 | GET /api/state | external.items.margin.partial | boolean | M |
| FD148 | GET /api/state | external.items.margin.sourceQuoteAt | null | M |
| FD149 | GET /api/state | closeSession | object \| null | M |
| FD150 | GET /api/state | closeSession.cards | object | M |
| FD151 | GET /api/state | configRevisionHint | integer \| null | M |
| FD152 | GET /api/decision-center/pick-review | result.day | YYYY-MM-DD \| null | E |
| FD153 | GET /api/decision-center/pick-review | result.status | string | E |
| FD154 | GET /api/decision-center/pick-review | result.asOf | epoch ms | E |
| FD155 | GET /api/decision-center/pick-review | result.rows[].code | symbol | E |
| FD156 | GET /api/decision-center/pick-review | result.rows[].freezeHash | digest | E |
| FD157 | GET /api/decision-center/pick-review | result.rows[].price | price \| null | E |
| FD158 | GET /api/decision-center/pick-review | result.rows[].windows[] | window | E |
| FD159 | GET /api/fast-stock-moves/watch | items[].code | symbol | E |
| FD160 | GET /api/fast-stock-moves/watch | items[].name | string | E |
| FD161 | GET /api/fast-stock-moves/watch | items[].condition | price condition, may be omitted | E |
| FD162 | GET /api/fast-stock-moves/watch | limit | 20 | E |
| FD163 | POST /api/fast-stock-moves/watch | items[].code | symbol | E |
| FD164 | POST /api/fast-stock-moves/watch | items[].name | string | E |
| FD165 | POST /api/fast-stock-moves/watch | items[].condition | price condition, may be omitted | E |
| FD166 | POST /api/fast-stock-moves/watch | limit | 20 | E |
| FD167 | GET /api/v6/matches | snapshotId | opaque string | V |
| FD168 | GET /api/v6/matches | totalScanned | integer | V |
| FD169 | GET /api/v6/matches | totalStocks | integer | V |
| FD170 | GET /api/v6/matches | totalSignals | integer | V |
| FD171 | GET /api/v6/matches | hasMore | boolean | V |
| FD172 | GET /api/v6/matches | nextCursor | opaque string \| null | V |
| FD173 | GET /api/v6/matches | items[] | candidate | V |
| FD174 | GET /api/v6/matches | items[].hit[].id | string | V |
| FD175 | GET /api/v6/matches | items[].hit[].text | string | V |
| FD176 | GET /api/v6/matches | completeForScope | true | V |
| FD177 | GET /api/v6/matches | liveCertified | false | V |
| FD178 | GET /api/quant-picks | items[] | candidate | M |
| FD179 | GET /api/quant-picks | count | integer | M |
| FD180 | GET /api/quant-picks | boardFallback | boolean | M |
| FD181 | GET /api/quant-picks | note | string | M |
| FD182 | GET /api/quant-picks | items[].currentCardObservation.quote | observation \| null | M |
| FD183 | GET /api/quant-picks | marketFrozen | boolean | M |
| FD184 | GET /api/quant-picks | freezeUnavailable | boolean | M |
| FD185 | GET /api/quant-picks | snapshotRetained | boolean | M |
| FD186 | GET /api/quant-picks | snapshotDay | YYYYMMDD \| null | M |
| FD187 | POST /api/quant-picks | items[] | candidate | E |
| FD188 | POST /api/quant-picks | count | integer | E |
| FD189 | POST /api/quant-picks | boardFallback | boolean | E |
| FD190 | POST /api/quant-picks | note | string | E |
| FD191 | POST /api/quant-picks | items[].currentCardObservation.quote | observation \| null | E |
| FD192 | POST /api/quant-picks | marketFrozen | boolean | E |
| FD193 | POST /api/quant-picks | freezeUnavailable | boolean | E |
| FD194 | POST /api/quant-picks | snapshotRetained | boolean | E |
| FD195 | POST /api/quant-picks | snapshotDay | YYYYMMDD \| null | E |
| FD196 | GET /api/auction-resonance | items[] | candidate | M |
| FD197 | GET /api/auction-resonance | count | integer | M |
| FD198 | GET /api/auction-resonance | boardFallback | boolean | M |
| FD199 | GET /api/auction-resonance | note | string | M |
| FD200 | GET /api/auction-resonance | items[].currentCardObservation.quote | observation \| null | M |
| FD201 | GET /api/auction-resonance | marketFrozen | boolean | M |
| FD202 | GET /api/auction-resonance | freezeUnavailable | boolean | M |
| FD203 | GET /api/auction-resonance | snapshotRetained | boolean | M |
| FD204 | GET /api/auction-resonance | snapshotDay | YYYYMMDD \| null | M |
| FD205 | POST /api/auction-resonance | items[] | candidate | E |
| FD206 | POST /api/auction-resonance | count | integer | E |
| FD207 | POST /api/auction-resonance | boardFallback | boolean | E |
| FD208 | POST /api/auction-resonance | note | string | E |
| FD209 | POST /api/auction-resonance | items[].currentCardObservation.quote | observation \| null | E |
| FD210 | POST /api/auction-resonance | marketFrozen | boolean | E |
| FD211 | POST /api/auction-resonance | freezeUnavailable | boolean | E |
| FD212 | POST /api/auction-resonance | snapshotRetained | boolean | E |
| FD213 | POST /api/auction-resonance | snapshotDay | YYYYMMDD \| null | E |
| FD214 | GET /api/preseal | day | YYYYMMDD | E |
| FD215 | GET /api/preseal | sealedN | integer \| null | E |
| FD216 | GET /api/preseal | preN | integer \| null | E |
| FD217 | GET /api/preseal | preRate | percentage points \| null | E |
| FD218 | GET /api/preseal | items[].code | symbol | E |
| FD219 | GET /api/preseal | items[].via | string | E |
| FD220 | GET /api/preseal | items[].result | string | E |
| FD221 | GET /api/preseal | marketFrozen | boolean | E |
| FD222 | GET /api/preseal | freezeUnavailable | boolean | E |
| FD223 | GET /api/preseal | snapshotRetained | boolean | E |
| FD224 | GET /api/preseal | snapshotDay | YYYYMMDD \| null | E |
| FD225 | GET /api/intraday-strong | items[] | candidate | M |
| FD226 | GET /api/intraday-strong | count | integer | M |
| FD227 | GET /api/intraday-strong | boardFallback | boolean | M |
| FD228 | GET /api/intraday-strong | note | string | M |
| FD229 | GET /api/intraday-strong | items[].currentCardObservation.quote | observation \| null | M |
| FD230 | GET /api/intraday-strong | marketFrozen | boolean | M |
| FD231 | GET /api/intraday-strong | freezeUnavailable | boolean | M |
| FD232 | GET /api/intraday-strong | snapshotRetained | boolean | M |
| FD233 | GET /api/intraday-strong | snapshotDay | YYYYMMDD \| null | M |
| FD234 | POST /api/intraday-strong | items[] | candidate | E |
| FD235 | POST /api/intraday-strong | count | integer | E |
| FD236 | POST /api/intraday-strong | boardFallback | boolean | E |
| FD237 | POST /api/intraday-strong | note | string | E |
| FD238 | POST /api/intraday-strong | items[].currentCardObservation.quote | observation \| null | E |
| FD239 | POST /api/intraday-strong | marketFrozen | boolean | E |
| FD240 | POST /api/intraday-strong | freezeUnavailable | boolean | E |
| FD241 | POST /api/intraday-strong | snapshotRetained | boolean | E |
| FD242 | POST /api/intraday-strong | snapshotDay | YYYYMMDD \| null | E |
| FD243 | GET /api/wash-trend | items[] | candidate | E |
| FD244 | GET /api/wash-trend | count | integer | E |
| FD245 | GET /api/wash-trend | boardFallback | boolean | E |
| FD246 | GET /api/wash-trend | note | string | E |
| FD247 | GET /api/wash-trend | marketFrozen | boolean | E |
| FD248 | GET /api/wash-trend | freezeUnavailable | boolean | E |
| FD249 | GET /api/wash-trend | snapshotRetained | boolean | E |
| FD250 | GET /api/wash-trend | snapshotDay | YYYYMMDD \| null | E |
| FD251 | POST /api/wash-trend | items[] | candidate | E |
| FD252 | POST /api/wash-trend | count | integer | E |
| FD253 | POST /api/wash-trend | boardFallback | boolean | E |
| FD254 | POST /api/wash-trend | note | string | E |
| FD255 | POST /api/wash-trend | marketFrozen | boolean | E |
| FD256 | POST /api/wash-trend | freezeUnavailable | boolean | E |
| FD257 | POST /api/wash-trend | snapshotRetained | boolean | E |
| FD258 | POST /api/wash-trend | snapshotDay | YYYYMMDD \| null | E |
| FD259 | GET /api/config | revision | non-negative integer | E |
| FD260 | GET /api/config | writable | boolean | E |
| FD261 | GET /api/config | investmentAssistant | preferences | E |
| FD262 | GET /api/config | cfgSet | server settings | E |
| FD263 | GET /api/config | cfgRange | server ranges | E |
| FD264 | POST /api/config | revision | non-negative integer | E |
| FD265 | POST /api/config | writable | boolean | E |
| FD266 | POST /api/config | investmentAssistant | preferences | E |
| FD267 | POST /api/config | cfgSet | server settings | E |
| FD268 | POST /api/config | cfgRange | server ranges | E |

</details>

<details>
<summary>117 项原功能与原角色。角色变更以主工程确认后的接口为准</summary>

| FN | 名称 | 方法与路径 | 原角色 | 原入口 |
|---|---|---|---|---|
| FN001 | 共享市场状态 | GET /api/state | view | #/pulse/overview |
| FN002 | 手机市场摘要 | GET /api/mobile-digest | view | #/pulse/market-overview |
| FN003 | 量化候选 | GET /api/quant-picks | view | #/opportunities/quant |
| FN004 | 竞价共振 | GET /api/auction-resonance | view | #/opportunities/auction |
| FN005 | 盘中强势 | GET /api/intraday-strong | view | #/opportunities/intraday |
| FN006 | 洗盘趋势 | GET /api/wash-trend | edit | #/opportunities/wash |
| FN007 | 封板前哨 | GET /api/preseal | edit | #/opportunities/preseal |
| FN008 | 短线速览 | GET /api/shortline | edit | #/opportunities/shortline |
| FN009 | 全部命中分页 | GET /api/v6/matches | view | #/opportunities/matches |
| FN010 | 指数雷达 | GET /api/reference-indexes | view | #/pulse/sectors |
| FN011 | 原策略比较统计 | GET /api/reference-strategy-stats | view | #/lab/strategies |
| FN012 | 搜索股票 | GET /api/search | view | global command search |
| FN013 | 个股分析 | GET /api/analyze | view | stock drawer / 诊断 |
| FN014 | 日/月/年历史K线及旧页 | GET /api/kline | view | stock drawer / 走势 |
| FN015 | K线策略标记/指定日解释 | GET /api/kline-marks | edit | stock drawer / 当日标记 |
| FN016 | 竞价复盘列表 | GET /api/auction-log | view | #/pulse/auction-review |
| FN017 | 竞价原分时与次日表现 | GET /api/auction-review | view | #/pulse/auction-review |
| FN018 | 策略仪表盘 | GET /api/strategy/dashboard | view | #/lab/strategies |
| FN019 | 启动原历史回测 | POST /api/backtest | edit | #/lab/backtest |
| FN020 | 读取回测结果 | GET /api/backtest/result | edit | #/lab/backtest |
| FN021 | 读取持仓 | GET /api/holdings | edit | #/assets/holdings |
| FN022 | 新增持仓 | POST /api/holdings | edit | #/assets/holdings |
| FN023 | 编辑持仓 | POST /api/holdings | edit | #/assets/holdings |
| FN024 | 删除持仓 | POST /api/holdings | edit | #/assets/holdings |
| FN025 | 批量删除持仓 | POST /api/holdings | edit | #/assets/holdings |
| FN026 | 清空持仓 | POST /api/holdings | edit | #/assets/holdings |
| FN027 | 持仓静默 | POST /api/holdings | edit | #/assets/holdings |
| FN028 | 持仓锁定 | POST /api/holdings | edit | #/assets/holdings |
| FN029 | 快捷锁仓 | POST /api/holdings | edit | #/assets/holdings |
| FN030 | 总资金 | POST /api/holdings | edit | #/assets/risk |
| FN031 | 风控参数 | POST /api/holdings | edit | #/assets/risk |
| FN032 | 巡检并提醒 | POST /api/holdings | edit | #/assets/risk |
| FN033 | 读取双模拟盘 | GET /api/paper | edit | #/assets/paper |
| FN034 | 暂停/继续 | POST /api/paper | edit | #/assets/paper |
| FN035 | 重置账户 | POST /api/paper | edit | #/assets/paper |
| FN036 | 改本金并清空 | POST /api/paper | edit | #/assets/paper |
| FN037 | 只改本金 | POST /api/paper | edit | #/assets/paper |
| FN038 | 修复持仓账实 | POST /api/paper | edit | #/assets/paper |
| FN039 | 归档虚假交易 | POST /api/paper | edit | #/assets/paper |
| FN040 | 读取权威账本 | POST /api/research/order-account | edit | #/assets/authority |
| FN041 | 审计账本 | POST /api/research/order-account | edit | #/assets/authority |
| FN042 | 保存风控上限 | POST /api/research/order-account | edit | #/assets/authority |
| FN043 | 导入权益结算 | POST /api/research/order-account | edit | #/assets/authority |
| FN044 | 预检风险证据 | POST /api/research/order-account | edit | #/assets/authority |
| FN045 | 提交已预检证据 | POST /api/research/order-account | edit | #/assets/authority |
| FN046 | 核对证据齐备 | POST /api/research/order-account | edit | #/assets/authority |
| FN047 | 受信设备 | GET /api/lock/devices | edit | #/settings/devices |
| FN048 | 在线设备 | GET /api/devices | edit | #/settings/devices |
| FN049 | 找回手机状态 | GET /api/lock/phone | edit | #/settings/security |
| FN050 | 推送记录 | GET /api/push-log | edit | #/inbox/push |
| FN051 | 读取源码 | GET /api/source | edit | #/settings/source |
| FN052 | 完整源码 | GET /api/source-all | edit | #/settings/source |
| FN053 | 发布请求 | GET /api/release/requests | edit | #/settings/release |
| FN054 | 清理旧设备 | POST /api/lock/devices | edit | #/settings/devices |
| FN055 | 读取待批准设备 | POST /api/lock/pending-list | edit | #/settings/devices |
| FN056 | 批准/拒绝设备 | POST /api/lock/pending-approve | edit | #/settings/devices |
| FN057 | 撤销设备 | POST /api/lock/revoke | edit | #/settings/devices |
| FN058 | 生成设备授权码 | POST /api/auth/code | edit | #/settings/security |
| FN059 | 修改密码 | POST /api/lock/change | edit | #/settings/security |
| FN060 | 设置观看密码 | POST /api/lock/change | edit | #/settings/security |
| FN061 | 绑定找回手机 | POST /api/lock/bind-phone | edit | #/settings/security |
| FN062 | 保存通道/策略配置 | POST /api/config | edit | #/settings/preferences and #/settings/channels |
| FN063 | 测试推送 | POST /api/test-push | edit | #/settings/channels |
| FN064 | 保存源码 | POST /api/source | edit | #/settings/source |
| FN065 | 确认发布请求 | POST /api/release/publish | edit | #/settings/release |
| FN066 | 复核发布请求 | POST /api/release/update | edit | #/settings/release |
| FN067 | 身份状态 | GET /api/lock/status | public | authorization gate |
| FN068 | 密码登录 | POST /api/lock/unlock | public | authorization gate |
| FN069 | 信任本设备 | POST /api/lock/trust | public | authorization gate |
| FN070 | 首次配置 | POST /api/lock/setup | public | authorization gate |
| FN071 | 授权码登录 | POST /api/auth/redeem | public | authorization gate |
| FN072 | 等待批准 | GET /api/lock/pending-status | public | authorization gate |
| FN073 | 发送找回验证码 | POST /api/lock/forgot | public | authorization gate |
| FN074 | 核对找回验证码 | POST /api/lock/verify-code | public | authorization gate |
| FN075 | 重置密码 | POST /api/lock/reset-pwd | public | authorization gate |
| FN076 | 研究档案分页/回放/导出 | GET /api/research/workspace | edit | #/lab/records |
| FN077 | 研究复核/偏好/模板/预测封存 | POST /api/research/workspace | edit | #/lab/records |
| FN078 | 采集同股历史 | POST /api/research/observe-stock | edit | #/lab/sources |
| FN079 | 读取同股历史 | GET /api/research/stock-observations | edit | #/lab/sources |
| FN080 | 采集队列状态 | GET /api/research/stock-observation-status | edit | #/lab/sources |
| FN081 | 读取板块档案 | GET /api/research/public-sectors | edit | #/lab/sources |
| FN082 | 采集板块 | POST /api/research/public-sectors | edit | #/lab/sources |
| FN083 | 板块关联采集 | POST /api/research/sector-capture-relations | edit | #/lab/sources |
| FN084 | 新闻证据 | GET /api/research/news-evidence | edit | #/lab/evidence |
| FN085 | 个股研究记忆 | GET /api/research/stock-memory | edit | #/lab/memory |
| FN086 | 读取公共上下文 | POST /api/research/public-context | edit | #/lab/memory |
| FN087 | 联动研究 | POST /api/research/linked-intelligence | edit | #/lab/memory |
| FN088 | 36规则目录 | GET /api/research/strategy36 | edit | #/lab/strategies |
| FN089 | 36规则评估 | POST /api/research/strategy36 | edit | #/lab/strategies |
| FN090 | 36规则采集评估 | POST /api/research/strategy36/observe | edit | #/lab/strategies |
| FN091 | 风险研究中心 | GET /api/research/risk-center | edit | #/lab/desk |
| FN092 | 研究代理状态 | GET /api/research/agent-status | edit | #/lab/strategies and #/lab/learning |
| FN093 | 因子计算 | POST /api/research/public-factors | edit | #/lab/strategies |
| FN094 | 最近自适应研究 | GET /api/research/adaptive-latest | edit | #/lab/strategies |
| FN095 | 自适应研究 | POST /api/research/adaptive-market | edit | #/lab/strategies |
| FN096 | 完整历史研究 | POST /api/research/complete-run | edit | #/lab/backtest |
| FN097 | 历史研究账户 | POST /api/research/paper-account | edit | #/lab/backtest |
| FN098 | 学习状态 | GET /api/learn-status | edit | #/lab/learning |
| FN099 | 更新学习 | POST /api/learn-status | edit | #/lab/learning |
| FN100 | 研究运行条件 | GET /api/research/learning-runtime | edit | #/lab/learning |
| FN101 | 本地模型检查 | POST /api/research/learning-runtime | edit | #/lab/learning |
| FN102 | 研究容量 | GET /api/research/capabilities | edit | #/lab/backtest |
| FN103 | 导入历史扫描 | POST /api/research/scan | edit | #/lab/backtest |
| FN104 | 导入历史账本 | POST /api/research/ledger | edit | #/lab/backtest |
| FN105 | 内存扫描 | POST /api/research/cache-scan | edit | #/lab/backtest |
| FN106 | 内存回测 | POST /api/research/cache-ledger | edit | #/lab/backtest |
| FN107 | 保存K线缓存 | POST /api/research/disk-save | edit | #/lab/backtest |
| FN108 | 磁盘扫描 | POST /api/research/disk-scan | edit | #/lab/backtest |
| FN109 | 磁盘回测 | POST /api/research/disk-ledger | edit | #/lab/backtest |
| FN110 | 刷新历史 | POST /api/research/history-refresh | edit | #/lab/backtest |
| FN111 | 导入市场环境 | POST /api/research/observed-regime | edit | #/lab/desk |
| FN112 | 市场宽度 | POST /api/research/eastmoney-breadth | edit | #/lab/desk |
| FN113 | 市场与候选交集 | POST /api/research/live-market | edit | #/lab/desk |
| FN114 | 研究主链 | POST /api/research/decision-pipeline | edit | #/lab/desk |
| FN115 | 四体系对照 | POST /api/research/rule-comparison | edit | #/lab/strategies |
| FN116 | 原生四体系逐日研究 | POST /api/reference-strategy-research | edit | #/lab/backtest |
| FN117 | 表格导入 | POST /api/research/import-workbook | edit | #/lab/sources |

</details>
