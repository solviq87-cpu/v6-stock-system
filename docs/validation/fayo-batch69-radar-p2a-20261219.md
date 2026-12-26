# batch69 雷达21 + P2-A 158（2026-12-19）

十路并行只读核查（本批五线分工覆盖雷达21/P2-A158/推送方式）本地攒批、统一单次推送 #1149，未合并未部署不签收。

## 雷达21（16.a/16.b/20.a/21.a/21.b/22.b/23.a/25.a/RT041/RT042/R01/R02/R03/R10/R11/R13/R16/R19/R21/R23/EV15）
已修复（原反例复跑，muse-batch69-radar-p2a.test.mjs）：
- dispatchBinding 传 args 绕过全部逐项语义得 executed：有语义 handler 时 args 不再直达通用 handler，21条全堵。
- radarEvents：now 非有限/非正返回[]；at<=0 剔除；type trim+小写归一去重；去重键含 ruleVersion/window；同时刻 severity 冲突标 conflict；severity/window/ruleVersion 对象形不透传（标量或null）；未来事件排序置末不压新鲜；逐行 getter 异常隔离。
- core-chain 雷达组装洗白：statePayload/逐行模拟与拒绝检查，模拟行剔除；code 须字符串同股；id/severity/source 标量保留。
- pipeline 空雷达判 ok：无本股事件改 degraded（radar-missing），不进 candidate。
- 预览页无时点行盖 Date.now() 伪造 fresh：无 at/ts 或无 type 行剔除，不造 'radar'。
剩余：研究类逐项（16/20/21/22/23/25）样本来源/时点绑定、物理域、最小样本/置信、去重键仍为自报自证 partial；R01/R03/R10/R13/R16/R19/R21/R23/EV15 语义自证层未逐项加固；R02 嵌套 id/at 与信封 gate 契约冲突待主工程统一；离线雷达分钟末点年龄/日级未来15:00/远古bars连续性未修；RT041/RT042 期望与前端矩阵不一致待后端证据。真实盘中/飞书未验。

## P2-A FD-GET 158
映射（两线审计合计）：模块03 65条 免费直核4/行级部分6/核心链复算19/仅后端36；其余93条 免费可核6/核心链已有32/仅后端59（重叠口径见审计）。注册表158/158有类型与语义，缺口在消费与交叉核。
已修复：
- fieldView 数组标量（rows[].volume 等11条 FD024/025/159/160/155/156/157/080/081/082/083）逐值校验，空数组 missing，一异常整项 invalid。
- diag/state 规格补 method/route，恒定/枚举契约生效（FD007恒false、FD132恒1等）；diag 补 FD001 ok 入表；stateView dateKey 认 YYYYMMDD（FD134/136）。
- validateFieldSet 补：snapshotRetained⇒snapshotDay、freezeUnavailable 不判真实空、preN缺失⇒preRate null、day=snapshotDay、行 code 去重。
- poolBoard 路由池元字段透传 meta（reportedCount/boardFallback/note/冻结三件/snapshotDay/generatedAt/sealedN/preN/preRate/matches元字段），boardFallback=true 标签明示板块兜底非原生命中（FD179-249等24+条）。
剩余：36+59条仅后端真值、158条登录真实回包逐卡、quote子字段契约与免费源抽核接线（FD138/160/024/025/105/157/182/200/229须样本定键）、matches时效字段缺失、权限字母 M/V 语义（RT095）、FD046 flowWhy无消费者、fastMoves/lock-phone专用取数、count口径（FD014/015）待后端样本。

## 分开统计
专项全量 870/870（fail/cancelled 0）；实际功能 partial 内部加固，1229分布 full37/partial715/missing477不变；真实签收453/1229新增0；干净轮次0；已知登记缺陷12项。
API sol：888空返回+336=1,224 tokens。
可复用：radarEvents/dispatch语义门/fieldView数组校验/poolBoard meta 直接复用；研究类语义与仅后端字段归主工程。
