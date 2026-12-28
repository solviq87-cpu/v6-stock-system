# 326 主任务 20 路之 20：206 遮蔽 / 144 双跑分歧裁决准备（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149，
> 未合并、未部署、零新增费用、不签收、不申请交付。
> 本路只读分析 `muse-dispatch-truth`（及消费方 live-entry 影子逻辑），
> **未改任何中央文件**（dispatch-truth / live-entry / hub / html 均未动）；
> 只新增自己分析脚本 `V6_BO/test/muse-326-wave20-shadow-analysis.mjs`
> （非 `*.test.mjs`，不进全量套件）与本凭据。未推送。
> 快照实跑：2026-12-19 22:18 CST（14:18Z）复跑；期间并行组文件
> `muse-p2a-complex52.mjs` 曾瞬时语法破损致 import 失败，恢复后
> 复跑数字与破损前一致，下表以恢复后复跑为准。
> 复跑：`node V6_BO/test/muse-326-wave20-shadow-analysis.mjs`
> （JSON）/ `--md`（逐条表）。326 名册由脚本解析中央台账
> `fayo-326-central-ledger-20261219.md` §3 逐编号表并校验 326 唯一。

## 结论先行（如实，转完整 0）

- **本路转完整 0，326 还剩 326**；正式签收 453/1229 新增 0。
  本路只产出分歧清单供中央裁决，不改归属、不改双跑口径。
- 实测基线与协调表一致：union 741，owner integrated 692 /
  batch72 49 / dispatch423 0；成员 integrated 692 / batch72 72 /
  423 188；重叠 int∩b72 23、int∩423 188、b72∩423 5、三路 5
  （C03、EV08、EV09、EV10、EV12）；**shadowed 206、
  dualRunRecommended 144**；`verifyDispatchTruth().ok=true`。
- **206 构成**：影子组合 423 单影 183 + batch72 单影 18 +
  双影 5；ownerRoute：p1a-dispatch 116、p2b 32、
  p3bc-overlay49 28、p3a-write-isolated 12、
  p1b-recon-health-readback 8、p1b-handler169 8、
  batch82-market 2（注：任务D 凭据记 p3a 11 / recon·handler·
  market 19，现为 p3a 12 / 其余 18，总数 62 不变，系并行落地
  后一编号 route 迁移，中央登记时以现表为准）。
- **144 dual 构成**：全部来自第一条款（影子 423 + ownerRoute
  p1a 116 / p3bc 28）；第二条款（影子 batch72 + wire07）命中的
  5 条即三路重叠 5 条、已被第一条款覆盖，**当前 wire07 条款
  无独立增量**。batch72 单影 18 条 wire 为 wire01/02/03，
  全部非 dual。
- **非 dual 62**：p2b 32 + p3a 12 + recon 8 + handler169 8 +
  batch82 2。live-entry 现已 206 全双跑（任务D），dual 标记
  不再决定跑不跑，只剩展示文案与 `dispatchByTruth` 直调方
  的提示作用——语义已变，待中央裁决去留（Q2）。
- **326 内 53**（重点，逐条见 §3）：dual 32 + 非 dual 21；
  按组 C1-P1A17 17、A18-P3BC 12、B1-P1B9 7、B5-P3A19 7、
  C5b-sensitive15 4、C2a-research38 3、B3-P3BC3 2、
  C6-P3BC8 1；按 route p1a 17、p3bc 15、p3a 11、recon 8、
  batch82 2。326 其余 273 条无影子，不在本清单。

## 1. 空载荷分歧实测分布（206 全跑 owner+影子+live-entry）

分类口径（脚本内定义）：A=owner 通过类/影子硬拒绝
（rejected/invalid/conflict/error/identity_mismatch）；
B=owner 通过类（贴标 classified 等）/影子缺失类；
C=双非通过异态；D=同态；E=owner 非通过/影子通过类。

| 范围 | D 同态 | B | C | A | E | counting 被影子降级 | supplementaryRejected | live ok |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 206 全量 | 176 | 12 | 18 | 0 | 0 | 0 | 206 | 0 |
| dual 144 | 143 | 0 | 1（REPORT03 partial vs missing） | 0 | 0 | 0 | 144 | 0 |
| 非 dual 62 | 33 | 12 | 17 | 0 | 0 | 0 | 62 | 0 |
| 326 内 53 | 33 | 11 | 9 | 0 | 0 | 0 | 53 | 0 |

