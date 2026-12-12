#!/usr/bin/env python3
"""One independent Fraction/Decimal check of NEW official archive metrics only."""
from pathlib import Path
from fractions import Fraction
from decimal import Decimal, localcontext, ROUND_HALF_UP
from datetime import date
import argparse, hashlib, json, gzip
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
BASE='docs/validation/fayo-data-capability-20261211/real-intake-20261212/'
SYMBOLS=['920092','920196','920298','920309']
CUTS=['2000-12-31','2005-12-31','2010-12-31','2015-12-31','2020-12-31','2025-12-31']
sha=lambda b:hashlib.sha256(b).hexdigest()
def load(p):return json.loads(p.read_bytes())
def encoded(x):return json.dumps(x,sort_keys=True,separators=(',',':')).encode()
def read_bound(p,expected):
 b=p.read_bytes();assert sha(b)==expected,'frozen artifact hash changed';return b
def decimal_fraction(text):
 assert isinstance(text,str),'amount must retain original decimal text'
 parts=text.split('.');assert len(parts) in [1,2] and 1<=len(parts[0])<=16
 assert all(c in '0123456789' for c in parts[0])
 if len(parts)==2:assert 1<=len(parts[1])<=2 and all(c in '0123456789' for c in parts[1])
 return Fraction(Decimal(text))
def display(x):
 with localcontext() as c:
  c.prec=100
  return format((Decimal(x.numerator)/Decimal(x.denominator)).quantize(Decimal('0.000000000001'),rounding=ROUND_HALF_UP),'.12f')
def jsonp(raw):
 text=raw.decode('utf8').strip();assert text.startswith('null(')
 body,offset=json.JSONDecoder().raw_decode(text[5:]);assert text[5+offset:].strip() in [')',');']
 assert isinstance(body,list) and len(body)==1 and body[0]['result'] is True and len(body[0]['data'])==1
 return body[0]['data'][0]
def iso(v):
 try:
  d=date.fromisoformat(v)
  return d if d.isoformat()==v else None
 except (TypeError,ValueError):return None
