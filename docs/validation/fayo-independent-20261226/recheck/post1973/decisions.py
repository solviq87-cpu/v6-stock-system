"""Keep the prior 50 recommendations immutable. Update only the 1973 incremental findings."""
import hashlib,sys,csv
from pathlib import Path
base=Path(sys.argv[1])/'rows.csv';target=Path(sys.argv[2])
assert hashlib.sha256(base.read_bytes()).hexdigest()=='a5c91cb4906e6f4d641bb7f19731cc48b21f448dc505d2281d3ffd8d5ed56e72'
old=list(csv.DictReader(base.open(newline='',encoding='utf-8-sig')))
assert len(old)==len({r['id']for r in old})==50 and sum(r['decision']=='建议通过'for r in old)==18
changes={
'13.a':('post1973/replay.json queueAfterCorrection 真实收盘触限上限460、17行和下限1739行，52行一价。新候选2216行均未知，已无一价误列可成交，缺排队证据的命中不进入成交率分母。','同窗核真实封板、排队先后和多信号去重。日总量不能认定具体委托成交。'),
'C18':('post1973/flows.json 3股新浪日表均晚收，000837净额与同源榜金额及比例分母吻合。估计资金映射早1ms仍就绪，缺来源或口径冲突时可留错误成交标记。C18-clock.diff 临时副本7/7。','修正提取层未来时点及冲突，补原资金和ETF各自窗口与首次接收，再按本人用途核原卡。'),
'EV15':('post1973/flows.json 3股各238条资金至14:57，分钟有r0比例、无r0金额，晚至12/27取得。market/head522f/news.json 原603906新闻晚79029ms，资金批未尝试。','按同股同窗公告原发与更正、新闻和首条资金实收对齐，保留晚到缺证。'),
'FN086':('post1973/flows.json 3股新浪日原行交东财专用parseFlow，均拒证券身份错配。market/public-context.json 原封板24和炸板15可读，原资金当时503。','取得原接口同日个股、板块资金及首次收件，核回读清旧。不同供应商不改标签。'),
'MD02':('post1973/replay.json originalRoster 302132单股导致12/2全名册5581、原报价身份5573、深市2905、后档深市2906均报INVALID_ROSTER。既有两份302132补丁加新增回归扩66/66。','修复原代码识别，核各来源及品种的单位、交易所、范围和禁用字段。'),
'MD07':('post1973/replay.json matchedEarlier 重放 terms/order.json、ages.json 一致。12/22原600519旧值落后426秒，正逆序均拒旧值覆盖，未来1ms、跨日均拒。','仅防旧包倒退。自然主备切换与回切仍在MD06、MD15单核。'),
'MD08':('post1973/replay.json votes 同秒原报价1组，别名仍1、冲突和过期0、10种隔离均符合；另加未报价302132会清掉600519原配对，原分母报无效。','修正302132名册拒绝，补实际供应链独立性。源站同值不能证明底稿独立。'),
'MD14':('post1973/replay.json 复放 cohort/lineage.json 同结果。12/2盘后补8全过期，重复002717对照只收7。另 market/inherited.json 12/21原失败页3页净补201。','按同名册自然十分钟轮核原失败页、回补、净新增、去重及发布时间。'),
'MD15':('post1973/replay.json 复放 terms/route.json 同结果。12/23名册5583股共7批，3批实发备用补回基础16749股次、即时5215股次，余4批本地拒发。','同一自然窗口核主备授权和独立性、原回包、恢复回切，未发批次不当失败。'),
'MD17':('post1973/replay.json 复放 terms/legal.json、samples.json 一致。官方非商业小样深市2906名册股本全对，沪市普通A名称2317、北市359。两个开源封装五日日线共上游。','限已核材料和本人非商业备选研究。未明示接口授权、持续额度、转载及实时报价保留。'),
'MD18':('post1973/replay.json 原302132行情身份拒绝。原80根日线价齐，基础补丁后修复回读仍0，叠加消费者补丁才读回80。market/panel.json 已核深市84日243905股日。','修正识别和历史消费路径，补其余交易所历史窗及当时名册，晚获数据不倒填。'),
'MD21':('post1973/units.json 科创原首笔带代码及时间。688001、688002原量122、197手，配同日分钟12200、19715股，后者差15股。三股12个累计窗仅每手100股满足取整幅度，金额全对。','仅首笔原量和分钟精度。原页无独立日期，按同股同窗绑定。688981晚1秒排除，不替代连续逐笔精确股数。')}
updated=[]
for r in old:
 k=r['id']
 if k not in changes:continue
 if k=='MD21':
  assert r['decision']=='保留'
  r['decision']='建议通过'
 r['evidence'],r['next']=changes[k]
 updated.append(r)
assert len(updated)==len(changes)==12 and sum(r['decision']=='建议通过' for r in old)==19
for name,rows in [('rows.csv',old),('changes.csv',updated)]:
 with (target/name).open('w',encoding='utf8',newline='') as f:
  w=csv.DictWriter(f,list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
