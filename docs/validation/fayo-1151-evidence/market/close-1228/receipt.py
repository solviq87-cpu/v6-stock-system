"""Read current permissions and already captured metadata, never reserve or call supplier."""
import hashlib,json,ctypes,subprocess,os,datetime,fcntl,time
from pathlib import Path
from zoneinfo import ZoneInfo
P=Path(__file__).parent
base=P.parents[1]/'live-1228'
day=datetime.datetime.now(ZoneInfo('Asia/Shanghai'))
catalog=Path('V6_BO/config/data-source-catalog.json')
s=json.loads(catalog.read_text())
assert s['schemaVersion']==1 and s['scope']=='private-research'
data=base/day.date().isoformat()
busy=None
if (data/'watch.lock').is_file():
 with (data/'watch.lock').open('rb') as f:
  try:fcntl.flock(f,fcntl.LOCK_SH|fcntl.LOCK_NB);busy=False
  except BlockingIOError:busy=True
def read(k):return json.loads((base/'check-77a4b966'/'roster-proof'/k).read_bytes())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(*a):return subprocess.check_output(a,text=True).strip()
device=json.loads(run('node','-e',"""const {readHithinkKey}=require('./V6_BO/src/core/hithink-credential');const e=process.env;
const {REFRESH_LAYERS:c}=require('./V6_BO/src/core/refresh-cadence');
console.log(JSON.stringify({keyAvailable:!!readHithinkKey(),budgetBound:!!e.FAYO_HITHINK_BUDGET_FILE,targetsBound:!!e.FAYO_HITHINK_CODES,configuredCadence:{primaryMs:c.allMarket.producerMs,focusMaxMs:c.focus.maxGapMs,focusTickMs:c.focus.producerMs},reserved:0,dispatched:0}));"""))
hs=read('hushen.json')
pre=read('partial.json')
assert hs['day'].replace('-','')==day.strftime('%Y%m%d')
clock=ctypes.create_string_buffer(1024)
adj=ctypes.CDLL(None).adjtimex(ctypes.byref(clock))
row=dict(at=day.isoformat(),timeNs=time.time_ns(),kernelTimeState=adj,branchHead=run('git','ls-remote','origin','refs/heads/integration/fayo-wb129-phoenix-20261226').split()[0],local=run('git','rev-parse','HEAD'),
 public={q['id']:q.get('access') for q in s['sources'] if q['adapter']=='public-quotes'},
 baostock=next(q['access'] for q in s['sources'] if q['id']=='baostock'),catalog=sha(catalog),openingLockTaken=busy,openingReceipts={str(f.relative_to(data)):sha(f) for f in data.rglob('*') if f.is_file() and f.stat().st_size>0 and not f.is_symlink()},
 archiveReused=True,validWholeRoster=hs['isFullMarket'] and pre['verifiedFullArchive'],shsz=hs['eligibleTwoMarkets'],mainboards=hs['shenzhenShanghaiMain']['count'],hithink=device)
full=base/'roster'/day.date().isoformat()/'roster.json'
if full.is_file():
 current=json.loads(full.read_text())
 replay=run('python3','-I','-B','V6_BO/scripts/exchange-roster.py',str(full.parent.parent),'--verify-day',day.date().isoformat())
 assert replay==current['securitiesSha256'] and current['receivedAt']<=row['timeNs']//1000000
 row.update(validWholeRoster=True,wholeRosterListed=len(current['securities']),rosterReceivedAt=current['receivedAt'],membershipDigest=replay,archiveFileHash=sha(full))
fn=P/(day.strftime('%H%M%S')+'.json')
with fn.open('x') as f:json.dump(row,f,ensure_ascii=False,indent=2)
print(fn.name,row['branchHead'][:8],row['public'],row['validWholeRoster'],row['shsz'] if type(row['shsz']) is int else 'see archive',row['mainboards'],busy,adj,device)
