# 浅克隆中的原DTL证据核验：离线对象准备修复

原#1021/461完整CI的唯一失败发生在新`dtl-evidence-integrity.test.js`调用通知分层只读checker处。原日志decoded UTF8正文6531340字节、SHA256 `92a25e60a4355d2fd7527bea3ae5d067fef5779dd7741ebefcac874fbf504b93`私有保留；摘要15439总/15437通过/1失败/1跳过/0取消。本修复不将它改写成成功，不用后续结果替换其身份。

## 真实离线反例与结果

|阶段|Git/隔离条件|实际结果|
|---|---|---|
|原461|原kernel禁网下仅file传输HEAD，真正depth1，shallow单行461，无alternate，e10 commit缺失|原test退出1，116ms，同一notification-inherited-layers CalledProcessError；另存原Git缺对象stderr|
|新候选|另建98b统一后批depth1，仅覆盖7个候选文件并逐SHA记录；无checkout alternate，e10在原ODB前后都缺失|原证据test通过，16.518秒；私有pack一字节破坏拒绝/清理控制通过，0.803秒；2/2、无失败/跳过/取消|

修后原ODB所有文件SHA集合保持不变、rev-list仍1。完整工作库不参与checker对象读取：使用**空私有primary对象库＋唯一已验证private alternate**，退出清理。由此不是在完整仓库跑过便冒浅克隆成功。该回执是98b真实浅checkout加7个精确候选字节的本机证明，不冒候选尚未发生的远端完整CI。

原CI未保留helper内层Git stderr，不能仅靠CalledProcessError断言根因；本次真实浅克隆的e10缺失及相同失败位置提供了独立反例。原库成功/浅库失败并存，旧日志完整保留。

## 必要工程变化

原全量发现入口及80/452、一致性、零市场计算等断言全部保留。原网络过滤器仍先执行；只在它内部新增`tests/helpers/dtl-evidence-objects.py`准备本地证据对象，然后调用原canonical及原helpers。没有改workflow、fetch-depth、正式代码或原结果/回执。

已有7.9KiB integration-source.bundle只有旧206c头及三个先决commit，不能提供e10/后批历史。ci-smart补plan base的联网fetch也不能替代此禁网读取集合，故均未使用。

本包来自原461与98b统一canonical的实际**只读**Git访问trace：只接受固定show/rev-parse及无写入hash-object。构造每条commit:path需要的commit、路径tree和blob，显式ID交给pack-objects；不使用--revs、不遍历parents、不打整库或收集环境/运行账户/凭据。最终2103对象：30 commit、178 tree、1895 blob，包含原939全部必要对象，包8921514字节，SHA256 `3d1e9175d7cf5537118a8125c8eb11ff9d7ebf2dde885f84e202e1c3e348e28f`。新增范围来自compound等原源码身份核验，不是重跑其业务。

manifest另被准备器固定SHA256。准备时拒绝非正常文件/超限/改读，核pack正文hash、Git索引/对象集合，以及每个Git对象原生ID、类型和长度；无完整checkout回退、无网络补对象。16MiB pack/2MiB manifest是显式上限，不截断。此包只对已记录的读取集合自包含；未请求的树项/历史父对象可以缺失，不能称完整Git仓库或完整历史备份。

原测试源已改变准备方式，旧5a7回执中的测试源必须按其既有targetStageSourceCommit读取核hash。canonical只改这一历史绑定，没有重写旧manifest/hash/receipt。预备阶段确实先因旧“当前测试字节”绑定失败退出1；该错误仅工具回传转录，无单独raw文件，不冒首次即过。修后当前准备逻辑由本次新浅克隆实跑证明，不借旧测试绿灯。

## 保存与维护

[回执](shallow-git-evidence-receipt.json)绑定原CI身份、真实前后stdout/stderr、候选7文件SHA、包/对象数量和局限。前后输出是原Node spec文本，不冒TAP。原stdout/stderr和CI摘录用确定性gzip逐字节保存（含原尾空白），回执同时绑定压缩前后SHA；封装不代表新运行。原6.53MB完整decoded CI日志仍私有，仅其真实失败片段随Git保存。

再核此修复沿原测试发现：`node --test V6_BO/tests/dtl-evidence-integrity.test.js V6_BO/tests/dtl-evidence-objects.test.js`。不能只拿完整库的成功代新浅环境证明，也不为维护重复运行市场/策略/压力。

将来新增历史Git读取时，先固定其真实只读访问trace，再用已有`V6_BO/scripts/build-dtl-evidence-objects.py --trace <原trace> --output <全新目录>`明确扩展读集合，保留旧必要对象、更新manifest固定hash并独立验证。生成器只读Git；不同Git压缩字节可以不同，但已发布字节及所有对象身份必须精确验证。缺对象/校验失败直接失败，不放网、不skip、不改原实验源SHA。当前本批没有追dev、重算市场或操作生产。
