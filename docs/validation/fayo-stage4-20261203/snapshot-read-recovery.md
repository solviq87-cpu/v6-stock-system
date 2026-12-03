# 原研究档案追加期间的有界读取恢复

这是L03/L05/O07的可恢复性增强，不把原完整性保护拒绝计作新漏洞。基线`2676e6a217e3b0a6caa5b22b56888846baa92374`；实际旧/新整机持续对照分别是51cea27f/d0281547，中间证据不可充最终整机签收。

原readVerifiedEvents在已核验文件身份、目录身份均稳定，但提交文件名单恰好严格追加扩展时，不能认证原读取前缀。现在仅该精确条件标记私有类型`WORKSPACE_SNAPSHOT_CHANGED`，按同一冻结asOf最多再完整重读两次，无sleep，不省任何原哈希、身份、序号、权限、时点或容量检查。减少/重排/目录替换、原文件变化、非法名、损坏/权限失败不进入恢复；追加的新记录若无效，下次完整验证立即失败。

稳定读取仍只开每个提交文件一次。`readEventReceipt.readCost`/原storageReview兼容增加attempts、completeBufferReads、completeBufferBytes；这些是实际完成buffer读取累计成本，原verifiedFiles/committedJsonBytes继续表示最后稳定物理视图。耗尽在原view工作器返回409、ok:false、固定中文error、code、retryable:true、attempts:3；其他422/403、原鉴权/代次复核不改。旧客户端的generic !ok仍拒绝该结果，不把未知当成功；没有自动改截止时点或恢复权威数据。

新15项反例在原源码8通过/7失败。修后两Node（22.16/最低22.6）预提交定向相邻各139通过/0失败/取消/跳过/TODO，包含实际原HTTP/worker成功、耗尽、旧读取客户端、坏链422、真实设备撤权中途403。稳定open数、第三次才稳定、耗尽、历史asOf不前移、假冒fs error码不重试、目录替换/坏链不重试均有独立见证。两次开发中新增测试错误（混用别的路由locked字段、误把多次lstat当重试）已按真实原合同修正，未改原断言或降低安全门禁。

准确提交的Node回执、原O07相同冻结100条合成链+并发scan/GET前后复测、原失败日志与保留的raw研究档案在`/workspace/fayo-resume-evidence/next/resource/recovery-{before,after}/`及对应replay目录，由外部checkpoint绑定精确SHA。版本/共享交接和最终全量由总管统一更新，本批不部署、不外发、不交易。

回退只还原这批程序，保留原私有链及后续合法新增记录。原guard/锁、完整性保护、15秒和四连板门禁不变。若最终核心SHA有实质变化，按最终源重新验证相关业务与资源。
