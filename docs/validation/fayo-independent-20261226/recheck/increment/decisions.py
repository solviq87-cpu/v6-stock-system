"""Only update the cited explanations for this revision. Preserve prior decisions and numbering."""
import csv,hashlib,sys,collections
from pathlib import Path
old=Path(sys.argv[1])/'rows.csv';out=Path(sys.argv[2])
assert hashlib.sha256(old.read_bytes()).hexdigest()=='85858a0d220359ed79bfbd1ec797b82c884816034b02f4984b2a2810c3555ac5'
base=list(csv.DictReader(old.open(newline='')))
changes={
'C18':('increment/recheck.json 897c 三股提前1ms、缺来源等各8个反例已拒绝。ETF同日3921组按齐件时钟映射，早1ms均拒绝。共享入口另有5类无效原时钟，三股改标15次均误示可标成交，临时修订全拒。','按原读取时间拒绝矛盾，核本人入口实际资金和ETF原窗、比例分母与首次收件。日额不替代大额资金或分时成交。'),
'FN082':('increment/boards-before.json、combined.json 实际入口目录曾503。受控首目录页未来1秒借后页收时，所选目录缺页、重码或变总数仍入日档。隔离两补丁留同日真时序并拒收异常。','修复分页时钟及所选类别完整性，补获准来源同批目录和成员原页，回读验证分类与历史边界。'),
'FN083':('increment/boards-before.json 受控24日，缺中间日显式保留，缺末日或错日错版不出。day-native.json 六指数84日15对收益可数，同刻成员未齐，原函数重叠和相关均未知。','补原成员在观察日已知的版本、同源行情及收到时钟，在原档案接口核重叠与相关。'),
'FN086':('increment/recheck.json 897c 仍拒将三股新浪日表当东财资金。day-native.json 原封板24、炸板15，8组缺行错日等负例均不出比例。原资金接口503。','取原端点同日个股和板块资金，记录截点前首次接收与完整目录并核回读。'),
'MD01':('increment/coverage.json 逐源复核126条登记、14项配置、40处代码与 terms/scope.csv。三条主行情配置均待核准，东财需核书面同意，新浪网页和腾讯入口未证明持续调用额度。','按本人实际启用动作逐源核接口取用、留存及免费额度，未核定候选不启用。'),
'MD02':('CLOCK-5404.md、root/aa52/roster.json 四组名册分母修复。increment/302132-observation.json 和 combined.json 897c 原历史、证券状态和观察入口仍拒302132。隔离识别后同股收54.10，空档继续为空。','修正研究入口的证券身份，区分市场覆盖与主板偏好，核各来源的单位、交易所及字段。'),
'MD06':('increment/coverage.json 12/22午后末次统计111批6634股次，主源6389未发、245不可用，备用6627在窗。仅有区间汇总，不能证连续3批均具备调序资格。','同一授权来源自然窗口保留逐批配对、源钟、先后顺序、接管和恢复。未发不作失败。'),
'MD08':('root/roster、root/aa52/roster.json 现名册添无价302132仍保留原配对覆盖1/2。post1973/replay.json 同秒原报价1组，别名不增票，冲突或过期0。','核实际启用来源底稿独立性及同股同刻有效票数。同值不证明独立。'),
'MD10':('increment/coverage.json 旧版腾讯历史3次501后30秒拒25，114186ms后试读200，后续再见501。现版调度模块与双进程实测哈希一致，活锁获保护，模拟429冷却后恢复。自然429与实际额度未证。','以实际许可核接口首发与共享预算，按已有自然退避记录核恢复，不主动撞限。'),
'MD21':('increment/recheck.json 897c 重读后逐字等同 post1973/units.json。688001、688002原首笔122、197手，分钟12200、19715股，差0、15股。三股12窗仅每手100股符合取整幅度。','仅首笔原量和分钟精度。逐笔页无独立日期，按同股同窗绑定。688981晚1秒排除，不推出逐笔精确股数。'),
'MD23':('increment/sse.json 六组沪市日换手与原展示全同，混用发行量两组错。capital.json 深市33组A+B混盘全错。bounds.json 原13股40次跨区间，18次仅条件兼容旧股本，22次未解释。','补异常股在报价日实际生效流通A股本、同口径原量及供应商分母，复算40次换手，后到资料单标。'),
'MD25':('increment/day-native.json 深市24只内部算术排名均符，仅6只可过原入口，制造业2040成员报文超限。link-before.json 次日成员可回填前日收益及资金，隔离补丁拒绝。','同日同版核成员、指数、封板及资金，纠正跨日展示。大组保留完整分母，不用不完整子集报全组排名。'),
'MD36':('increment/coverage.json 12/22午后390宽末屏6789相邻对，3843在5至10秒且源钟推进，157次重复，另4次乱序。market/intraday.json 仍有12850及12454ms超时。','分别核5秒目标、5至10秒实收、15秒即时，保留漏轮、成员轮转及实际延迟。不同截点不累加。'),
'REPORT02':('increment/coverage.json 对照126路线和主行情授权现状。sse.json 沪市三股两日三源价格全同，腾讯与搜狐5/6同手数。交易所原档支持日级对照，同值不保证独立。','报告分别列实际使用权、额度、时效和独立上游。按授权范围核同批多源实际质量。')}
ids=[r['id'] for r in base];assert len(ids)==len(set(ids))==50 and changes.keys()<=set(ids)
for x in base:
 if x['id'] in changes:x['evidence'],x['next']=changes[x['id']]
assert collections.Counter(r['decision'] for r in base)=={'建议通过':19,'保留':31}
for name in ('rows','changes'):
 with (out/(name+'.csv')).open('w',newline='')as f:
  w=csv.DictWriter(f,fieldnames=['id','decision','evidence','next'],lineterminator='\n');w.writeheader()
  w.writerows(x for x in base if name=='rows' or x['id'] in changes)
