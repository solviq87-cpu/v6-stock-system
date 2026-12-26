"""Pointed, cached searches of public SZSE corporate announcements. Use PYTHONPATH pointing to market/fetch.py."""
import sys,json,time
from fetch import fetch
from pathlib import Path
def query(label,codes,start,end):
  path=label+'.json'
  body=dict(pageSize=50,pageNum=1,stock=codes,channelCode=['listedNotice_disc'],plateCode=['11','16'],seDate=[start,end])
  ref='https://www.szse.cn/disclosure/listed/notice/index.html'
  data=fetch(path,'https://www.szse.cn/api/disc/announcement/annList',ref,body,True)
  assert data
  result=json.loads(data)
  assert not result.get('error')
  rows=result['data']
  print('total',len(rows),result.get('announceCount'),flush=True)
  for row in rows:
   if any(k in row['title'] for k in ('权益分派','重整','除权','转增','分配实施','参考价格','股本变动')):
    print(row['annId'],row['publishTime'],row['title'],flush=True)
if __name__=='__main__':
 for j,(tag,codes,start,end) in enumerate([('refdec',['000972','000753'],'2026-12-01','2026-12-16'),('refoct',['002131','300215'],'2026-09-29','2026-10-26')]):
  if j and not Path('raw/'+tag+'.json').exists():time.sleep(14)
  query(tag,codes,start,end)
