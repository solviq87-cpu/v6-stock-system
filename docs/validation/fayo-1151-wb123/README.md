# WB123 历史字节校验

六个压缩文件均来自 #1150 原头 `9f6f551d2edbe969c4abb9b6bccaf0b40bdf9e65`，路径为 V6_BO/server.js、V6_BO/src/core/market-request-governor.js 、V6_BO/src/core/market-sector-stock-linkage.js 和 V6_BO/public/nova 下的 app.js、market.js、muse-live.js。解压后按原 WB123 逐项记录核对长度及 SHA256。当前候选使用工作树中的实际文件，历史校验不代替候选运行验收。

板块联动历史原件由 git show 9f6f551d2:V6_BO/src/core/market-sector-stock-linkage.js 经 gzip -n -9 压缩。7d2d86dad 增加成员观察日和日线准入检查。当前候选按 tests/fayo-same-day-board.test.js 检验同日正例、跨日、未来和拒绝准入反例。
