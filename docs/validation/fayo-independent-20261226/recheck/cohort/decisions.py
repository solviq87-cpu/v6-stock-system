"""Overlay five findings while keeping the prior 50 market rows available as a separate file."""
import sys,hashlib,csv
from pathlib import Path
source=Path(sys.argv[1])/'rows.csv'
target=Path(sys.argv[2])
assert hashlib.sha256(source.read_bytes()).hexdigest()=='e9c32780f1e0c6b8553be645f0ee860391133cf8ecb7ab2fb2c1d227384259a0'
prior=list(csv.DictReader(source.open(newline='',encoding='utf-8-sig')))
assert len(prior)==len({v['id']for v in prior})==50 and sum(v['decision']=='建议通过' for v in prior)==17
extra={
'04.a':('保留','cohort/batch.json、lineage.json 12/2名册5581，腾讯同批5573预筛552、实评0。盘后补8全过期。仅深市12/3可用前晚原名册2905逐号对上，market/daily.csv 84日属晚获。','按原范围补各日开盘前可知的有效名册、对应行情和原扫描回执。'),
'04.b':('保留','cohort/lineage.json 12/2三所原名册含新股688845和已披露退出日的688121，历史身份显示仍漏302132。study.json 深市18日52297股日，退市股002717占8个停牌股日，新增2股。','修复302132追溯识别，补其余窗口和交易所当日已知的新退股、停复牌与特殊状态。'),
'MD14':('保留','cohort/lineage.json、batch.json 原缺8股在盘后2662毫秒补全，全过期。重复002717对照仅补7。另 market/inherited.json 原12/21失败页7、24、44合计净补201。','自然十分钟同名册一轮核原失败页、回补、净新增、去重和发布时间，两批不相加。'),
'STR09':('建议通过','cohort/lineage.json priorSZ 原函数按12/2晚已知深市名册在12/3开盘纳入2905股，全号对上且保留停牌000877、后来退市002717。study.json 后17日49385股日含29停牌、10已退市，未成交无费用测算。','限该时点研究母体保留。严格主数据覆盖、每日全市场重演和实绩分列。'),
'SYS04':('保留','cohort/study.json 12/2晚5条深市停复牌披露对上次日2停3非停。000698在12/3撤ST，000877在12/4实施ST。market/panel.json 84日实证分列。原追溯识别仍漏302132。','补其他时段和交易所首次可知、生效及终止日，修复302132，按当时信号核身份。')}
updates=[]
for r in prior:
 if r['id']in extra:
  if r['id']=='STR09':assert r['decision']=='保留'
  r['decision'],r['evidence'],r['next']=extra[r['id']]
  updates.append(r)
assert len(updates)==5 and sum(v['decision']=='建议通过'for v in prior)==18
for f,data in [('rows.csv',prior),('changes.csv',updates)]:
 with (target/f).open('w',encoding='utf8',newline='') as fp:
  w=csv.DictWriter(fp,list(data[0]),lineterminator='\n');w.writeheader();w.writerows(data)
