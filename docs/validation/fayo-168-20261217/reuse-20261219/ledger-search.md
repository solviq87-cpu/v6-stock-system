# #168 原始清单、供数和门禁溯源

本次复核找到了 **116 个业务视图** 和 **18 个受权限守卫阻断的原编号**。第一组的原生状态与“missing 89、ready 5”不同。第二组按权限决策、预认证和权限冲突分列，符合“阻断”描述，但没有找到把其与用户所称门禁逐一绑定的原文。**未找到指定 13 个行业的权威清单**。以下沿用原编号，本轮新增签收 0。

## 来源和范围

- [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 正文及可见评论全部重新读取。GitHub 返回 442 个唯一评论 ID，已取原始分页为 100 + 100 + 100 + 100 + 42，ID 与正文长度逐条一致。分页原文又与本地对应的 442 份单条记录逐字相符，合计 554,769 字符。评论创建时间从 2026-12-10 至 12-17，最后可见编辑在 12-18 13:03:36 UTC。公开评论和版本树无法证明被删除或未上传的材料。没有发现指向该三份清单的评论附件。
- 分别读取 dev `e59f7a05`、#1147 `24472e68`、[#1148 `ac685781`](https://github.com/solviq87-cpu/v6-stock-system/tree/ac685781c4f1c67c087f2943fe204d590b40b07f)、[#1149 `20e76e24`](https://github.com/solviq87-cpu/v6-stock-system/tree/20e76e24f2ebaead6b483861feeb8a4e5e30fd0f)、独立复核 `44385e08` 和续审 `8ac82ec0`。六个快照去重后有 13,205 个 Git 文件对象。展开 ZIP、Office XML、GZIP 和 TAR.GZ 的可读内容后，检索 14,666 个文本输入。这个数含归档内重复副本。303 个二进制或带零字节的输入未作为普通文本，另查 6 份 PDF 可提取文本，扫描图片和空文本页未作逐页 OCR。全历史与远程分支由主线另核。
- 核对 `docs/validation/fayo-muse-handoff-20261215/` 的 `INDEX.md`、`SCOPE_CLARIFICATION.md`、`acceptance/`、`integration/`、`git/`、`ops/`、`audit/` 和 `downloads/FAYO.zip` 中的 105 个成员。原件 `FAYO.xlsx` 23 表共 6,850 行，另查 `docs/fayo-professional/deliverables/checklist.xlsx` 17 表 1,068 行，行数含标题。核对本地已取的 20 份清单、任务与浏览器导出，包括 `audit.csv`、`contract.json`、`actions.json`、`cards-*.csv`、`pr1147–1149`、`archive-check*`、`muse-check*`、`replay-b*`。本次生成的派发表仅作交叉核对。
- 检索 116、missing 与 89、ready 与 5 的两种顺序及中文近义词，另查 13 行业、板块、产业、18 门禁、闸门、gate、40 卡及六个原编号。对 #1149 工作树和本地导出合计 3,147 份 JSON 递归补查行业、板块、sector、industry、board 等键下的 13 元素数组、13 对象映射，以及 13 行中有多行显式带行业键的结构。未检出适用的行业表。此法不能排除不带行业标识的另名集合。

## 116 和 89、5 的证据

1. #1149 `docs/validation/fayo-parallel-b-1229-partial-20261219.md` 第 24 行原文为“423业务视图接核心链复核”，数量 116。同期 `fayo-1229-full-audit-20261218.md` 第 90–95、155–157 行把 116 拆成卡片 29、证据 11、功能 33、股票池 22、雷达 8、复盘 13，另记“missing 117”和“待后台 89 + 待验证 28”。此处 89 为 77 项 POST 字段和 12 项写或研究动作，另在 `fayo-parallel-b-1229-partial-20261219.md` 第 28 行列为 P3-A。
2. #1149 `V6_BO/public/nova/muse-p1a-closeout.mjs` 第 859–878、1113–1123 行，`P1A_CLASSIFICATION` 与 `p1aRemaining()` 给出 94 个代码完整待集成、22 个后台或外部阻断，116 个均未核实真实回包。在原始 #1149 用 Node 22.24.0 对每个编号执行 `dispatchByTruth(id, {}, {})`，94 项中 63 项返回 `awaiting-real-payload`，31 项返回 `missing`。22 个复杂项全部返回 `missing`。合计 53 项缺证，0 项 ready，均走 `p1a-dispatch`。同版 `docs/validation/fayo-wave20-02-p1a.md` 第 21–32 行可复核。空输入只验证状态转换，不能重建用户见过的带载荷审计。
3. `docs/validation/fayo-wave20-08-core.md` 第 34 行出现“daily-ready 5”，计的是 25 个行情源中的日线来源。`fayo-muse-handoff-20261215/audit/legacy.md` 第 7 行的“116 个文件”属于旧路径审查。两者均无逐号依据可转为业务视图统计。现有资料无法断定 89 + 5 恰为 94 个 simple 编号，亦无法给出那 5 项的身份。
4. [#168 评论 7801310973](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7801310973) 第 332 行明确“40卡整体验收、117功能行为、268字段口径、105路由权限各有独立判据”。原交接 `integration/cards.csv` 40 条、`fields.csv` 268 条、`reads.csv` 134 条角色读取记录。116 个业务视图中只有 17 个落在内部 326 内。逐项见 [cards-p1a.csv](cards-p1a.csv) 和 [cards-dispatch.csv](cards-dispatch.csv)。

## 六个指定编号

原文取 [#1148 的 items.csv](https://github.com/solviq87-cpu/v6-stock-system/blob/ac685781c4f1c67c087f2943fe204d590b40b07f/docs/validation/fayo-168-20261217/items.csv)，并按同一行号复核 [独立审查 ledger.csv](https://github.com/solviq87-cpu/v6-stock-system/blob/44385e0858f4f8cfafe70c564c28dd4af28994f6/docs/validation/fayo-1149-independent-20261219/ledger.csv)。六项原状态均为处理中，分工上归 383 候核组。只有前四项在 116 内。

| 原编号和行 | 原验收对象与证据边界 | #1149 入口核对 |
|---|---|---|
| EV14 L1165 | 缺项、错误、原因、影响和复验条件页面呈现 | P1-A 缺 missingItems、errorText、cause、impact、recheckCondition。早期错误键冲突已修，见 p1a-closeout-20261219.md 第 9–12 行 |
| EV08 L1159 | 无行池区分没运行、未判及有效零命中 | P1-A 缺 poolId、rowCount、poolState，空数组不能签有效零命中 |
| FN072 L565 | 等待批准 GET /api/lock/pending-status，FAYO.xlsx 原117 第 75 行 | P1-A 缺 pendingCount、oldestPendingAt、nowAt。评论 7801310973 第 368 行记录隔离双端审批，真实设备仍待验 |
| FN048 L541 | 在线设备 GET /api/devices，FAYO.xlsx 原117 第 51 行 | P1-A 缺 count、devices。原有编辑 GET 200，仍须核在线设备业务结果 |
| MD30 L1086 | 初筛缓存从原报价起 10 分钟且同交易段，发布前重核 15 秒及时段 | 329 的 full37 组，三派发未登记。评论 7801310973 第 397 行为跨日清旧视图及研究覆盖率，不能替代盘中复核 |
| SYS38 L1127 | 来源异常、缓存重用及后台版本变化复查 | P1-B 的 p1b-handler169，空载拒绝 cache-missing-or-stale |

续审 `V6_BO/public/nova/muse-semantics-mod0912.mjs` 第 195–263 行同时包含六个编号，注释注明由原 items.csv 全部编号排序生成。该索引不保存签收状态。

## 18 项有原编号的权限阻断

#1149 `V6_BO/public/nova/muse-integration-hub.mjs` 第 142 行的 `P2B_WIRING` 实读为 134 项，其中守卫 65、契约 51、blockedRemaining 18。逐号来源为 `muse-p2b-permission-guard.mjs` 第 42、252–267、648–675 行及 `docs/validation/p2b-contract-wiring-20261219.md` 第 42–53 行。用空对象经三派发只读重放，3 条 missing、15 条 rejected。给每项传自报执行完成的本地对象，18 条均拒绝。没有访问真实账户或执行写请求。

| 组别 | 原编号 | 仍阻断的具体原因 | 归属 |
|---|---|---|---|
| T 类 3 条 | RT094、RT027、RT028 | 飞书设置、绑定手机、修改凭据的 T 字母授权口径待定，不按 edit 放行 | 外部 43 的 E3 |
| 预认证 7 条 | FN068、FN069、FN070、FN071、FN073、FN074、FN075 | 密码登录、信任设备、首次配置、兑换授权码、发送找回码、校验找回码、重置密码。已有隔离预认证和会话承接，真实身份、限速、票据和回执未验 | 内部 326 的 C4 |
| 路由冲突 1 条 | RT095 | /api/shortline 的 GET V 与 EDIT_ONLY 冲突，保持拒绝 | 外部 43 的 E3 |
| A 类 7 条 | RT030、RT031、RT034、RT036、RT037、RT038、RT039 | 找回、验证码送达、手机、锁状态、信任、解锁、验码路由的匿名或受信口径及预认证边界待裁决 | 外部 43 的 E3 |

`V6_BO/server/muse-server-preauth.mjs` 第 57–74 行已有 7 项预认证规格，`muse-server-p2b-entry.mjs` 的 `createP2bServerEntry` 提供隔离承接，`muse-server-permission.mjs` 第 636–641 行仍排除 18 项。先复用这些实现，不能用前端状态推定后端全未开发。另见 `docs/validation/fayo-rootcause-D-p2b58-20261219.md` 第 3–5、26–35 行。

另有同数异义记录。原交接 INDEX.md 第 40 行记录 #1129 “18项门禁及16494条主测试通过”。[#168 评论 7763400814](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7763400814) 第 5、30 行记录 #1134 “工程门禁：18/18通过”，第 1 行明确未生产部署。原交接 `ops/prod-domains.tsv` 有 18 个恢复域，`fayo-326-central-ledger-20261219.md` 第 107 行有 A18 待复核组，`p2bp3-line04-20261219.md` 第 76 行有 SYS 18 项。这些计数均不可叠加或替换。

## 13 个行业的供数边界

- #1149 `V6_BO/public/nova/muse-sector-board.mjs` 第 3–8、24–34 行记录新浪 49 行业样本。解析器的 `f.length !== 13` 核对每行 13 个字段，行业数量来自数据行。回包日为 null。仓库记录未给出目标 13 个名称、分类版本和成分生效区间。
- `docs/validation/p1a-m06-20261219.md` 第 24–25、45、51、64–65 行明示 49 行业样本无日期和成分生效期，无法证明板块档案、题材或正式龙头榜。`muse-p1a-closeout.mjs` 第 507–566 行在 C17 核对板块日、指数日和成分生效区间，FN081 要求档案日及来源，REVIEW06 排除行业口径冒充题材。
- #1148 items.csv 第 470、574、1035、1081、1092、1228 行对应 C17、FN081、REVIEW06、MD25、SYS03、MD35，最后一项原状态为等待外部。原始异动事件、行业归属及有效日期无法从通用快照补齐。另据 [#168 评论 7782748214](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7782748214) 第 35 行，复盘中心 13 项指入口卡片。原 `scope.csv` 第 9 行也明确“22池、24雷达、13复盘”。
- 若目标来自另一环境的运行审计，仍缺同一版本下逐号状态、输入回包及执行时间，行业还缺分类提供方、行业标识和生效成分。在取得相应证据前，不以任意 13 条行业、原表子集或测试结果代填。
