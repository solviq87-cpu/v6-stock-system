# 中央定性：contract-truth 78号本地可定版部分批量筛查裁决（2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用。
> **销账0、转完整0、剩余307不变、签收453/1229新增0，
> `countsAsReal=false`。** 本地草案不冒充主工程定版：
> contract-truth 槽78/78恒 `missing`，本地材料登记为草案引用，
> 不得登记 `status:'provided'`（证据守卫对 local 来源整包拒，
> 专项已覆盖）。

## 筛查结论（批量，不逐号重复审计）

contract-truth 覆盖 unlock78 全体（11子组）。逐子组拆两层：

- **L层 本地可冻结草案（78/78已齐）**：载荷形状表、ack形状、
  fail-closed守卫行为、幂等/冲突/重放语义、missing/拒绝形状，
  均已在本地模块实现并有永久回归。冻结为「本地契约草案
  20261220」供主工程逐项diff，冲突以主工程定版为准。
  冻结草案不产生任何 provided 槽、不减少剩余。
- **M层 主工程语义决定（不可本地替代）**：下表13项决定覆盖
  78号。主工程只需对13项逐项确认/改版，共享定版件逐号引用
  登记（四条件裁决已认可共享定版件逐号引用），不必78号逐号定版。

## 逐子组筛查表

| 子组 | n | L层草案真源（本地已冻结） | M层待主工程决定 |
|---|---:|---|---|
| B5-lock4 FD064/065/085/086 | 4 | 隔离写环+冲突全链+ack形态match | ①ack契约确认（与query15共用） |
| B5-query15 | 15 | query重复一致+ack形态match | ①同上 |
| C2c-research16 | 16 | 隔离POST/GET回读/同键重放/空载荷全拒 | ②后端载荷与回包形状定版 |
| C2d-holdings11 FN022–032 | 11 | 账本写+幂等/冲突+落盘恢复 `muse-p1b-ledger-isolation` | ③逐号载荷形状diff确认 |
| C2d-paper5 FN035–039 | 5 | reset/setInitial/keep/repair/archive五操作 | ④五操作各自形状diff确认 |
| C2d-authority7 | 7 | 契约表+fail-closed守卫审计 `muse-p1b-authority-route-contract` | ⑤守卫白名单+字母语义；⑥FN043/FN046空载荷missing含义（不得本地填补） |
| C2d-route5 RT041/042/011/065/071 | 5 | 守卫审计14项 consistent1/conflict2/M未定义1/白名单缺10 | ⑦RT042 V冲突裁决；⑧M语义定义；⑨10项POST白名单清单 |
| C5b-research4 FN077/078/082/083 | 4 | 封存不可改/串actor拒 `muse-p3a58-sensitive-isolated` | ⑩封存载荷形状 |
| C5b-lock4 FD054/055/056/058 | 4 | 错主拒/明文不回显/unchanged/冲突 | ⑪改锁载荷形状 |
| C5b-authcode2 FD088/089 | 2 | 过期/串actor/重放核销/expMin值域 | ⑫签发载荷形状+投递通道契约 |
| C5b-config5 FD264–268 | 5 | CAS冲突/越界/只读/范围倒置不落库 | ⑬配置内键契约+逐号形状diff |

合计 4+15+16+11+5+7+5+4+4+2+5 = 78，与 unlock78 登记一致，
与已销19号交集0。

## 裁决

1. **L层批准本地冻结**：78号契约草案面视为备齐，后续不再重复
   开发/审计契约形状；主工程定版到达后只做diff登记，
   diff为零的子组整组引用定版件逐号登记 contract 槽。
2. **M层13项为唯一契约阻塞清单**：任一项决定到达，只解锁对应
   子组的 contract 槽（仍须其余三条件齐备才送复裁，
   子集齐备不计证据齐备，四条件裁决口径不变）。
3. **禁止本地冒充**：草案/隔离ack/守卫审计均不得登记为
   contract provided；⑥⑦⑧⑨属语义裁决，本地不得以
   「与前端守卫不冲突」推定后端放行（consistent≠后端定版）。
4. 销账0。contract 槽解除后仍差 identity62/persistence74/
   real-write78 等外部槽，剩余307不变。

## 验证（新鲜实跑）

`node --test` authority-route-contract + 43-unlock-check +
ready101-unlock78-candidate 三文件：**43/43 pass**，含
「无证据78全candidate-frozen」「本地隔离/mock冒充整包拒」
「子集齐备不算证据齐备」原反例。未跑全量（非静默）。

未验：主工程定版13项、服务端身份、真实写回读、正式入口、
盘中、真机、飞书实发。
