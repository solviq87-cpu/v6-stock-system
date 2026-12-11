# 原24/65/66/70：fixed组复核与旧失败保留

本次唯一修复版实际完成：CPU真实因子计算期间，指定私有缓存临时文件fd出现人工fsync EIO；同一瞬间，原风险HTTP请求尚未结束。9个限定控制及7个时间重叠关系，已从保存结果独立用Python整数纳秒重算一致；复核不启动任何服务或故障。

旧baseline前置MODULE_NOT_FOUND及原12文件完整保留于16df，不是业务实验；3份旧工具原字节另有确定性gzip。新collector唯一业务代码变化为显式`.cjs`解析，不改变API、128×100工作量、40根合成缓存、risk1或资源预算。新plan/revision/receipt分别绑定身份，工具不覆盖原结果。

|实际观测|结果|
|---|---|
|CPU实算窗口|5620.635755毫秒|
|单次disk操作窗口|446.514099毫秒|
|risk请求至响应|561.471877毫秒|
|CPU开始至EIO|435.874731毫秒|
|risk响应晚于EIO|126.570197毫秒|
|whole child|6.980810秒|
|服务RSS采样最大值|221516KiB|
|退出后wait4最大RSS|221492KiB|

补充只读复核工具初版因diff头部标签名写错而AssertionError；原失败原因和旧工具gzip另存。修正仅对齐原diff标签，无服务、故障或业务重跑，原结果/receipt不改。

原磁盘API批次ok=true，但保存0、跳过1；旧缓存3305字节及SHA、inode和权限不变，目录仅保留原缓存，无临时残留。风险HTTP200/ok=true，canTrade=false、writesAccount=false，原risk准入计数增加1，结束时两条lane的租约归零。work.maxRisk原采样为0，不能据该离散观察宣称不存在风险worker，或外推真实并行峰值。

原1688源码与其中1684隔离副本代码身份绑定；原helper/core/test磁盘字节不改。服务完整stdout340字节、stderr230字节保私有原档，原helper16KiB尾部不是证据来源。私有目录与recovery在受限交接记录，未上传完整HTTP、token/账户或日志正文；私有Cloud原档尚非长期远端备份。

本组是合成输入方法验证：无真实市场/交易收益、零生产/真实通知账户/新增费用；没有市场极端波动、限流、资金缺失、洪峰、全部后台崩溃或全系统恢复同轮。原24/65/66/70整项均不签，SIGKILL只为关闭本fixture，不冒生产故障根因。

只读复核：

```bash
python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed.py --check fixed
python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed-review.py --check
# 私有原档存在时，可在两命令后加 --private-parent /原私有目录
```

后续若需要扩大复合覆盖，先在原条款登记尚缺的具体场景和现成入口；不重跑本已完成组，不将缺分钟数据作为合成故障研究的外部阻塞。
