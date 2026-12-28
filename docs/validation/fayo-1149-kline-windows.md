# #1149 日线继承及 Windows 候选交付

2026-12-21，归入 MD11、MD14、SYS32、SYS34。仅核对候选环境。生产网关只读磁盘查询失败，生产覆盖未知。不得将下列数量抄成线上库存。

## 12 月 22 日冻结页面更新

两个入口的日、周、月、年按原日线聚合。5、15、30、60 分钟共用服务端 /api/kline 的 period=minute 和已收盘 day，分交易时段、来源、粒度及收件时刻聚合。仅完整区间展示，不补午休或缺档。腾讯收盘原价用于核对新浪五分钟回包，不能与前复权日线混算。[单股双端回放](fayo-1149-frozen-minutes.json)只证明该交易日。进程缓存下接既有 minutes-v1 私有归档。仅保存按需获取的同来源、同一收件时点且完整的 240 根一分钟或 48 根五分钟原档，15、30、60 分钟不重复落盘。独立回放原档不等于生产持久库。

* 路径为 KLINE_CACHE/minutes-v1/YYYY-MM-DD/stock-六位代码-5m.json.gz（或 1m），同目录 links-六位代码.json.gz 为索引。压缩 JSON 带 SHA-256。KLINE_CACHE 默认是应用的 .kline_cache，升级前停写并整体备份，连同收盘参照档一起保留。新实例使用原 V6_KLINE_CACHE_DIR 和 V6_LOCAL_BREADTH_DIR，按单写者方式切换，回滚时恢复原版本及备份。不得只复制索引或股票分片。
* 行情根目录需私有（0700）。未满足时不写入，接口 archiveStatus 为 memory-only。stored 表示完成保存，restored 表示从磁盘读取。损坏、争议或新浪缺独立参照时不返回旧图，不覆盖原件。保留原始收件时间，不将恢复视为实时行情。
* [两进程验证](fayo-1149-minute-restart.json)在隔离临时目录执行，非生产容量统计。Codex 环境销毁仍会丢失未另存的文件。

## 12 月 21 日数据位置及边界

* 原服务 server.js 的 KLINE_CACHE 默认在 server.js 同级 .kline_cache，每股六位代码.json，含 rows、src、adjust、receivedAt、单位。S.klines 是进程内缓存，按 30 分钟清扫。持仓与相似股改走原 klineRows，取消各自的 30 根短窗回写。直接启动 Node 可指定绝对路径 V6_KLINE_CACHE_DIR，须已存在且位于应用目录外。未挂载时不得回落创建空库。部署前应核实目标卷和目录权限，并仅允许一个写入实例。
* 初始预览目录为空。/workspace/live/tx-paging 的腾讯前复权日线已离线复制到 /workspace/candidate/history/.kline_cache。31 只，每只 101 根，2026-07-24 至 12-21，共 3,131 根，JSON 正文 755,690 字节。/workspace/live/tx 中 27 份与其完全相同，不重复计。原始文件未提交。Codex 内换程序目录与销毁环境是两个情形，销毁前须另存离线副本。
* /workspace/history/data.db 是此前独立研究的 DuckDB 文件，1,001,402,368 字节。只读 bars 表有 5,495 个证券标识、14,496,343 行，2010-01-04 至 2026-09-24，adjustflag 为 3。未挂入产品，未确认产品使用许可及逐时点可用性，不能替代本次日线或回测成交依据。
* server.js 的 /api/kline 对日、月、年和分时提供服务。/ 和 /m 都打开 public/nova/tianshu.html，实盘视图按股取服务端日线并在端上处理显示周期。detailBars 合并同股并发和复用本地历史，旧页可复用缓存。src/research/drawer-minutes.js 按股、日期合并分时请求，成功缓存 15 分钟，空值或失败短缓存 30 秒。分时不等于多档历史。
* public/nova/muse-multitimeframe-kline.mjs 的新浪原生 5、15、30、60 分钟及日、周、月七档属于辅助链，复权未核验。muse-core-chain.mjs 可接现成数据或按股注入取数。muse-live.html、muse-candidate.html 实例化的 KlineCache 未注入持久化仓，默认 memory-only，每股每档上限 1023 根。不能据组件存在宣称七档全市场落盘或多终端统一去重。未启用手机全库下载。
* klineBackfill 依赖原证券名册和交易日，按缺票及过期文件分批受控补取。src/strategy/history-backfill-budget.js 默认单批 60、日上限 6000 次尝试，限频退避。并非无限历史全量同步，不能保证内部断档或所有周期均已修复。独立 V6_CLOSE_HISTORY_DIR 供历史批次使用，V6_RESEARCH_CACHE_DIR 默认 data/research-kline-cache，为研究快照，不能互相覆盖。

