# 原47.g/h短TMPDIR变体：导航被拒，展示仍未验收

本变体另获root与独立审阅者准确SHA批准，只执行固定reviewed-short-tmp-once-47gh一次。原reviewed-once-47gh的Socket path too long失败与原14件准备资产均保持；两个分别预注册、静审、授权的工程身份不冒自动重试，也不合计成显示或市场样本。

实际随机短TMPDIR为17字节、0700、当前用户所有。Chromium成功启动且建立page/context，原路径长度阻塞已越过；但page.goto打开一次性本地人工测试HTML时返回 **net::ERR_BLOCKED_BY_ADMINISTRATOR**。这是当前file导航被管理员策略拒绝的具体路径阻塞，不断言所有展示路径不可行。尚未导入或调用原renderer，outcome=null；预注册4个显示控制完成0，截图0，外层exit1、未超时、自动重试0，**47.g/h仍未验收**。

没有修改浏览器管理策略、原内核断网、浏览器参数、fixture或expected。page请求记录仅本地HTML、无未允许URL；页面未加载，空pageErrors不算保护/展示控制通过。原3源前后相等、fixture摘要相同。原receipt的wholeChildSeconds=1.812185751987272包含执行与退出后取证，不是纯渲染耗时；Linux wait4为maxRSS186488KiB、user1.109982秒/system0.642776秒，不是并发RSS总和或主机峰值。emptyRootRemoved=false如实保留，未递归删除非空短根目录。

完整原stdout/stderr、result、receipt、新批准和short-tmp-binding保持私有原字节。原receipt SHA为10633e0d8a11cd2d04203feec6559bc19546044a321acac59ae03c9bf4e79fce；公开summary/去command回执/去私有目录binding有独立SHA，不冒原件。私有tar每成员字节/SHA及完整读回一致，未上传、未跨机恢复；详情见short-tmp-failure-publication.json。批准内容/私有批准路径/完整命令及临时随机路径不公开。

不再继续本地browser变体、放网或改策略尝试。可将同一人工fixture及既有renderer验证需求交原CI/D消费者接续，不新建UI或专门平台。此次没有引擎/市场/策略/收益计算，没有账户、通知、生产或新增费用；public源码、CSS、权限、正式策略和原80表均未改。
