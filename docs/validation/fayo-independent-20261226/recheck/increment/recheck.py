"""897c0177 offline recheck. Reads existing private records only. Writes JSON to stdout."""
from pathlib import Path
from datetime import datetime as dt
from decimal import Decimal as D
import csv,hashlib,json,os,re,shutil,socket,subprocess,sys,tempfile
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
root,old,market,raw,private,sina=[Path(v).resolve() for v in sys.argv[1:]]
here=Path(__file__).resolve().parent
head='897c017768298a331107ed202c4399db5ee67882'
base='aa526144453b477752f72deb06c00f3418e3e3d7'
def git(*args):return subprocess.check_output(['git','-C',root,*args]).decode().strip()
assert git('rev-parse','HEAD')==head
changed=git('diff','--name-only',base,head).splitlines()
assert len(changed)==10
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def data(f):return json.loads(f.read_bytes())
def ms(x):return int(dt.fromisoformat(x).timestamp()*1000)
def node(*cmd,content=None):return subprocess.check_output(['node',*cmd],input=content)
def verify(f):
 m=data(Path(str(f)+'.meta'))
 assert sha(f)==m['sha256']
 return m
sys.path.insert(0,str(market))
from exchange import table,number
result={'head':head,'base':base,'changed':changed,'node':node('--version').decode().strip()}
# MD21 keeps the original code, security and volume of each report.
units=node(old/'units.cjs',root,market,private)
assert units==(old/'units.json').read_bytes()
result['MD21']={'original':sha(old/'units.json'),'replayed':hashlib.sha256(units).hexdigest(),'sameBytes':True}
# The third path to flows.mjs selects strict assertions. Both source paths are
# the latest original tree, not the old candidate copy or old patch.
b=data(old/'flows.json')
replay=json.loads(node(old/'flows.mjs',root,sina,root))
assert replay['results']==b['after']['results']
changes=[k for k,h in b['controls']['hashes'].items() if replay['hashes'][k]!=h]
assert changes==['public/nova/muse-p1a43-extract.mjs']
result['FN086']={'sameParser':replay['hashes']['src/core/public-market-context.js'],'differentProviderRejections':{r['code']:r['directFN086'] for r in replay['results']}}
result['C18Direct']={'oldRecord':sha(old/'flows.json'),'sourceHashes':replay['hashes'],'changed':changes,'sameResultsAsPriorIsolatedCorrection':True}
def index(rows,a,b):
 rows=list(rows);m={(r[a],r[b]):r for r in rows};assert len(m)==len(rows)
 return m
files=[raw/'szETF.xlsx',raw/'szfund_week.xlsx']
meta={f.name:verify(f) for f in files}
at=max(ms(m['knownAt']) for m in meta.values())
assert at==ms(data(market/'etf.json')['receivedNoEarlierThan'])
u=index(table(files[0]),'日期','基金代码');q=index(table(files[1]),'交易日期','证券代码')
paired=sorted(u.keys()&q.keys());assert (len(u),len(q),len(paired))==(7839,5502,3921)
monetary={};total={};zero=[]
for d,c in paired:
 a=q[d,c];b=u[d,c]
 assert a['证券简称']==b['基金简称'] and number(b['基金规模(份)'])>0
 amt=number(a['成交金额(万元)'])*10000
 assert amt==int(amt) and amt>=0
 monetary[d,c]=int(amt)
 total[d]=total.get(d,0)+int(amt)
 if amt==0:zero.append(dict(code=c,day=d,volumeAlsoReportedZero=number(a['成交量（万份）'])==0,quoteLine=a['line'],sizeLine=b['line']))
rows=[[d,c,amt,float(D(amt)*100/total[d])] for (d,c),amt in monetary.items()]
assert len(zero)==1 and zero[0]['code']=='159653'
orig=list(csv.DictReader((market/'etf-focus.csv').open()));assert len(orig)==25
for r in orig:
 k=r['day'],r['fund']
 assert monetary[k]==int(r['turnoverCnyFromRoundedWan'])
 assert number(u[k]['基金规模(份)'])==int(r['currentUnits'])
 assert int(q[k]['line'])==int(r['quoteLine'])
stocks=[]
for r in replay['results']:
 f=sina/('flow'+r['code']+'.json');a=data(f)[0]
 receipt=ms(verify(f)['knownAt'])
 assert receipt==ms(r['dailyReceiptUTC'])
 stocks.append([r['code'],r['day'],receipt,float(a['r0_net']),float(a['r0_ratio'])*100])
content=json.dumps(dict(at=at,rows=rows,total=total,stocks=stocks)).encode()
result['ETF']={'sources':{k:{s:m[s] for s in ['url','knownAt','sha256']} for k,m in meta.items()},'unitDateRows':len(u),'fundDayQuotes':len(q),'pairs':len(paired),'commonReceiptMs':at,'matchedPreviouslyRecheckedRows':len(orig),'zero':zero,'measure':'SZSE published ETF day amount in ten thousand CNY times 10,000. Share percent uses only the same-date matched ETF amount as denominator. No inference of subscription, net flow, five-minute turnover or individual prints.'}
program=here/'dispatch.mjs'
result['liveBuild']=current=json.loads(node(program,root,content=content))
assert len(current['altered'])==15 and all(r['sharedTradeLabel'] for r in current['altered'])
patches=[here/('C18-read-clock'+x+'.diff') for x in ['.test','']]
result['patches']={f.name:sha(f) for f in patches}
with tempfile.TemporaryDirectory() as d:
 copy=Path(d);app=copy/'V6_BO';oldRoot=root/'V6_BO'
 for f in ['public','src','config']:shutil.copytree(oldRoot/f,app/f)
 (app/'test').mkdir();test='test/muse-p1a43-extract.test.mjs'
 shutil.copy2(oldRoot/test,app/test)
 def trial(zone,n):
  p=subprocess.run(['node','--test','--test-concurrency=1',test,'test/fayo-c18-read-clock.test.mjs'],cwd=app,capture_output=True,text=True,env={**os.environ,'TZ':zone})
  failures=re.findall('(?m)^not ok [0-9]+ - (.+)$',p.stdout)
  assert len(failures)==n and p.returncode==int(n>0) and all(f.startswith('C18 reads the original') for f in failures)
  assert int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1))==19-n
  return {'tz':zone,'tests':19,'passed':19-n,'failures':failures}
 checks=[]
 for i,f in enumerate(patches):
  subprocess.run(['patch','--batch','-p1','--fuzz=0','--forward','-s','-i',f],cwd=copy,check=True)
  checks.append(trial('UTC',5 if i==0 else 0))
 checks.append(trial('Asia/Shanghai',0))
 fixed=json.loads(node(program,copy,content=content))
 assert not any(r['sharedTradeLabel'] for r in fixed['altered'])
 assert all(r['shared']==r['direct'] for r in fixed['altered'])
 assert fixed['counts']==current['counts'] and fixed['assets']==current['assets']
 result['isolated']={'tests':checks,'sha':fixed['sha'],'samePositiveAndNegativeReplays':True,'invalidCutoffsSuppressed':len(fixed['altered'])}
print(json.dumps(result,ensure_ascii=False,indent=2))
