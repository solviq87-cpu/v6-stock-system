# 红队高缺陷整改原反例复跑（2026-12-19晚，8路并行）
范围：候选页H1-H7、P2-A高3、P3-A高6、hub守卫、p2b-route弱ok。全部原反例复跑关闭并加永久回归，不换样例。
- H1/H2：K线行级/symbol串股整包identity_mismatch不绘不留；十四顶层/review/条目异股清行judged=0。
- H3-H7：核心链/flow代际双复查、401/换股清残留与归档/hash、lastKline清、跨日freshness降级、结果带代码日期标签。
- P2-A：零行ok-empty gate不开、count对账、旧日期/snapshot stale、roster存在/名称、裸行undetermined、载荷id/歧义拒绝。
- P3-A：view零done、未知后换键/改载荷拦截apply=1、同步守卫拒数组嵌套getter强转、子模块场景白名单、幂等仓actor作用域回读绑key、指纹canon防碰撞、ack绑目标、pending归unknown。
- 中央连带：候选页传sessionRole、64裁决传edit、closure mock ack回显目标、候选签名测试同步新签名、source-batch-failover接判定真源。
369口径不变：已接可达145+不可自主224=369，145仍partial封顶不转完整；签收453/1229新增0。残留：FD173/161/126无日期契约字段级新鲜度、ctx tradeDay须可信来源、pending注册表进程内、架构门禁待并行source模块接真源、真实回包/真机/盘中/飞书未验。未合并未部署。
