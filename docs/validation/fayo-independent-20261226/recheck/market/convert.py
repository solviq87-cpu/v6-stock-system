"""Keep raw workbooks and converted rows in private workspace. Never synthesize price rows."""
from exchange import *
import argparse,csv
def convert(raw,folder):
 folder=Path(folder);folder.mkdir(exist_ok=True,mode=0o700)
 for p in sorted(Path(raw).glob('*.xlsx')):
  file=folder/(p.stem+'.csv')
  if not p.with_name(p.name+'.meta').is_file():continue
  if file.exists() and file.stat().st_mtime>=max(p.stat().st_mtime,Path(__file__).with_name("exchange.py").stat().st_mtime):continue
  temp=folder/(file.name+'.new')
  with temp.open('w',newline='',encoding='utf8') as f:
   n=0
   for row in table(p):
    if not n:
     writer=csv.DictWriter(f,fieldnames=list(row))
     writer.writeheader()
    writer.writerow(row)
    n+=1
  temp.rename(file);print(file,n,flush=True)
if __name__=='__main__':convert(sys.argv[1],sys.argv[2])
