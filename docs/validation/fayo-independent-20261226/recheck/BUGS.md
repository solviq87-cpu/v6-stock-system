# #1151 主工程交接 · 首批独立反例

在 40186199c07e7bcc1f327a894e38e01da410d8e5 隔离重现，复核 7e33433a2a288a2c5bd107c3ca3faeec61bcb06c 的受影响文件，后端相关文件字节未变。UI 以 7e33433a 为准。以下为补丁建议，未修改任何候选文件。旧版检查不代表对新单一所有者范围的签收。只核模拟、研究和界面，不执行实际资金或通知操作。

|原号|V6_BO 下的入口与实测事实|正确预期、附带补丁及原始读数|
|---|---|---|
|ACT15 / STR06|src/core/paper-application-service.js 321、340–354。600009 历史 24.95 元为锚，隔离构造 24.951 元的 100 股手工推演，现金 100000→97499.90。跨日 DAY、显式过期、09:20 指示价和午休仍可记账。|拒绝非分报价和失效委托，不把指示价当撮合，保留合法推演和原账本幂等。business/patches/manual-fill.patch，business/raw/orders*.json。|
|STR08 / STR07 / SYS46|src/core/taskbook-real-verification-runtime.cjs 217、826、930。600000 的 12/24 输入改为 12/25 才可见，队列拒绝但因子仍算出值。109 日双协议的 23544 条标签只有 15696 个唯一目标，复算 436 个 RankIC，27 个符号类别、16 个健康状态改变。|因子沿用时点门，保留双协议原件，按相同信号、证券、期限和目标日去重，冲突退出。strategy/factor-time.patch、unique-targets.patch 与 verification.json 的 panelTime、learning。|
|SYS46 / STR02 / STR06|src/core/total-taskbook-closure-runtime.cjs 140、190。固定三交易日持有，000586、600884 于 12/24 买入、12/25 即卖。000858、601899 只持有两日。|无足够将来交易日时保留未平仓并按日估值，跌停顺延同理。strategy/hold-time.patch，verification.json 的 business。|
|STR01 / EV04|src/strategy/a-share-patterns.js 124 及 V6_WEB 同名镜像。000009 于 12/24 收 6.14，两个 29 分的量浮点运算后误判距离不足，整条缩量支撑信号漏选。600050 的 9/1 子谓词同类，量不足，最终仍不命中。|按原严格小于在精确边界比较。strategy/support-atr.patch，support.json。三源 680 根价格相同，13176 个窗口独立复算 668 个符合，补丁对照整条零差。|
|MD02 / MD18 / SYS04 / STR09 / 04.b|src/core/a-share-price-limit.js 32、public-stock-history.js 21 和 security-lifecycle-evidence.js 8。深交所名册 302132 中航成飞在创业板，12/25 前收 52.80 元、收 54.10，原代码板别未知且历史入口拒绝。|依真实身份核 20% 上下限 63.36 / 42.24 元。market/fixes/302132.diff 仅做已核单号最小修正，保留 302133 未知，不泛放整个号段。market/board-before.json 与 board-after.json。|
|UI03 / UI04|public/nova/tianshu.html 839、926、6341。390 宽下刷新按钮 165 像素，市场文字左缘 85 小于按钮左缘 134，失败文字右缘 349 大于按钮右缘 299。无上次成功仍显示年龄 0。|保留品牌和 44 像素控件，完整显示重试与未知，未成功时年龄未知。root/UI03-UI04.patch，root/new-before.json、new-after.json 共九宽。使用 PYTHONPATH 指向独立检出 V6_BO/scripts，python root/layout.py 新文件名，可在补丁前后重演。未触发推送。合入时按原流程同步缓存版本。|

在干净候选根目录对单个差异文件运行 git apply --check 仅验证可套用。各补丁可能影响原有发布指纹、缓存和回归清单，请主工程依原门禁复核。历史回测不得冒充前向表现。未登记 #168。
