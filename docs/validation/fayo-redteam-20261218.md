# 红队对抗审查整改（对 64464f7 复攻后）
- 证伪确认（a08d5ce）：空载荷分发202/329假executed（163条handler已拒绝）、权限非fail-closed、写回读默认假verified、329=12类通用handler且177条双参结构不可达、行情串股融合/估算冒充原生/未来缓存、注册表空回包标已确认。64464f7已修权限/假executed/写回读/敏感。
- 本批整改：dispatchBinding按handler解包载荷字段（bars/code、a/b、current/next、request/response、role/action、stats/evidence），12类均可达，空载荷仍不假成功；预览分发可输入JSON载荷。
- 行情守卫：fuseQuotes串股拒绝+估算不冒充原生；cacheGet未来/空值拒绝+保留kind；calcSpeed串股/最新点过期拒绝；mainFundFlow串股拒绝+部分缺失降估算；orderBook负价/交叉盘拒绝+档位排序；radar未来事件不顶掉fresh；screenSources负延迟不加分；量比/换手负值缺失。
- takeover-01：pickFresher串股/未来/过期/负价拒绝；rankSources比率越界不排序；circuitStep熔断未冷却success不关闭；backoff/quota负值守卫；classifyState非数值unknown。
- 注册表：空回包/全缺失dataState=missing、部分缺失partial、NaN字段missing，不再标已确认正常。
- 测试：新增 muse-redteam-20261218.test.mjs 4项锁定反例；专项168/168。
- 仍不成立/待验证：329逐编号语义（仍12类通用判定，代码已明示未逐条验收）、takeover业务链路零调用方、真实回包逐卡、盘中、真机、写开启授权、正式签收归主工程。不得据此宣称C329全推进或正式交付。
