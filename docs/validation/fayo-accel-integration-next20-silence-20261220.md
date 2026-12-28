# 加速批-集成 next20 批量挂载+静默监测（2026-12-20）

只 #1149 本地源，未推送/未合并/未部署、不介入 #1148，工作台未写仓库。
销账 0、剩余 307 不变、签收 453/1229 新增 0。集成≠销账。

## 零消费扫描

nova 生产零消费非 source 10 件：9 件纯逻辑批量挂载；
`md17-sources4-drill` 反向 import 正式入口、挂载会循环，只登记不挂；
未授权 source-* 17 件只登记不供数。

## next20 批量挂载（9 件）

新增 `V6_BO/public/nova/muse-integration-next20-entry.mjs`，正式入口
`mount.integrationNext20` 真接：

- backend38-rest29-sample-pack（后端38余29样本包，29号）
- direct11-candidate7-provenance（candidate7出处，7号）
- feishu-hub-registration-drill（恒 synthetic，不冒充实发）
- governance83-decision-intake（治理83决定入闸）
- m13-amend-adaptation-gate（M13 amend适配门）
- rejected38-queue-prep（rejected38四队列备料，38号）
- research36-dual-arm-pairing（双臂配对）
- rt095-sync-kit（恒 locked，不擅自放开）
- unlock78-remain45-recheck（余45复核，45号）

拒绝/模拟信封整批 undetermined，countsAsReal=false/signoffDelta=0，
不自动发请求/不登录/不实发/不写后端。

## 验证实跑

- next19+next20 专项 2/2 pass（空供数 rejected38 all-frozen、
  candidate7 7号全未就绪、治理83入闸 writeoff0/remaining307、
  飞书演练 synthetic、RT095 locked、remain45 空证据不齐备）。
- 正式入口实跑：next20 remaining 307/modules 9，next19 未受影响。
- 架构门禁 13/13 pass。

## 静默监测：未达标，不冻结不推送

本地 1994 文件（测试 633），近5分钟改 83、近1分钟改 18，
20路持续落盘，远未达连续5分钟不变门槛。唯一推送者集成冲突2，
静默+全量全绿才单次串行攒批推送并读回 head/CI，fail/cancelled 不推。

关键阻塞：非静默为唯一推送阻塞；销账仍差登录真值/后端样本/
治理定版/盘中/真机/飞书真实通道，与集成并行不互等。
下一批终扫新落零消费件入 next21。
