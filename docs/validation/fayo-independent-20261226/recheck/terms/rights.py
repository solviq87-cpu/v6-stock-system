"""Build per-route review from the held route registry, declarations and audit receipts."""
import csv,json,sys,hashlib,collections
from pathlib import Path
repo=Path(sys.argv[1]).resolve();market=Path(sys.argv[2]).resolve()
here=Path(__file__).parent.resolve();dest=Path(sys.argv[3]).resolve()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
data=lambda p:json.loads(p.read_bytes())
def table(p):
 with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
old=data(market/'catalog.json')
registry=repo/'V6_BO/config/data-source-registry-2026.json'
config=repo/'V6_BO/config/data-source-catalog.json'
ledger=repo/'docs/validation/fayo-168-20261217/source-review.csv'
for f,key in [(config,'configSHA256'),(registry,'registrySHA256'),(ledger,'ledgerSHA256')]:assert sha(f)==old[key]
source={r['id']:r for r in data(registry)['sources']}
catalog={r['id']:r for r in data(config)['sources']}
usage={r['id']:r for r in table(market/'catalog.csv')}
original=list(csv.reader(ledger.open(encoding='utf-8-sig',newline='')))[1:]
assert len(usage)==len(source)==len(original)==126 and set(usage)==set(source)
assert len(catalog)==14
for x in original:
 s=source[x[0]]
 assert [s[k] for k in ['market','dataClass','upstreamGroup','access','evidenceUrl']]==[x[i] for i in [1,2,3,4,9]]
for p,h in old['hashes'].items():assert sha(repo/p)==h
contracts=data(here/'contract.json')
for path,h in contracts['hashes'].items():assert sha(repo/'V6_BO/src/core'/path)==h
legal=data(here/'legal.json')
keys={s['name'] for s in legal['heldOfficial']+legal['additional']}
actual={'tencent':'12/22 同秒收件 +4373ms，12/25 重点回包；见 order、route。','sina':'12/22 同秒收件 +4753ms，网站报价说明不构成接口时限。','eastmoney':'12/22 该股重定向拒绝，12/25 窗口见 route。','ifind':'本地四字段预留4单元，限当月，未确认厂商额度。','baostock':'原日线和分钟不可用。12/12 未登录成功。','itick':'报价适配含15秒判别，未凭证实测。','szse-fund':'实际两月917条，非实时。'}
sample={'akshare-em-daily':'sdk daily','efinance':'sdk daily','akshare-em-minute':'sdk minute','akshare-sina-minute':'sdk minute','efinance-fund':'sdk fund','easyquotation-sina':'sdk quote','cninfo':'sdk announcement','baostock':'sdk unavailable','szse-fund':'official fund'}
def terms(s):
 g=s['upstreamGroup'];i=s['id'];k=s['access'];x=s['dataClass']
 if i=='choice':return '产品合同另核','东财网站条款不能代替独立产品授权。',''
 if k=='credentials-required':return '凭证或套餐','未启用，须按产品合同核字段、额度及时效。',''
 if k=='client-required':return '本地客户端','未启用，须核客户端使用权。',''
 if g in ['sse','szse','bse']:
  return '官方网页非商业浏览下载','遵守声明第三、四、五条。该条款不能单独证明自动接口或全部披露内容的复制权。',g
 if g=='eastmoney':
  return ('书面授权受限','法律声明第八、十条及服务协议第六条。行情复制、演示等须先核书面同意，包装接口继承原上游边界。' if x not in ['cn-financial-period','cn-fund'] else '网站材料按法律声明第八条核权利人许可。非行情资料须按原种类核对。','emlaws emservice')
 if g=='sina':
  return ('网页取阅','财经页脚仅明示获取信息用途。转载及持续接口另核，行情合作方身份未定。','sina sinalaws')
 if g=='tencent':
  return ('未得条款','入口跳转或仅静态标题，未取到授权文件。','tencent qq financeqq')
 if g=='baostock':
  return ('项目方说明','项目方说明历史数据免费、面向量化研究。未核实实际连接、配额与保留范围。','bao')
 if i in contracts['unresolved']:
  return ('上游未定','多上游或框架，包装软件许可不覆盖行情。','')
 if i=='cninfo':return ('公开披露','单份公告可读，持续批量接口及留存授权未核定。','')
 if k=='registered-only':return ('只登记','未作启用审批，授权和免费额度未取得。','')
 return ('未得条款','仅记录原接入与使用范围，未认证许可或免费额度。','')
rows=[]
for i,r in usage.items():
 s=source[i];klass,scope,refs=terms(s)
 assert set(refs.split())<=keys
 assert catalog.get(i,{}).get('access','')==r['configAccess']
 rows.append(dict(id=i,market=r['market'],fieldClass=r['datatype'],upstream=r['upstream'],groupResolved='no' if i in contracts['unresolved'] else 'registry-only',adapter=s.get('adapter'),registryAccess=s['access'],configAccess=r['configAccess'],staticRole=r['staticEntry'],review=klass,boundary=scope,legalReceiptIDs=refs,publisherApiQuota='未核定',publisherApiSLAMs='未核定',historyCheck=sample.get(i,''),observedOrPolicy=actual.get(i,'')))
with (dest/'scope.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
summary=dict(candidate=data(here/'samples.json')['candidate'],ledger=sha(ledger),registry=sha(registry),config=sha(config),entries=len(rows),registryMatches=len(source),catalogEntries=len(catalog),upstreamGroups=len({r['upstream'] for r in rows}),unresolved=contracts['unresolved'],registryCount=collections.Counter(r['registryAccess'] for r in rows),reviewCount=collections.Counter(r['review'] for r in rows),directRoles=collections.Counter(r['staticRole'] for r in rows),observedRoutePermissionNewlyGranted=0,sourceCodeReferences=len(old['hashes']),scopeSHA256=sha(dest/'scope.csv'),notes='Registry and configuration matched to the held ledger. Static roles are not runtime activation. Website conditions do not grant API quotas or redistribution. Unexamined publishers remain unverified, not denied. Status of active calls is supported only by the original receipts.')
print(json.dumps(summary,ensure_ascii=False,indent=2))
