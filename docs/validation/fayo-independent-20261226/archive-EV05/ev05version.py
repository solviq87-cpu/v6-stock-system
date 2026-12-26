from pathlib import Path
import os,re,hashlib,json,subprocess,datetime,sys,decimal
cwd=Path.cwd()
def hc(x):return hashlib.sha256(x).hexdigest()
def raw(ref,p):return subprocess.check_output(['git','show',ref+':V6_BO/'+p])
sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
out=Path(os.environ['ACCEPT_OUT'])
d=cwd/'docs/validation/fayo-1151-browser/review-4d7a387a/ev05'
def get(f):return json.loads(f.read_bytes())
a=get(d/'checks.json')
v=a['verifiedUI'][0];u=get(d/'pinned-dom.json')['paths']
def rederive(ref):
 doc=raw(ref,'src/core/signal-rule-manifest.js')
 paths=sorted(re.findall("'([^']+\\.js)'",doc.split(b'Object.freeze([')[1].split(b'].sort()')[0].decode()))
 assert len(paths)==len(set(paths))==25
 files=[dict(path=p,status='known',sha256=hc(raw(ref,p)))for p in paths]
 fingerprint=hc(json.dumps(dict(schemaVersion=1,status='complete',files=files),separators=(',',':')).encode())
 js=raw(ref,'server.js')
 functions={}; blob=b''
 for f in [b'tick',b'logSignal',b'fusedProb']:
  fn=re.search(rb'^(?:async )?function '+f+rb'\([^\n]*?\) *\{.*?^\}',js,flags=re.S|re.M)
  assert fn
  functions[f.decode()]=[js.count(b'\n',0,fn.start())+1,js.count(b'\n',0,fn.end())+1,hc(fn.group())]
  blob+=fn.group()
 assert b'SIGNAL_RULE_SOURCE_HASH+tick.toString()+logSignal.toString()+fusedProb.toString()' in js
 return dict(sha=ref,files=files,fingerprint=fingerprint,functions=functions,derived='live-signal-v3:complete:'+hc(fingerprint.encode()+blob))
def stamp(i):
 return datetime.datetime.fromtimestamp(i/1000,datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y/%m/%d %H:%M:%S.')+str(i%1000).zfill(3)
ver=rederive(a['source'])
assert v['version']==ver['derived'],(ver['derived'],v['version'])
cur=rederive(sha)
assert cur['derived']!=v['version']
assert len(u)==2 and u[0]['linkedReceipt']==u[1]['linkedReceipt']
for item in u:
 assert 'signal='+v['triggerSignal']+'#' in item['url']
 line=item['linkedReceipt']
 for text in ['触发 '+stamp(v['triggerAt']),v['version'],'行情 '+stamp(v['quoteAt']),'接收 '+stamp(v['receivedAt']),'原报价 '+str(v['price'])+' 元',v['source'],v['risk']['text'],v['risk']['invalidWhen'],'证据不完整',*v['missing']]:
  assert text in line,text
 for c in v['conditions']:
  assert f"{c['label']} {c['value']} >= {c['threshold']}（{c['source']}，计算 {stamp(c['updatedAt'])}）" in line
assert v['triggerAt']-v['quoteAt']==v['age']==6553
assert v['receivedAt']-v['quoteAt']==6542
assert v['triggerAt']>v['receivedAt']>=v['quoteAt']>v['below']['receivedAt']
assert str((decimal.Decimal(str(v['price']))*decimal.Decimal('.97')).quantize(decimal.Decimal('.01')))==v['risk']['stopLoss']
vals=v['inputs'];threshold=vals['limitPct']-vals['tolerance']
assert v['conditions'][0]['value']==v['pct']>=threshold==v['conditions'][0]['threshold']
assert v['conditions'][1]['value']==(vals['sectorCount']>=2 or (vals['mainPct'] is not None and vals['mainPct']>=3))
assert all((float(k)>=threshold)==b for k,b in v['analyticPredicateOnly'].items())
o=dict(at=datetime.datetime.now(datetime.timezone.utc).isoformat(),snapshot=[dict(path=str(f.relative_to(cwd)),sha256=hc(f.read_bytes()))for f in sorted(d.glob('*.json'))],historical=ver,current=cur,matched=True,unavailable='实际触发原件与对应批次行情原页未在本次检出，不补造。',developmentArchive={k:v[k]for k in ['code','triggerSignal','pairedRecord','triggerAt','quoteAt','receivedAt','source','price','pct','age','missing']},triggerThreshold=threshold,gapAfterReceiptMs=v['triggerAt']-v['receivedAt'],widths=[x['width']for x in u],textDigest=hc(line.encode()),sameArchivedText=True,notes='按 Git 对象重新算 25 件清单及三函数，核原档输出与盘中切片所述两端文字。阈值反例是计算控制。')
out.mkdir(parents=True,exist_ok=True); (out/'rule.json').write_text(json.dumps(o,ensure_ascii=False,indent=1));print(o['widths'],o['historical']['derived'],o['current']['derived'])
