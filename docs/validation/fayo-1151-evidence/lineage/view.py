from pathlib import Path
import re,sys
d=Path(__file__).resolve().parent
def errs(p):
 for section in re.split('(?m)^not ok ',(d/p).read_text())[1:]:
  f=re.search(r"location: '[^']*/V6_BO/tests/([^:]+):",section).group(1)
  e=section.split("error: ",1)[1].split("  code: ",1)[0].replace("\n"," ").strip()
  yield (f,section.split(' - ',1)[0],section.split(' - ',1)[1].split('\n',1)[0],' '.join(e.split()))
if __name__=='__main__':
 for f,num,t,e in errs(sys.argv[1]):
  if ('_fsPrivateQueue' in e or 'studio fixture' in e) and num not in ['1','105']:continue
  print(num,f.split('.test')[0],t[:31],e[:74])
