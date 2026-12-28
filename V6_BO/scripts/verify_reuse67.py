"""Inventory original Git objects and reconstruct the 14 tables without running external code."""
import csv,hashlib,io,json,statistics,subprocess,sys,zipfile
from pathlib import Path
from openpyxl import Workbook,load_workbook
from openpyxl.styles import Alignment,Font,PatternFill
from openpyxl.utils import get_column_letter

root=Path(__file__).resolve().parents[2]
ref='561e41218c28b1032d0705973b34793f8095f057'
prefix='docs/validation/fayo-168-20261217/reuse-20261219/'
def git(*args):
    return subprocess.check_output(['git',*args],cwd=root)
def sha(data):return hashlib.sha256(data).hexdigest()
def read(name):return git('show',ref+':'+prefix+name)
names=[x.removeprefix(prefix) for x in git('ls-tree','-r','--name-only',ref,'--',prefix).decode().splitlines()]
assert len(names)==50
files={name:read(name) for name in names}
tables={name:list(csv.reader(io.StringIO(content.decode('utf-8-sig')))) for name,content in files.items() if name.endswith('.csv')}
assert len(tables)==14
for name,count in [('providers',126),('new-audit',116),('remaining307',307),('cards-40',40),('cards-read-states',297)]:
    assert len(tables[name+'.csv'])==count+1
for name,content in files.items():
    if name.endswith('.json'):json.loads(content)
    else:content.decode('utf-8-sig')
macd=json.loads(files['node.json'])
ms=[statistics.median(macd[key]) for key in ('before','after')]
pressure=json.loads(files['em-load.json'])
cases={(x['mode'],x['n'],x['shape']):x for x in pressure['cases']}
probe=cases['broken',8,'burst']
pool=cases['broken',128,'pool20']
assert [probe[k]['physical']['em'] for k in ('baseline','candidate')]==[8,1]
assert [pool[k]['total'] for k in ('baseline','candidate')]==[150,129] and pool['candidate']['result']['tx']==128
def function(text,signature):
    return text.split(signature,1)[1].split(b'\n}',1)[0]
assert function(git('show',ref+':V6_BO/analysis.js'),b'function calcMACD(')==function((root/'V6_BO/analysis.js').read_bytes(),b'function calcMACD(')
out=Path(sys.argv[1])
book=Workbook()
book.remove(book.active)
for name,rows in tables.items():
    sheet=book.create_sheet(name[:-4])
    sheet.freeze_panes='B2'
    widths=[min(48,max(14,max(len(r[j].encode()) for r in rows)//2+3)) for j in range(len(rows[0]))]
    for j,width in enumerate(widths,1):sheet.column_dimensions[get_column_letter(j)].width=width
    for i,row in enumerate(rows,1):
        assert len(row)==len(widths)
        for j,cell in enumerate(row,1):
            x=sheet.cell(i,j,cell)
            x.data_type='s'
            x.alignment=Alignment(vertical='top',wrap_text=True)
            if i==1:
                x.fill=PatternFill('solid',fgColor='15334D')
                x.font=Font(color='FFFFFF',bold=True)
        sheet.row_dimensions[i].height=min(405,17*max(2,max(1+len(s.encode())//widths[k] for k,s in enumerate(row))))
    sheet.auto_filter.ref=sheet.dimensions
path=out/'FAYO-1148-reuse-14.xlsx'
book.save(path)
review=load_workbook(path,read_only=True)
for s in review:
    assert [[v or '' for v in r] for r in s.values]==tables[s.title+'.csv']
review.close()
with zipfile.ZipFile(out/'FAYO-1148-reuse-50.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name,data in files.items():z.writestr(name,data)
with zipfile.ZipFile(out/'FAYO-1148-reuse-50.zip') as z:assert all(z.read(k)==v for k,v in files.items())
result=dict(source=ref,folder=prefix,files={name:sha(data) for name,data in files.items()},csvRows={name:len(rows)-1 for name,rows in tables.items()},
    workbook='reconstructed from original CSVs, all cell values compared',macdOriginalMedianMs=ms,macdImplementationMatches=True,
    originalOfflineProbeRequests=[8,1],originalOfflinePool20=[150,129],originalOfflinePoolComplete=128,
    optimizationSource='4c608605655e0c180d0b3bba320df437b6cef84d',licenses=['pandas BSD-3-Clause','d3-array ISC'],
    restricted='No Tivelo implementation imported')
Path(sys.argv[2]).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
