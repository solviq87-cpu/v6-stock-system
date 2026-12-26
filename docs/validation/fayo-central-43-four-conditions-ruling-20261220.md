# 中央裁决：43四条件选A，剩余307核实（2026-12-20，只#1149本地）

**裁决选A：四条件为43号唯一解锁口径。** 登记子集降级为子组
重点提示、非条件集；子集齐备不计证据齐备、不送复裁。
销账0、转完整0、**剩余307不变**、签收453/1229新增0、
`countsAsReal=false`。未推送/未合并/未部署，零新增费用。
材料：`fayo-43-four-conditions-vs-registry-subset-review-20261220.md`。

## 理由

- 中央原裁决（`fayo-central-43candidate-ruling-20261220.md`）
  解除条件1–4未给任何子组例外；登记子集源自材料包简称，
  无一处写明省略=不适用/已豁免。派生登记表不得放宽中央裁决。
- B不成立：holdings11/paper5省身份真值与原裁决「原始验收须
  服务端真实身份」正面冲突；authority7省落库定性、route5只剩
  两项、research4/lock4/authcode2省契约真值均无豁免依据，
  逐子组豁免文书无从出具，不采B。
- C不单独成立：双轨仅在分档改名后可接受，A已直接统一分档，
  无须保留双轨叙述。
- 多采成本低：四条件172槽对子集129槽差43槽，落库/身份/契约
  可由共享定版件逐号登记引用；四条件包两校验器同收，
  少采必被43校验器整批打回。

## 执行（本批落地）

- `muse-ready101-unlock78-candidate.mjs`：43号七子组
  （C2d holdings11/paper5/authority7/route5、C5b
  research4/lock4/authcode2）条件统一为四条件
  （config5原已四条件）；35号（B5+C2c）仍按Q2裁决子组条件，
  不在本裁决范围。子集齐备（如RT041仅契约+写回读）恒
  `candidate-frozen` 并列明四条件缺项；四条件全齐才
  `evidence-complete-pending-central`，与
  `muse-43-unlock-check.mjs` 同口径。
- `fayo-43-unlock-registry-20261220.json`：加
  `conditionsRuling/conditionsNote` 标注子集非条件集，
  `remaining` 309→307 并注明时点链。
- 专项：unlock78 8/8 pass（含RT041子集反例、四条件齐备、
  写回读哈希跨号复制整组冻结）。

## 剩余307/308核实

**现行剩余=307，308为中间时点，不得再作现行分母。**

- 309→308：FD025正式销账（台账§13，
  `fayo-central-fd025-ruling-20261220.md`），blocked208→207。
- 308→307：C31正式销账（台账§15，
  `fayo-central-c31-re-ruling-20261220.md`），ready101→100。
- 对账式：307 = ready100（unlock78+归档17+handler5）
  + blocked207（76+38+47+36+7+1+1+1）。
- 43号与FD025/C31交集0，构成不受销账影响；43材料旧309标签
  为时点口径，本批已更新登记JSON，其余模块308/309历史字段
  随各自批次同步，引用时须注明时点，不得复活旧分母。
- 无306凭据：§15后无新销账裁决。

未验：真实身份、后端契约、真实写回读、正式入口、真机、盘中、
飞书实发。台账§16登记本裁决。
