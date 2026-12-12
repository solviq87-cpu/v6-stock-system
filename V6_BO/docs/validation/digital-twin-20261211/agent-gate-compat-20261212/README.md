# 原因子研究门禁测试兼容

原#1053准确b97主CI job150624469691的9个失败已逐stack核查，并在Node22.23.5、umask0022、只启lo的新user/net namespace中原样复现：原三个失败文件共29项，20过/9失败。保留原CI完整日志hash及本地原始命令/退出/stdout/stderr，不用后续结果覆盖旧失败。

根因是旧fixture沿用wx哨兵时代的目录/锁协议：5个failure-latch与1个preflight历史测试JSON.parse(readdir()[0])误读空内核guard；另1个preflight把broken追加到guard，未真正污染事件journal；2个recovery测试仍rename或期待遗留旧.factor-agent.lock。

只修三个原测试文件，不改产品代码。按event-序号-指纹.json选择真正原事件并核数量，保留guard inode/空字节和原事件字节。替换锁负控改为新guard格式仍合法的空0600文件替换inode，验证异步完成不能发事件，pending与被替换两文件均保留。真实child exit73之后保持guard inode，不手工删锁；恢复仅对账原pending，失败latch继续阻止派发，错误ack拒绝，只有精确ack才允许新尝试。旧wx锁仍由原产品门禁停用并保留，没有引入自动删除或按PID/mtime推断。

原失败锁存、精确ack、坏journal/来源拒绝、回退时钟拒绝、发布前替换检出、成熟/预算/预注册及原数据保全断言均保留。没有mode/umask门禁放宽。原30项未覆盖这些legacy文件，此次补原失败三个文件及相邻两因子研究文件，不跑15k或市场/五形态，不改变验收台账、正式策略、前端、生产或实际watch。

修后结果待记录。本地控制不代最终准确组合CI；回退只撤本三测试fixture/断言及文档，保留原红绿证据。
