# 原 #168 收口续接 · 2026-12-24 北京时间

#1149 独立候选以此补充替换此前进度数字。949 正式、44 候选、123 集成、63 开发、8 盘中、42 外阻，合计 1229。无新增签收。原签收授权以最新指令为准，禁止自主签收、合并、部署、外发、实盘及新增费用。未引入 #1150 代码。按提交逆序回退，起点 c0ee8a98。核对导出包请用 verify-1149-export.py 加完整 SHA。

- 本次生成的 closure-actions.csv 逐号复用统一台账，列明可执行性、条件、来源和版本。它包含所有未签收行，不额外计数。REPORT13 的同提交核对已完成，转候选。FD007 复用两角色三场景逐值证明，只复核诊断布尔字段。RT015 在 12 月 23 日原件找到 13 条有效页面记录，390 断线后 4987 毫秒恢复。权限证据独立保存，提名不等于准入。三项提请复核，未签收。
- 2531f20f 校验计划回执状态、价格及报价时间，FD017 转待集成，仍缺原始私密投递。59425412 保留三入口合并后东财 502 的实际失败回执，未计成功。RT082 仍缺连续 20 个匹配期。3939b45f 保存升级、原型与 CI 原件，#1146 原型与共享内页前 476513 字节匹配，尾部多 680 字节外链处理。不能声明整页相同。
- c49af2f8 研究形态数值边界修复。verify-1149-wick-boundaries.py 按原 600000 档案做独立有理数核对，114 个截点两谓词共 228 次相符。保留旧 39 条差异记录，未重新做收益统计。相关测试组 34 通过，原镜像门禁两项失败，feed-quality.js 和 historical-session.js 为 #1150 已动范围，未互相覆盖。浏览器分析另 13 项通过，改动的形态镜像一致。
- 162d864b 修复折叠菜单焦点。verify-1149-cold-navigation.py 在新目录首开，实点两角色各 12 页，隐藏焦点从 71 和 41 处降到 0。未按逐字段全绿计。
- MD18 仅回放原档，未重新下载。复用 prepare-scan-history.js 的 inspect=codes，12 月 22 日 eligible 模式按 close22/ths、auction152、frozen189 顺序读。verify-two-scan-routes.py 在 3939b45f 的独立实例运行，FAYO_DATA_ROOT=/workspace/live/close22，FAYO_OBSERVATIONS 指向该目录下 observations，V6_CLOSE_HISTORY_DIR 为前述三个绝对目录。自然时钟不能发布旧日结果，仅服务器回放时页面时间不符。隔离服务器通过 verify_momentum200.replay_at 及两页通过 page.clock.install 均从 12 月 22 日 22:50 北京时间起计。原始报价不改。两端各 11 页评分、7 页命中，摘要一致。剩余 334 只代码见 history199 原件，另 1 只隔离。prior189 的 2127 份原档摘要和 12 月 23 日实际守候读取一致。
- 接续先按 closure-actions.csv 中可自主实施和可先做部分验证两组处理。原件按任务编号反查，受历史窗口限制的结论保留未知。不得将辅助证据当作整项通过。

## MD18 次日实收增量

fayo-1149-history200.json 只补本地新增 6 份。原 334 只与 12 月 23 日 pm/.kline_cache 按代码、来源和截止日交集，原 prepare-scan-history.js 用仅本地的 fetchKlineThs 输入，completedHistory 及 reportedCloseMatches、evaluate 验证后，在原 backfill.lock 下排他写入 increment22b。逐件回读与原始 JSON 内容相同。原 frozen189 未动，回退指向该目录。未下载。

buildCloseScan 在 close22/ths、auction152、increment22b 上按 12 月 22 日重算，带原始收件时间。新批 2658 行可判定、502 评分、330 命中，换手输入 1656。此批未重复双端逐行验证，不与原双端批次拼接。余 328 只当日量额均正，原快照均缺上市日期，不能据此排除历史停牌或上市前区间。1 只冲突单列。

## C03 断网与回读 201–202

6cee552b 把四池重算交给正式读取的交易日、会话与批次校验。重算走 POST，不取归档捷径。verify-1149-recompute-replay.py 在 1440、390 两宽保留量化同批、竞价缺证据的结果。三组测试首轮 139 通过，1 项隔离用例漏载 marketSweepFocus，补实际函数后该项单独通过。

verify-upgrade-replay.py --preopen-replay 核 6a327f11、6cee552b 相邻包，见 upgrade201。6cee552b 覆盖检查因安装限流失败，未作为完整 CI 通过。运行包未含后续断网改动。

后续断网及权威读取失败作废未完成请求，恢复后先读取最新状态，不补发重算。127 项相关测试通过。FAYO_DATA_ROOT 指向含原始 opening140 及 roster 的目录，verify-1149-pool-offline.py 指定新输出路径可重现双宽断网与重连。offline202 记录无响应替换的浏览器结果，原行情为历史快照，不是实盘、真机或盘中签收。

## REPORT03、REPORT04、STATE06 单轮 203–207

0d0b8fb6 逐卡清单提交复核。40 行逐条核过原要求与 558 条历史页面文本，18 张没有独立 GET 字段契约。仅清单候选，字段和卡片状态不随之升级。

matrix207 取 600884 和 history199 同一归档。初轮 52/217，载入同日独立雷达日志后 53/217。旧回放各子线程从零开始，页面安装时间也晚于服务启动，局部校验拒绝被误报网络失败。服务及线程共用起点后 56/225，页面也使用相同时间基准后 58/225。原 60/228 另保留在 close-increment，不拼接。核对 68 个接口、297 个字段位置，10 个接口未读成，72 处未严格符合。无外发、实盘或真机认证。来源时点和 15 秒时效均未改。18 项卡片审计测试通过。

复现从 V6_BO/scripts 运行 verify-1149-core-close.py 加新输出路径。使用 MD18 的原三目录和 close22 参数。仅此历史样本设置 FAYO_MATRIX_REPLAY_AT=2026-12-22T22:50:00+08:00、V6_LOCAL_PAPER_REPORT_ONCE=1、FAYO_CLOSE_RADAR_DIR 指向 saved140/public-evidence/signal-evidence/2026-12-22。不刷新新闻。运行包 6cee552b 之后的修改不在该包。43345ace 和 0d0b8fb6 的 select 与 commit-status-coverage 均受 GitHub 安装限流影响，未计通过。

## SYS16 / STR08 208

V6_BO 下 node scripts/verify-1149-archive-mix.cjs 加 saved140/public-evidence 的绝对目录。只读 2026-12-22 原档，新闻 486 条、000560 一条、最后一批归档前 483 条，17 股雷达 694 条，另按信号 ID 读回与全档原条目逐值核对。5efcf515 前后同机各一轮预热、五轮交替查询的原件摘要在 mix208，五类结果逐字节一致。仅复用一次查询中已验的事件键和内容分组，不跨批、跨时点缓存。41 项定向测试通过。新闻全档中位 71.96→66.70ms，个股 68.46→78.42ms，未改的雷达全档 254.31→339.4ms，波动大，不认定整体提速。未补 22:50 新闻覆盖，未确认实时四指数。
