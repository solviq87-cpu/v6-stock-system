# 原48.b：只修独验参数入口，不重跑主组（静态准备）

原冻结 `9bfa4a7df4944f4e552829f50cd619dda2b8c9f9` 和原计划SHA `6f026c3d439ef20a163e3dc94906685376d60d39704f7694ccdb18cc332b1622` 已由root唯一执行。主JS退出0，原result 2,513,472字节、SHA `b17c9fa59f4313bfb67c94c2b3b020ddcfe4245bd0db9ec2edc266f1b3e4e8e2`。独验在参数guard抛ValueError：实际sys.argv为4项，旧代码错误要求5；进入任何独验行或比较前即停止。整组有效退出1、耗时1.015896900秒、源和输入未变；**原整组仍失败，不改写为通过**。

原receipt 2,171字节、SHA `104632fcc332053c3c92d4f18c4cc5e92d79df65d44062b9913587bf5452c584`。原independent.stderr.raw 823字节、SHA `eee2f1a94a5c7d67ff7e858cd3b45200e8668ab84517e23a0c8dc9040e20f291`。原主result、原计划、旧verify.py、launch.py、study.cjs、README、原stdout/stderr与receipt均不修改、不覆盖。

## 唯一代码更正

新增`verifier-v2.py`逐字复制旧verify.py，只改`len(sys.argv)!=5`为`!=4`。原数学公式、原门禁、全终点、严格谓词/迁移比较和绝对1e-10容差不变。没有重算或再次调用JS、原launcher、任何基线/六形态、价格标签、适配器、市场、账户或通知。

新`verify-only-launch.py`要求另行root+独审准确批准新planSHA/run-id/maximumGroups=1/实际冻结HEAD。它核对旧主result/失败receipt/失败stderr及旧plan、原manifest与全部输入size/SHA，确认旧primary=0/independent=1及源未变；仅把原主result**逐字复制**到新0700/O_EXCL目录供原读取合同使用，不改实际结果。独验修正版只读旧基线与旧标签，写新的independent/中文READOUT；新receipt明确verification-only与原source/result/失败身份。

这份静态准备尚未运行。不能因入口修正就预称独验通过；若新的真实数值/谓词差异出现，保差异失败，不改阈值、数据、预期或容差找绿。新独验成功也只认证既有主结果的限定算术/状态，不把原失败全组变成绿色，不认证OOS、因果、真实成交或正式优化；48.b仍未由本文验收。

## 新限定组资源与保全

唯一新Python独验子进程，原seccomp deny-network-connect+ENETUNREACH负控必须实际成功，失败不降级；CPU5秒/AS256MiB/墙钟15秒/单核nice10/core0/文件8MiB。无Node。文件0600、目录0700、O_EXCL、新run-id，自动重试0。原始输入、源码、旧plan和新工具前后核hash，原result副本与原件必须一致；任何差异使有效退出非零。完整stdout/stderr/newreceipt与原失败层次保存，退出后资源仅是该验证子进程树口径。

本次只增加新verifier、验证专用启动器、新计划和本文，不改原5文件或core/canonical，不上传/推送、不执行。准确源提交须冻结后由批准文件指定；复制原result仅为已有消费者契约适配，不是新样本/新研究或重跑。私有路径与批准正文不公开，后续出版只沿身份和派生摘要。
