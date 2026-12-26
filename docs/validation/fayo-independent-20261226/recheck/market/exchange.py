"""Read the full first worksheet, ignoring incorrectly declared A1 dimensions."""
import gzip,hashlib,zipfile,io,json,datetime as dt,re,decimal,os,sys
import xml.etree.ElementTree as ET
from pathlib import Path
D=decimal.Decimal
H=lambda b:hashlib.sha256(b).hexdigest()
N='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
def number(x):
 if x is None or x.strip() in ('-','--',''):return None
 y=D(x.replace(',','').strip().rstrip('%'))
 assert y.is_finite()
 return y
def rows(path):
 p=Path(path)
 b=p.read_bytes()
 if p.name.endswith('.gz'): b=gzip.decompress(b);meta=p.with_name(p.name.split('.raw.gz')[0]+'.meta.json')
 else:meta=p.with_name(p.name+'.meta')
 assert H(b)==json.loads(meta.read_text())['sha256'],p
 with zipfile.ZipFile(io.BytesIO(b)) as z:
  def get(name):
   assert z.getinfo(name).file_size<=36*2**20
   xml=z.read(name)
   assert b'<!DOCTYPE' not in xml and b'<!ENTITY' not in xml
   return xml
  shared=[]
  if 'xl/sharedStrings.xml' in z.namelist():
   shared=[''.join(x.itertext()) for x in ET.fromstring(get('xl/sharedStrings.xml'))]
  for n,(_,row) in enumerate(ET.iterparse(io.BytesIO(get('xl/worksheets/sheet1.xml')),events=['end'])):
   if row.tag!=N+'row':continue
   a=[]
   for cell in row.findall(N+'c'):
    assert cell.find(N+'f') is None
    col=ord(cell.attrib['r'][0])-65
    assert len(a)<=col<26 and cell.attrib['r'][1:].isdigit()
    a+=['']*(col-len(a))
    val=cell.findtext(N+'v') or ''
    if cell.get('t')=='s':val=shared[int(val)]
    if cell.get('t')=='inlineStr':val=''.join(x.text or '' for x in cell.iter(N+'t'))
    a.append(val.strip())
   yield a
   row.clear()
def table(path):
 it=rows(path)
 columns=next(it)
 assert len(dict.fromkeys(columns))==len(columns)
 for i,r in enumerate(it,2):
  if r and not any(r[1:]) and ('没有找到' in r[0] or '查询异常' in r[0]):return
  assert len(r)==len(columns),(i,len(columns),r[:3])
  yield dict(zip(columns,r))|{'line':i}
def roster(path):
 out={}
 for x in table(path):
  code=x['A股代码']
  assert code not in out and re.fullmatch(r'\d{6}',code)
  out[code]={k:x[k] for k in ('板块','A股简称','A股上市日期','A股总股本','A股流通股本','B股代码','所属行业','line')}
 return out
if __name__=='__main__':
 for name in sys.argv[1:]:
  a=list(table(name));print(name,len(a),list(a[0].items())[:6] if a else '-')
