# 加速批-集成：next14 复核 + next15 批量挂载 + 静默监测（2026-12-20）

范围只 #1149 本地源，未推送/未合并/未部署、不介入 #1148，
零新增费用，工作台不写仓库。批量口径：新增验收 0、正式
销账 0、剩余 307 不变、签收 453/1229 新增 0。集成≠销账，
中央滚动批量裁决不串行阻塞。

## next14（并行集成线已建，本批复核不重复建批）

- 01:38 并行集成线已建 `mount.integrationNext14`（2 件：
  core-chain-unified-run 纯分类/汇总、q6-governance47-kit
  模板/组装/清单）并挂正式入口，取数类 runUnifiedCoreChain
  不挂载。本批复核专项与正式入口实跑 remaining 307 一致，
  未整取覆盖、未重复挂载。

## next15 批量挂载（3 件零消费非 source）

零消费口径：nova `muse-*.mjs` 在生产面（nova+server 的
.mjs/.js/.html）无其他文件引用；未授权 source-* 17 件只
登记不供数。新增 `muse-integration-next15-entry.mjs`，
正式入口 `mount.integrationNext15` 真接可调用：

- c36-viewport-selfmeasure：只挂真实浏览器自测面（宿主传
  真实 doc/win/storage）；无布局恒 `no-layout`，不以静态
  审计冒充双视口实测，C36 差真实页面落盘证据+中央裁决。
- market-43-acceptance：只挂 classify43 与离线假回包验收
  （network=offline-fake-only，不打真实源）；43 格机制
  可达≠实盘接通/新鲜度，差中央裁决与盘中真取数。
- unlock78-collection-drill：采集清单 78 号/296 槽（单次
  登录会话可顺采 142 槽，中央/后端侧 154 槽）+演练；
  演练标记证据全量填入仍 0 齐备，不产生送裁材料。
- 三件统一：拒绝/模拟信封经判定真源整批 undetermined，
  countsAsReal=false、signoffDelta=0、remaining=307，
  不自动发请求/不注入/不实发/不触发写路由。

## 验证（实跑）

- next14+next15 专项合跑 4/4 pass；两入口与 live-entry
  `node --check` 全过；架构门禁 13/13 pass。
- 正式入口实跑：integrationNext15 remaining 307、modules 3、
  unlock78=78、slots=296、loginSlots=142，C36 空跑
  no-layout，演练负例 complete=0；next14 remaining 307。
- 终扫：nova 模块 368 件，零消费非 source 新落 3 件
  （monday-sequence、q6-threshold9-derivation、
  research36-owner-leg-export）入下一批 next16 批量挂载，
  不追赶式单接。

## 静默监测：未达标，不冻结不推送

- 序列（CST）：01:37:39 本地 1764 文件、近 60 秒 23 /
  近 5 分钟 79；01:39:11 1780 文件、33 / 108；
  01:41:27 1810 文件（测试文件 579）、26 / 112。
- 20 路持续落盘，远未达「连续 5 分钟文件数与最新 mtime
  不变」静默门槛；S0–S5 候选清单任一后续落盘即作废，
  本批不按旧清单冻结、不推送。唯一推送者为集成冲突2，
  静默+全量全绿才单次串行推送 #1149 并读回 head/CI，
  fail/cancelled 不推，冲突保留各方有效成果不简单覆盖。
- 关键阻塞：非静默为唯一推送阻塞；销账阻塞仍为登录
  真值/后端样本/治理定版/盘中/真机/飞书真实通道，
  与集成并行不互等。未验：静默冻结清单、全量全绿、
  推送后 CI/mergeable、add/add 试合并、C36 真机双视口、
  行情43 盘中真取数。