- 空载荷影子态**全为 missing**（423 影子 188 次、batch72
  影子 23 次，含双影重复计），故 A/E 为 0 是「未供数」而非
  「无分歧」：真实分歧在供数后才显形，见 §2 形状探针。
- owner 态（206）：missing 176、classified 12（全 p3a）、
  incomplete-denominator 8（全 recon）、unknown 5（handler）、
  rejected 4、partial 1（REPORT03）。
- B 类 12 = p3a classified 贴标 vs 423 missing，其中 326 内
  11（B5 7 + C5b 4），另 FN019 在 326 外。
- C 类 18 = recon incomplete-denominator 8 + handler
  unknown 5/rejected 3 + p2b rejected 1（RT095）+ REPORT03。
  双非通过但原因不同，展示/计数只认 owner 原因，影子原因
  仅 supplementary 并列。
- `supplementaryRejected` 空载荷 206/206 为 true（missing 在
  其拒绝集合内），`ok` 恒 false、displayState 恒带
  「补充证据未通过」降级标注；countingVerdict 不因影子
  missing 降级（硬拒绝才降）。两层口径不一致见 Q8。

## 2. 载荷形状探针（合成样本，只证机制不证业务）

FN011（owner p1a-dispatch，影子 423，326 外但机制同 C1 17）：

| 载荷 | owner | 影子 423 | live counting | supplementaryRejected / ok |
|---|---|---|---|---|
| 扁平字段（route+strategyVersion+sampleSize+winCount+claimedWinRate=60） | partial | partial | partial | false / false |
| 路由表 `{'/api/reference-strategy-stats':{同字段}}`（真实注入形状） | partial | **missing（必需入参全缺）** | partial | **true / false**，display 降级 |

即 owner 提取器已内含 423 规格判定（两形状均 partial），
影子 423 只吃扁平字段；live-entry 把**同一载荷原样**喂影子，
真实注入的路由表形状下影子恒 missing → 188 条 423 影子在
真实回包注入路径上恒 supplementaryRejected、ok 恒 false，
与语义是否通过无关。这是假分歧，不是真分歧。p3bc overlay
（证据档案输入）与 423（扁平字段）同理；batch72 单影 18 条
（wire01/02/03）同载荷假设亦未经逐条核对。

入口分歧（非影子）：p3a 12 条 `dispatchByTruth(id,{})` 为
classified，`dispatchLive` 因注入 role=unknown 为 rejected。
直调 dispatchByTruth 的消费方（仓内除 live-entry 外还有
`muse-p1b-backend10-isolation` 引用）既不跑影子、也不经
role 注入，与 live 入口判定不一致，须中央定唯一入口口径。

## 3. 待中央裁决清单（本路不擅改，逐项给选项）

- **Q1 影子载荷翻译**（影响 188 条 423 影子 + 18 条 batch72
  影子）：①影子跑前按规格 route 从路由表提取扁平字段再喂
  423；②owner 已消费路由表时影子 missing 不计
  supplementaryRejected；③维持现状（ok 恒 false 作
  fail-closed）。本路倾向 ①，② 会掩盖真缺字段。
- **Q2 dualRunRecommended 去留**：206 全双跑后标记只剩
  展示/直调提示。保留须重定义语义（如「基础语义未被 owner
  内含」）；或删除标记、文案统一「206 全双跑」。连带
  candidate/live html 与 live-entry 头注仍写「仅 dual 才
  补跑」「非 dual 不并列判定」，与现行代码矛盾（非 dual
  影子已跑且 supplementary 已展示），中央改文案时一并处理。
- **Q3 p2b 32 影子硬拒绝是否降 counting**：原口径「权威
  守卫影子化 423 不并列、禁止 render423 假通过」；现全双跑
  后影子硬拒绝会把 owner 通过类降 rejected。裁决：降级
  （取严）还是仅标注不降（守卫权威优先）。326 内 p2b
  影子 0 条（B2/C4 的 58 条不在 206 内），不卡 326，但
  口径须统一。
- **Q4 p3a 12（326 内 11）classified 贴标 vs 影子**：影子
  供数后硬拒绝将降 counting；写隔离贴标是否应被基础语义
  否决，及入口 role 分歧（classified vs rejected）以哪个
  入口为计数真源。
