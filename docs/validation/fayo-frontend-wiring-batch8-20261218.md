# 绯曜FAYO 独立前端接线 · 第八批收口交接（#168）
- 同一独立分支 feat/muse-frontend-wiring-20261218、草稿 PR #1149；不合并 dev、不切生产、不发通知、不改共享底层、不改主工程活跃文件。不宣称最终定稿，待用户与主工程复测。
- 集成检查：#1148 18:33 联检反馈（head 07f8f35，正式签收 431/1229 主工程签收不重复）。本批逐项整改：
  1. C06/FN013–014：K线守卫改用 client.js 真实契约 begin(key)/current(key,token)/finish(key,token)/reset()，同一展示位 key='kline'，校验代码与周期，finally 清理，输入变化清空旧图表，估算额标识保留（字段表原样）。删除 isCurrent/invalidate 误用（此前主图停“加载中…”根因）。
  2. 390 横溢 193px：全局 box-sizing、控件 max-width:100%/min-width:0、canvas max-width、section min-width:0+overflow-wrap:anywhere、横滚容器 max-width:100%/min-width:0。待主工程 390 复测确认。
  3. C03 池映射：系统精选=dashboard.rows 回退 pool、量化发现=quant-picks、形态前沿=ztPre、全部命中=v6/matches、涨停图谱=review()+ztReviewPoolMeta.tradeDate；ztPre/review 路由契约未同步前不调用错误路由，缺档/锁定/真实空池三态分列不当空池。
- 回归：本地无浏览器/jsdom，未做真实浏览器点击；以专项测试+静态路径审计替代并如实标注：12 区 58 元素 19 处理器齐全、预览脚本语法检查通过、40卡外壳/22池/三股会话防串/写卡二次确认界面由测试覆盖。真实点击（桌面+390、三股连切）待主工程联检环境与用户复测，未走通项不冒充。
- 专项测试：node --test 八个 muse-wiring 测试文件 → 39/39 通过。未跑全量（归主工程）。
- API 消耗：gpt-5.6-sol 1 次 1,328 tokens（输入 156/输出 1,172），审查后收录；未用 terra/luna。
- 八批汇总：1通用引擎 2注册表(40卡/105路由/268字段) 3二十二卡只读接线 4四十卡外壳+22池证据+双端 5集成对齐+个股+Radar/复盘/持仓 6复盘板块龙头+搜索联动+学习 7写卡执行器(预览禁写) 8收口整改。
- 待后台/主工程：ztPre/review 池路由契约、剩余待确认路由字段契约、模拟盘只读契约、十四条件/36规则逐项契约、集成时开启 writeEnabled 实测写闭环、390与真实点击复测、全量回归与正式签收。本批不宣称单卡正式签收。
