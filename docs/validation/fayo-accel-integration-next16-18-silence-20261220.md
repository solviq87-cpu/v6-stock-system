# 加速批-集成：next16 复核 + next18 批量挂载 + 静默监测（2026-12-20）

范围只 #1149 本地源，未推送/未合并/未部署、不介入 #1148，
零新增费用，工作台不写仓库。批量口径：新增验收 0、正式
销账 0、剩余 307 不变、签收 453/1229 新增 0。集成≠销账，
中央滚动批量裁决不串行阻塞。

## next16（并行集成线已建，本批复核不重复建批）

- 01:40 并行集成线已建 `mount.integrationNext16`（C22 六
  策略回测 1 件，只挂宿主喂入 bars 的本地面，正式阈值
  spec/后端 backtest 回包未到账不销账）；01:42 next17
  （周一序列+阈值9推导+research36自有腿 3 件）亦已挂。
  本批复核两批专项+正式入口实跑 remaining 307 一致，
  未整取覆盖、未重复挂载。307 统一备料运行器已由并行
  线挂 `mount.unified307Prep`（ready100+blocked207），
  card18-supply-batch 已被 real-cards-d 消费，均不重复接。

## next18 批量挂载（2 件零消费非 source）

零消费口径：nova `muse-*.mjs` 在生产面（nova+server 的
.mjs/.js/.html）无其他文件引用；未授权 source-* 17 件只
登记不供数。新增 `muse-integration-next18-entry.mjs`，
正式入口 `mount.integrationNext18` 真接可调用：

- md17-isolation-drill：只挂离线合成演练+启用/演练清单+
  历史行处置选项（只列不执行）；演练恒
  `synthetic-offline-drill`/`offline-drill-passed-not-enabled`，
  不冒充盘后实测，真实启用须中央裁决+启用批次盘后实跑。
- report4-original-archive：REPORT03/04/08/11 原始归档
  组装；空供数四行恒 external-missing，槽齐≠候选，须
  复算+生产者同链三齐才到 evidence-complete-pending-
  central；08 仅挡 REPORT01 不并入 307。
- 两件统一：拒绝/模拟信封经判定真源整批 undetermined，
  countsAsReal=false、signoffDelta=0、remaining=307，
  不自动发请求/不登录/不实发/不触发写路由。

## 验证（实跑）

- next16+next17+next18 专项合跑 3/3 pass；next18 与
  live-entry `node --check` 全过。
- 正式入口实跑：integrationNext16/17/18 remaining 307、
  modules 1/3/2，unified307Prep coverage ready100+
  blocked207、overlap 空，next18 report4 空跑四行
  external-missing。
- 架构门禁 11/13：2 红为并行新落模块
  checkpoint9-backend-sample-pack 未接判定真源、
  page-replay10-producer 死 import，非本批引入、其线
  活跃编辑中，登记待其线修复，不抢改不放宽。
- 终扫：nova 模块 383 件，零消费非 source 新落 5 件
  （307-candidate-dispatch、checkpoint9、m13-decision-
  intake、page-replay10、research36-batch-assembly）
  入下一批 next19 批量挂载（2 件门禁红须先接真源），
  不追赶式单接。

## 静默监测：未达标，不冻结不推送

- 序列（CST）：01:44:11 本地 1835 文件（测试 585）、
  近 60 秒 23 / 近 5 分钟 117；01:48:08 1872 文件
  （测试 596）、31 / 85，最新落盘 01:48:08。
- 20 路持续落盘，远未达「连续 5 分钟文件数与最新
  mtime 不变」静默门槛；候选清单任一后续落盘即作废，
  本批不按旧清单冻结、不推送。唯一推送者为集成冲突2，
  静默+全量全绿才单次串行推送 #1149 并读回 head/CI，
  fail/cancelled 不推，冲突保留各方有效成果不简单覆盖，
  公共底层文件唯一 owner、其余按接口契约并行。
- 关键阻塞：非静默为唯一推送阻塞；销账阻塞仍为登录
  真值/后端样本/治理定版/盘中/真机/飞书真实通道，
  与集成并行不互等。未验：静默冻结清单、全量全绿、
  推送后 CI/mergeable、add/add 试合并、MD17 真实启用
  盘后实跑、report4 原始归档到账复算。