- **Q5 C 类 18 原因分歧**：counting/display 只认 owner
  原因是否足够；recon incomplete-denominator 与影子
  missing 并列时，分母缺失与字段缺失哪个先修由各 owner
  路（02/09/10）认领，本路只登记。
- **Q6 同层多分支不在影子模型内**：integrated 多分支 6 条
  （MD01/02/03/11/13/27，handler169+batch82 双核，326 内
  0）；batch72 多 wire 9 条（04.a/04.b/17.a/27.a/28.a/
  31.a/31.b/32.j/STR05，326 内 7 条，其中 STR05 同时在
  53 内、owner 为 recon）。primary 只取首分支/首 wire，
  次分支分歧无 supplementary 机制，是否纳入双跑模型待裁决。
- **Q7 wire10Prepare 18 条**（其中 14 条在 206 内）只标注
  不认领，prepare 失败不进分歧判定，是否需要与影子同级
  降级待裁决。
- **Q8 两层降级口径统一**：counting 只认硬拒绝、missing
  不降；display/ok 认 missing/stale/undetermined/undecided
  全降。且影子硬拒绝降 counting 有 owner 态豁免集
  （missing/rejected/invalid/unknown/incomplete-denominator
  不再降）。建议中央出一张 owner 态 × 影子态裁决表，
  本路 §1 分类可作底表；真实供数后 A/E 类将非零，
  须有预先裁决而非事后解释。

## 4. 剩余与阻断（如实）

- 剩余：Q1–Q8 中央裁决未下；真实回包供数下 206 分歧
  分布未测（空载荷+合成探针只到机制层）；326 转完整
  仍 0/326，53 条重点无一因本路转档。
- 阻断：无本路可自解项——改影子喂数/标记/文案均属中央
  文件（dispatch-truth/live-entry/html），本路按边界只提
  清单。真实分歧分布依赖登录真实回包注入（下一波清单
  第 2 项），开发侧不可自产。
- 验证：`node --test V6_BO/test/muse-dispatch-truth.test.mjs
  V6_BO/test/muse-326-group-d.test.mjs` 12/12 pass
  （fail/cancelled 0）；分析脚本复跑数字见上。未跑全量
  （本路零代码改动，全量由中央攒批门禁统一执行）。

## 5. 逐条清单（脚本 `--md` 生成，空载荷）

类：B=owner 通过类/影子缺失类，C=双非通过异态，D=同态
（A/E 空载荷为 0）。counting 为 live-entry countingVerdict。

### 326 内 53 条逐条（空载荷）

