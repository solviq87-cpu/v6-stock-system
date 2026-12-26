"""Run after memo-edge.py. A single retry is allowed after the failed transport has cooled, with the original response kept."""
import os,datetime,json
from pathlib import Path
from importlib import import_module
core=import_module('ann-read')
fetch=core.fetch
def one(name,url,ref):
 if name=='cn1225566531.pdf' and Path('raw/cn1225566531.pdf.meta').exists() and not Path('raw/cn1225566531.pdf').exists():
  old=json.loads(Path('raw/cn1225566531.pdf.meta').read_bytes())
  assert old['url']==url and old['error']=='URLError' and (datetime.datetime.now(datetime.timezone.utc)-datetime.datetime.fromisoformat(old['knownAt'])).total_seconds()>60
  name='retry-'+name
 return fetch(name,url,ref)
orig=core.get
def local(name):
 return orig('retry-'+name if name=='cn1225566531.pdf' and not Path('raw',name).exists() else name)
core.get=local;core.fetch=one
core.test(['refaug','refsep'],[1225478276,1225476527,1225566531],'ann-more')