def main():
 p=argparse.ArgumentParser();p.add_argument('--owner',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
 spec=load(HERE/'independent-plan.json')
 assert sha(Path(__file__).read_bytes())==spec['toolSha256'],'checker byte identity changed'
 observed=json.loads(read_bound(args.owner/'result.json',spec['authorResultSha256']))
 author_plan=json.loads(read_bound(args.owner/'plan.json',spec['authorPlanSha256']))
 outer=json.loads(read_bound(args.owner/'outer-exit-receipt.json',spec['authorOuterReceiptSha256']))
 assert observed['sourceCommit']==author_plan['sourceCommit']==spec['authorSourceCommit']
 assert observed['planSha256']==outer['planSha256']==spec['authorPlanSha256']
 assert outer['business']['exitCode']==0 and outer['business']['timedOut'] is False
 assert outer['status']=='completed-limited-factual-research'
 raw={}
 for binding in spec['selectedOriginalBindings']:
  b=read_bound(ROOT/binding['path'],binding['sha256']);assert len(b)==binding['bytes'];raw[binding['path'][len(BASE):]]=b
 manifest=json.loads(raw['disclosures.json']);bundle=json.loads(raw['securities.json'])
 unit=gzip.decompress(raw['sources/bse-seat-detail-page.raw.gz']).decode('utf8')
 assert manifest['units']=='seat-CNY-turnover-10000-CNY' and '买入金额（元）' in unit and '卖出金额（元）' in unit
 assert manifest['day']=='2026-12-11'
 differences=[]
 def check(name,actual,expected):
  if actual!=expected:differences.append(name)
 direction_reports=[]
 actual_docs={d['symbol']:d for d in observed['bse']};check('exact four document keys',sorted(actual_docs),SYMBOLS)
 for disclosure in manifest['documents']:
  label=disclosure['label'];meta=json.loads(raw['sources/'+label+'.meta.json']);body_raw=gzip.decompress(raw['sources/'+label+'.raw.gz'])
  assert sha(body_raw)==disclosure['sha256']==meta['sha256']
  doc=jsonp(body_raw);assert (doc['id'],doc['zqdm'],doc['jyrq'])==(disclosure['id'],disclosure['symbol'],manifest['day'])
  original=actual_docs[disclosure['symbol']]
  check('receivedAt:'+disclosure['symbol'],original['receivedAt'],meta['observedAt'])
  for list_key,amount_key,out_key,direction in [('inList','jgmrje','buyTopFive','buy'),('outList','jgmcje','sellTopFive','sell')]:
   rows=doc[list_key];assert isinstance(rows,list) and [r['pm'] for r in rows]==[1,2,3,4,5]
   values=[decimal_fraction(r[amount_key]) for r in rows];total=sum(values,Fraction(0))
   target=original[out_key];key=disclosure['symbol']+':'+direction
   if total==0:
    check(key+':status',target['status'],'unknown');check(key+':reason',target['reason'],'zero-directional-denominator')
    check(key+':hhi',target['hhi'],None);check(key+':max',target['maxSeatShare'],None)
    direction_reports.append(dict(symbol=disclosure['symbol'],direction=direction,status='unknown',reason='zero-directional-denominator'));continue
   cent_values=[v*100 for v in values];assert all(v.denominator==1 for v in cent_values)
   integer_cents=[v.numerator for v in cent_values];cent_total=sum(integer_cents)
   square_total=sum(v*v for v in values);hhi=square_total/(total*total);largest=max(values);share=largest/total
   expected_exact={'hhiNumerator':str(sum(c*c for c in integer_cents)),'hhiDenominator':str(cent_total**2),'maxNumerator':str(max(integer_cents)),'maxDenominator':str(cent_total)}
   check(key+':status',target['status'],'descriptive');check(key+':unit',target['unit'],'CNY')
   check(key+':denominator meaning',target['denominator'],'sum-of-this-disclosure-direction-top-five-amounts')
   check(key+':total cents',target['totalAmountCents'],str(cent_total));check(key+':exact raw numerators and denominators',target['exact'],expected_exact)
   check(key+':hhi rational',Fraction(int(target['exact']['hhiNumerator']),int(target['exact']['hhiDenominator'])),hhi)
   check(key+':max rational',Fraction(int(target['exact']['maxNumerator']),int(target['exact']['maxDenominator'])),share)
   check(key+':12-place hhi',target['hhi'],display(hhi));check(key+':12-place max',target['maxSeatShare'],display(share))
   check(key+':tied original ranks',target['maxAmountRanks'],[r['pm'] for r,v in zip(rows,values) if v==largest])
   direction_reports.append(dict(symbol=disclosure['symbol'],direction=direction,status='descriptive',hhi=display(hhi),maxShare=display(share),exactNumeratorsAndDenominatorsMatch=target['exact']==expected_exact,expectedExactAmountsIdentitySha256=sha(encoded(expected_exact)),individualAmountsPublished=False))
 # Only normalized original A listing instances. No XLSX parse or original inventory audit.
 instances={}
 for row in bundle['rows']:
  if (row.get('exchange'),row.get('shareClass'),row.get('sourceRef'))!=('SZSE','A','szse-delisted-xlsx'):continue
  identity=row['identity'];assert isinstance(identity,str) and identity.startswith('SZSE:')
  if identity in instances:assert encoded(instances[identity])==encoded(row),'conflicting original listing instance'
  instances[identity]=row
 assert len(instances)==190,'original inherited slice cohort mismatch'
 cutoff_reports=[];actual_cuts={r['cutoff']:r for r in observed['szse']['cutoffs']};check('exact six cutoff keys',sorted(actual_cuts),CUTS)
 for point in CUTS:
  at=date.fromisoformat(point).toordinal();counts=dict(retrospectivelyExisting=0,notYetListed=0,alreadyTerminated=0,dateBoundaryUnknown=0)
  for row in instances.values():
   start=iso(row.get('declaredListingDate'));end=iso(row.get('declaredDelistingDate'))
   valid=start is not None and end is not None and start<=end and row['identity']=='SZSE:'+row['symbol']+':'+start.isoformat() and row.get('listingDateMeaning')=='exchange-listed-date'
   if not valid:counts['dateBoundaryUnknown']+=1;continue
   left=start.toordinal();right=end.toordinal()
   membership={'retrospectivelyExisting':int(left<=at<right),'notYetListed':int(at<left),'alreadyTerminated':int(right<=at)}
   assert sum(membership.values())==1,'date states must be exclusive'
   for state,yes in membership.items():counts[state]+=yes
  assert sum(counts.values())==190,'each year conserves the inherited 190 instances'
  check(point+':four state counts',actual_cuts[point]['counts'],counts)
  check(point+':termination boundary explanation',actual_cuts[point]['interpretation'],'calendar-date year-end; termination date is outside the reconstructed listed interval')
  cutoff_reports.append(dict(cutoff=point,counts=counts,total=190,mutuallyExclusive=True,matchesAuthor=actual_cuts[point]['counts']==counts))
 check('lifecycle local receipt',observed['knowledgeTimes']['lifecycleLocalAvailableAt'],bundle['knownAt'])
 check('disclosure local receipt',observed['knowledgeTimes']['disclosureLocalAvailableAt'],manifest['knownAt'])
 for field in ['sourceFirstKnownAt','sourcePublicationAt']:check(field,observed['knowledgeTimes'][field],None)
 check('PIT statement',observed['knowledgeTimes']['meaning'],'current post-receipt retrospective research; never historical decision-time membership')
 check('selected archive scope',observed['szse']['scope'],'only the already archived 190 terminated A-share listing instances; conditioned on this later termination archive')
 for field in ['historicalNames','riskHistory','suspensionHistory']:check(field,observed['szse'][field],None)
 check('researchOnly',observed['researchOnly'],True)
 for field in ['historicalDecisionCertified','canTrade','canNotify','canTrain']:check(field,observed[field],False)
 result=dict(schemaVersion=1,classification='one-independent-new-metrics-only-check',method='Fraction from original Decimal text plus 100-digit Decimal ROUND_HALF_UP; datetime ordinal interval membership',authorResultSha256=spec['authorResultSha256'],authorPlanSha256=spec['authorPlanSha256'],authorSourceCommit=spec['authorSourceCommit'],directionMetrics=direction_reports,cutoffSlices=cutoff_reports,differences=differences,differenceCount=len(differences),allMatched=not differences,boundaries=dict(sourceFirstKnownAndPublicationNull=True,postReceiptRetrospectiveOnly=True,selectedOnLaterTermination=True,allDecisionTradeNotifyTrainFalse=True,individualAmountsPublished=False),old84Recomputed=False,newDirectionMetrics=8,newCutoffSlices=6,newAcquisitions=0,canTrade=False,canNotify=False)
 with (args.output/'independent-result.json').open('x') as f:f.write(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps(result,ensure_ascii=False))
 if differences:raise SystemExit(1)
if __name__=='__main__':main()
