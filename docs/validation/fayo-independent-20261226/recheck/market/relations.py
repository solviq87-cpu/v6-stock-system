"""FN083. The 14 industry index histories do not stand in for a same-day component archive."""
from panel import *
from style import get_books
from owner import native
import itertools,statistics,math
def run(repo,local,raw,out):
 out=Path(out);local=Path(local)
 data=json.loads((out/'sector-series.json').read_text())
 labels=data['indicators'];hist=defaultdict(dict);groups=sorted(labels)
 for r in read(local,'sector-full'):
  assert r['name']==labels[r['code']]
  hist[r['day']][r['code']]=r
 days=sorted(hist)
 assert len(days)==84 and days[-1]=='2026-12-25'
 markets={r['day']:float(r['399106']) for r in read(out,'style-daily')}
 assert sorted(markets)==days
 y=[markets[d] for d in days];xx=statistics.mean(y)
 x={c:[float(hist[d][c]['changePct']) for d in days]for c in groups}
 def adjust(z):
  b=statistics.covariance(y,z)/statistics.variance(y);center=statistics.mean(z)
  return [v-center-b*(u-xx) for u,v in zip(y,z)]
 adj={c:adjust(x[c]) for c in groups}
 rows=[]
 for a,b in itertools.combinations(groups,2):
  r=statistics.correlation(x[a],x[b]);resid=statistics.correlation(adj[a],adj[b])
  q={d for d in days if markets[d]<=-2}
  both=sum(all(float(hist[d][g]['changePct'])<0 for g in (a,b)) for d in q)
  rows.append(dict(left=a,right=b,n=len(days),pearson=round(r,9),netOf399106=round(resid,9),stressDays=len(q),bothNegativeInStress=both,method='published-index-only'))
 assert len(rows)==91
 write_csv(out,'relations.csv',rows)
 members=get_books(local,raw)['399106']
 industry=defaultdict(set)
 for code,r in members.items():industry[r['行业'][0]].add(code)
 assert len(industry)==19
 overlaps=[len(industry[l]&industry[r]) for l,r in itertools.combinations(industry,2)]
 assert len(overlaps)==171 and max(overlaps)==0
 now=meta(raw,'index399106.xlsx')['knownAt']
 book=[]
 for t in days:
  values=[dict(category='industry',code=k,name=labels[k],quoteDate=t,changePct=float(hist[t][k]['changePct']),membershipComplete=False) for k in groups]
  book.append(dict(tradeDate=t,observedAt=hist[t][groups[0]]['receivedUTC'],source='SZSE-published-index',classificationVersion='provider-index-code-only',marketChangePct=markets[t],sectors=values))
 # All members really belong to the reported 399106 industry rows, not to any particular 39923x tradable basket.
 point=dict(tradeDate=days[-1],observedAt=now,source='SZSE-399106-classification',classificationVersion='20261225-industry',sectors=[dict(category='industry',code='SZ'+k,name=data['venueIndustryNames'][k],members=sorted(v),membersObservedAt=now) for k,v in sorted(industry.items())])
 write_json(local,'relations-input.json',dict(history=book,latePoint=point,expected=rows))
 cases=[]
 route='/api/research/sector-capture-relations'
 with native(Path(repo).resolve()/'V6_BO') as (_,base,env,get,newpage):
  for label,req in [('directory',dict(directoryOnly=True)),('specified',dict(sectorIds=['industry|399231','industry|399232'])),('duplicate',dict(sectorIds=['industry|399231','industry|399231'])),('mix',dict(directoryOnly=True,sectorIds=['industry|399231']))]:
   info,body=get(route,payload=req)
   result=body.get('result',body)
   cases.append(dict(name=label,**info,ok=body.get('ok'),status=result.get('status'),reason=result.get('reason'),error=str(body.get('error',''))[:100],canTrade=result.get('canTrade')))
   if label in ('directory','specified'):
    assert result['status']=='unconfigured' and result['canTrade'] is False
   assert not body.get('canTrade') and not body.get('verifiedLive')
   if label=='duplicate':assert info['code']==422
   if label=='mix':assert info['code']==400
 summary=dict(first=days[0],last=days[-1],benchmark='399106',industryIndexCount=len(groups),n=len(days),pairs=len(rows),maximum=max(rows,key=lambda z:z['pearson']),minimum=min(rows,key=lambda z:z['pearson']),role='temporary-local-owner',route=route,cases=cases,
  separateClassification=dict(date=days[-1],knownAt=now,issues=len(members),pairs=len(overlaps),maxOverlap=max(overlaps),scope='19 disjoint industry labels on all 399106 issues as of 12/25. No claim about 399231-249 member rosters.'),
  context='14 daily published index series only. Pearson on published percentages, and independently after removing the same-market 399106 linear projection. The 399106 classification is another population. No same-day constituent archive implied, no official sector assignment inferred for trades.')
 write_json(out,'relations.json',summary)
if __name__=='__main__':run(*sys.argv[1:])