| 编号 | 326组 | ownerRoute | 影子(wire) | dual | owner态 | 影子态 | 类 | counting |
|---|---|---|---|---|---|---|---|---|
| 11.a | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 11.b | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 13.a | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 30.d | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 30.f | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 30.g | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 40.a | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| ACT01 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT02 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT03 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT06 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT07 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT08 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT09 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT10 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT12 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT13 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C03 | C1-P1A17 | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| C04 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C22 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C26 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C31 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C37 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C39 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV09 | C1-P1A17 | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| EV10 | C1-P1A17 | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| FN055 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN077 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN078 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN082 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN083 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN086 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN087 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN093 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN101 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN105 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN108 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| MD17 | C2a-research38 | batch82-market | batch72(wire01) | 否 | missing | batch72:missing | D | missing |
| MD18 | C2a-research38 | batch82-market | batch72(wire01) | 否 | missing | batch72:missing | D | missing |
| R14 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R15 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R18 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R20 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REPORT03 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | partial | dispatch423:missing | C | partial |
| REPORT04 | B3-P3BC3 | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REPORT11 | B3-P3BC3 | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW09 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW11 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW12 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW13 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| STR05 | C2a-research38 | p1b-recon-health-readback | batch72(wire02/wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| UI05 | C6-P3BC8 | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI07 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |

### 206 全量逐条（空载荷，含 326 内 53）

| 编号 | 326组 | ownerRoute | 影子(wire) | dual | owner态 | 影子态 | 类 | counting |
|---|---|---|---|---|---|---|---|---|
| 11.a | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 11.b | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 13.a | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 30.d | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 30.f | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 30.g | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| 40.a | B1-P1B9 | p1b-recon-health-readback | batch72(wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| ACT01 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT02 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT03 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT04 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT05 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT06 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT07 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT08 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT09 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT10 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT11 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT12 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT13 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT16 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| ACT17 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C01 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C02 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C03 | C1-P1A17 | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| C04 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C05 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C06 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C08 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C10 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C11 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C12 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C17 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C18 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C19 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C20 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C21 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C22 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C23 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C24 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C26 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C29 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C30 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C31 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C32 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C33 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C36 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C37 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C38 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C39 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| C40 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV01 | — | p1b-handler169 | batch72(wire02) | 否 | rejected | batch72:missing | C | rejected |
| EV02 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV03 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV06 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV07 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV08 | — | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| EV09 | C1-P1A17 | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| EV10 | C1-P1A17 | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| EV11 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV12 | — | p1a-dispatch | batch72+dispatch423(wire07) | 是 | missing | batch72:missing；dispatch423:missing | D | missing |
| EV13 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| EV14 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FLOW02 | — | p1b-handler169 | batch72(wire02) | 否 | unknown | batch72:missing | C | unknown |
| FN003 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN004 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN005 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN006 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN007 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN008 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN009 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN010 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN011 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN015 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN016 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN017 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN018 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN019 | — | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN021 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN047 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN048 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN049 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN050 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN053 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN055 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN067 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN072 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN076 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN077 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN078 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN079 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN080 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN081 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN082 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN083 | C5b-sensitive15 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN084 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN085 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN086 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN087 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN091 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN092 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN093 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN094 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN098 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN100 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN101 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN102 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| FN105 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| FN108 | B5-P3A19 | p3a-write-isolated | dispatch423 | 否 | classified | dispatch423:missing | B | rejected |
| MD11 | — | p1b-handler169 | batch72(wire01) | 否 | unknown | batch72:missing | C | unknown |
| MD17 | C2a-research38 | batch82-market | batch72(wire01) | 否 | missing | batch72:missing | D | missing |
| MD18 | C2a-research38 | batch82-market | batch72(wire01) | 否 | missing | batch72:missing | D | missing |
| MD27 | — | p1b-handler169 | batch72(wire01) | 否 | unknown | batch72:missing | C | unknown |
| POOL01 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL02 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL03 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL04 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL05 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL06 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL07 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL08 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL09 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL10 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL11 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL12 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL13 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL14 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL15 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL16 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL17 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL18 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL19 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL20 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL21 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| POOL22 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R04 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R05 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R14 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R15 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R17 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R18 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R20 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| R22 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REPORT03 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | partial | dispatch423:missing | C | partial |
| REPORT04 | B3-P3BC3 | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REPORT08 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REPORT11 | B3-P3BC3 | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW01 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW02 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW03 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW04 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW05 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW06 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW07 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW08 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW09 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW10 | — | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW11 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW12 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| REVIEW13 | C1-P1A17 | p1a-dispatch | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| RT002 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT004 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT008 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT010 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT012 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT013 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT015 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT020 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT021 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT022 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT024 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT026 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT047 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT048 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT050 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT052 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT057 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT059 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT060 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT063 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT066 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT067 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT076 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT084 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT085 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT086 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT090 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT095 | — | p2b | dispatch423 | 否 | rejected | dispatch423:missing | C | rejected |
| RT096 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT100 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT101 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| RT104 | — | p2b | dispatch423 | 否 | missing | dispatch423:missing | D | missing |
| STR05 | C2a-research38 | p1b-recon-health-readback | batch72(wire02/wire03) | 否 | incomplete-denominator | batch72:missing | C | incomplete-denominator |
| SYS03 | — | p1b-handler169 | batch72(wire01) | 否 | unknown | batch72:missing | C | unknown |
| SYS05 | — | p1b-handler169 | batch72(wire02) | 否 | rejected | batch72:missing | C | rejected |
| SYS06 | — | p1b-handler169 | batch72(wire02) | 否 | rejected | batch72:missing | C | rejected |
| SYS13 | — | p1b-handler169 | batch72(wire01) | 否 | unknown | batch72:missing | C | unknown |
| UI02 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI03 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI04 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI05 | C6-P3BC8 | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI07 | A18-P3BC | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI08 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI09 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI10 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
| UI11 | — | p3bc-overlay49 | dispatch423 | 是 | missing | dispatch423:missing | D | missing |