## 离线继承

先暂停目标写入，保留旧目录及备份。解压日线包并在解压根目录核验 sha256sum -c SHA256SUMS.txt。在 V6_BO 或已安装 app 下运行，SOURCE 指向解压后的 daily，TARGET 为已创建的私有空目录或现有受控日线目录。两个参数均用绝对路径。默认只检查，确认来源、授权与报告后才执行写入。

```sh
node scripts/inherit-daily-cache.js "$SOURCE" "$TARGET"
node scripts/inherit-daily-cache.js "$SOURCE" "$TARGET" --apply
node scripts/inherit-daily-cache.js "$SOURCE" "$TARGET"
```

只接受原服务支持的前复权日线及可信时间、股票身份、已完成日线。相同文件跳过，不同、损坏、符号链接及异常文件不覆盖。发布依赖目标卷支持硬链接。存在冲突或拒绝时退出非零，已成功复制的文件保留，核对冲突后可重跑。原接收时间始终保留，不把文件复制时间当作行情时间。对独立空目标可通过切回原路径回退，禁止覆写新增数据。直接部署时让 V6_KLINE_CACHE_DIR 指向 TARGET。Windows 托管启动使用自己的环境白名单，请保留 WSL 原安装目录，默认目标为 ~/.tian-shu-local/app/.kline_cache。不要把历史数据写到安装器 runtime 或手机。下载入口与账号关联，不把数据发布为公开资源。

[原服务回执](fayo-1149-cache-inheritance.json)由 python scripts/verify-cache-inheritance.py SOURCE 在当日定稿后生成。两份独立程序目录，同一构建，两次冷启动各 31 次磁盘和 31 次内存回读，逐根对日期及开高低收，供应商取数 0 次。过期后不得调整数据日期重现，须使用当时环境或新的当日已定稿样本。另用 tests/windows-host-safe-update.test.js 在 Linux 实际切换测试程序并触发失败回退，验证隔离缓存原样保留。未验证 Windows 真机跨版本升级。

## Windows 交付范围

* 复用 .github/workflows/v6-windows-oneclick.yml、deploy/windows-installer/TianShuV6.iss 及 deploy/windows-host。基线 f3832349 的 [Windows 任务](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/50782264505)通过原生 Inno Setup 编译、真实静默安装、校验、卸载及控制器探测。安装器仍显示旧名天枢智策 V6，版本字段 2026.11.16，不作为候选源码身份，请核对包内 source.json。SHA256 校验不等同代码签名。
* Windows x64 兼容环境按用户安装。TianShu-FirstRun.ps1 检查 WSL2、Ubuntu 和 Node，首次准备可能需管理员授权、网络及重启。TianShu-Install.ps1 创建 TianShu V6 - Local Server.lnk，目标为控制面板。首次向导成功后打开 http://127.0.0.1:8787/ 。后续可启动服务器、打开应用或选登录自启。用户设备双击直达、手机连通和无 WSL 冷机全流程未验收。若已有统一服务器，无须再开第二台行情采集主机。
* 控制面板只检查更新。safe-updater.js 固定跟踪 dev，校验 SHA、CI、备份及私有文件，应用需另行显式操作，敏感变更需绑定确认。本候选不通过该通道更新。不得以重复运行安装器代替已安装 WSL 实例升级，不得为此合并分支。
