"""No network. Confirm three exchange statements and publisher statements from private bytes."""
from pathlib import Path
import re,html,json,hashlib,gzip,sys,urllib.parse as up
root=Path(sys.argv[1]).resolve()
repo=root/'docs/validation/fayo-data-capability-20261211/real-intake-20261212/sources'
sha=lambda b:hashlib.sha256(b).hexdigest()
def plain(b):
 try:t=b.decode('utf-8')
 except UnicodeError:t=b.decode('gb18030',errors='strict')
 txt=re.sub(r'<(script|style)\b.*?</\1>',' ',t,flags=re.S|re.I)
 return ' '.join(html.unescape(re.sub(r'<[^>]*>',' ',txt)).split())
shared=['可基于非商业目的浏览、下载本网站的内容','向他人出售牟利','书面许可','链接必须指向']
markers={
 'sse':['上海证券交易所','并不对其准确性、完整性和及时性做出任何保证',*shared],
 'szse':['深圳证券交易所','并不对其准确性和完整性做出任何保证',*shared],
 'bse':['北京证券交易所','并不对其准确性、完整性和及时性做出任何保证',*shared],
 'eastmoney':['东方财富网','法律声明'],
 'emlaws':['八、版权','十、特别声明','未经深圳证券交易所和上海证券交易所等交易所的事先书面同意','行情信息进行复制、传播、转播、演示','不合理或不成比例的高负载'],
 'emservice':['六、知识产权条款','未经交易所事先书面同意','不得对行情数据进行复制','用于开发衍生品'],
 'sina':['沪深股票','除有特别标明外，均为实时行情','其他行情至少延时15分钟','新浪财经免费提供的行情数据','均来自合作方','仅作为用户获取信息之目的','错误、残缺、延时'],
 'sinalaws':['知识产权声明','未经新浪公司书面许可','不得复制或在非新浪公司所属的服务器上做镜像'],
 'qq':['行情中心_腾讯证券'],
 'bao':['baostock 0.9.4','Free china stock market data','machine learning and data mining','Target Users','BSD License']
}
labels={'sse':'上海证券交易所法律声明第三、四、五条','szse':'深圳证券交易所法律声明第三、四、五条','bse':'北京证券交易所法律声明第三、四、五条','eastmoney':'东方财富公开页页脚定位','emlaws':'东方财富法律声明第二、三、四、八、十条','emservice':'东方财富服务协议第六条第2款','sina':'新浪财经页脚行情声明','sinalaws':'新浪网知识产权声明','tencent':'腾讯公开行情中心入口跳转','qq':'腾讯行情中心静态页，仅标题','financeqq':'腾讯财经入口跳转，未跟随','bao':'发布方项目说明，独立于软件许可证'}
def summarize(name,m,b,origin):
 url=up.urlsplit(m['url'])
 assert name in labels and url.username is None and url.password is None and not url.query and not url.fragment
 assert m['method']=='GET'
 x={'name':name,'purpose':labels[name],'origin':origin,'host':url.hostname,'path':url.path,'scheme':url.scheme,'method':m['method'],'status':m['status'],'startUTC':m.get('startAt'),'observedUTC':m.get('observedAt') or m.get('knownAt'),'dateHeader':m['headers'].get('date'),'bytes':m['bytes'],'sha256':m['sha256']}
 if b is not None:
  assert m['status']==200 and sha(b)==m['sha256'] and len(b)==m['bytes']
  t=plain(b)
  for text in markers[name]:assert text in t,(name,text)
  x.update(checks=len(markers[name]))
 else:
  assert m['status']==301
  to=up.urlsplit(m['headers']['location']);assert to.hostname.endswith('.qq.com') and not to.query
  x.update(redirectHost=to.hostname,redirectPath=to.path,checks=0)
 return x
archived=[]
for name in ['szse','bse']:
 m=json.loads((repo/(name+'-legal.meta.json')).read_bytes())
 b=gzip.decompress((repo/(name+'-legal.raw.gz')).read_bytes())
 assert m['complete']
 archived.append(summarize(name,m,b,'held-20261212'))
if len(sys.argv)==3:
 local=Path(sys.argv[2]);got=[]
 for p in sorted(local.glob('*.meta')):
  name=p.stem;m=json.loads(p.read_bytes());assert m['name']==name
  blob=local/(name+'.raw')
  got.append(summarize(name,m,blob.read_bytes() if blob.exists() else None,'read-20261227'))
else:
 assert len(sys.argv)==2
 got=json.loads((Path(__file__).parent/'legal.json').read_bytes())['additional']
assert len(got)==10 and {x['name'] for x in got}|{'szse','bse'}==set(labels)
assert sum(x['status']==200 for x in got)==8 and sum(x['status']==301 for x in got)==2
print(json.dumps({'heldOfficial':archived,'additional':sorted(got,key=lambda x:x['startUTC']),'scope':'Receipt metadata only. Both prior exchange statements are verified from candidate bytes. Rechecking the additional eight bodies requires their local archive. Two redirect headers are recorded with no body claims. This program makes no requests.'},ensure_ascii=False,indent=2))
