#!/usr/bin/env python3
"""Offline normalization of held BSE pages and SZSE workbooks. No network."""
import argparse
import gzip
import datetime as dt
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import urllib.parse
import zipfile
from html.parser import HTMLParser

spec=importlib.util.spec_from_file_location("exchange_roster",Path(__file__).with_name("exchange-roster.py"))
legacy=importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)
NS=legacy.NS
UTC=dt.timezone.utc
CN=dt.timezone(dt.timedelta(hours=8))
def sha(raw):return hashlib.sha256(raw).hexdigest()
def require(ok,message):
 if not ok:raise ValueError(message)

def workbook(raw,sheet,columns):
 with zipfile.ZipFile(io.BytesIO(raw)) as archive:
  tab=legacy.xml_member(archive,"xl/workbook.xml").find(NS+"sheets/"+NS+"sheet")
  require(tab is not None and tab.get("name")==sheet,"证券工作表名称不符")
  shared=[]
  if "xl/sharedStrings.xml" in archive.namelist():
   shared=["".join(x.itertext()) for x in legacy.xml_member(archive,"xl/sharedStrings.xml")]
  rows=[]
  for row in legacy.xml_member(archive,"xl/worksheets/sheet1.xml").find(NS+"sheetData"):
   fields={}
   for c in row:
    col=re.fullmatch(r"([A-Z]+)[0-9]+",c.attrib["r"])[1]
    text="".join(t.text or "" for t in c.iter(NS+"t")) if c.get("t")=="inlineStr" else c.findtext(NS+"v","")
    fields[col]=shared[int(text)] if c.get("t")=="s" else text
   rows.append(fields)
  header=rows.pop(0)
  require(list(header.values())==columns,"证券工作表列不符")
  return [[r.get(k,"") for k in header] for r in rows]

class HolidayTable(HTMLParser):
 def __init__(self):super().__init__();self.rows=[];self.row=None;self.cell=None
 def handle_starttag(self,tag,attrs):
  if tag=="tr":self.row=[]
  if tag=="td":self.cell=[]
 def handle_data(self,data):
  if self.cell is not None:self.cell.append(data)
 def handle_endtag(self,tag):
  if tag=="td" and self.cell is not None:
   self.row.append("".join(self.cell).strip());self.cell=None
  if tag=="tr" and self.row is not None:self.rows.append(self.row);self.row=None

def bse_calendar(raw,known_at,evidence):
 parser=HolidayTable();parser.feed(raw.decode("utf-8"))
 expected=["元旦","春节","清明节","劳动节","端午节","中秋节","国庆节"]
 require([r[0] for r in parser.rows]==expected and all(len(r)==2 for r in parser.rows),"北交所休市表缺项")
 # The current official table has no printed year. Bind only to its actual
 # acquisition year, check EVERY printed weekday and reopening against it,
 # retain this basis explicitly, never infer a calendar from prices.
 year=dt.datetime.fromtimestamp(known_at/1000,CN).year
 ranges=[]
 for name,text in parser.rows:
  tuples=re.findall(r"(\d+)月(\d+)日（星期([一二三四五六日])）",text)
  require(tuples and "休市" in text and "起照常开市" in text,"休市条文结构不符")
  dates=[dt.date(year,int(m),int(d)) for m,d,w in tuples]
  require(all(date.weekday()=="一二三四五六日".index(w) for date,(_,_,w) in zip(dates,tuples)),"休市表年份与星期不符")
  start=dates[0];end=dates[1] if "至" in text[:text.index("休市")] else start
  reopen=dates[-1]
  require(start<=end<reopen and reopen.weekday()<5,"复市日期异常")
  ranges.append({"name":name,"from":str(start),"to":str(end),"reopen":str(reopen),"sourceText":text})
 sessions=[]
 date=dt.date(year,1,1)
 while date.year==year:
  closed=any(r["from"]<=str(date)<=r["to"] for r in ranges)
  sessions.append({"date":str(date),"open":date.weekday()<5 and not closed})
  date+=dt.timedelta(days=1)
 for r in ranges:require(next(x["open"] for x in sessions if x["date"]==r["reopen"]),"复市日与休市冲突")
 stamp=dt.datetime.fromtimestamp(known_at/1000,UTC).isoformat()
 return {"schemaVersion":1,"exchange":"BSE","source":"bse-current-official-holiday-table",
  "from":str(dt.date(year,1,1)),"to":str(dt.date(year,12,31)),"firstObservedAt":stamp,
  "yearBinding":"acquisition-year-checked-against-all-printed-weekdays","sourcePrintedYear":None,
  "sourceEvidence":[{"key":"bse-rest-table","sourceUrl":evidence["url"],"rawHash":evidence["sha256"],
    "firstObservedAt":stamp,"httpStatus":200,"bytes":evidence["bytes"]}],
  "holidayRanges":ranges,"ruleBasis":["原表全部节日区间、周末休市及复市日","仅作为取得后研究输入"],
  "sourceAuthenticated":False,"verifiedExternal":False,"tradeEligible":False,"runtimeEligible":False,"realTime":False,"sessions":sessions}

def normalize(directory,known_at):
 root=Path(directory);references={}
 def read(label):
  file=root/(label+".raw")
  if not file.exists():file=root/(label+".raw.gz")
  require(file.stat().st_size<=8000000 and not file.is_symlink(),"原件文件超限或路径异常")
  if file.suffix==".gz":
   with gzip.open(file,"rb") as stream:raw=stream.read(8000001)
  else:raw=file.read_bytes()
  meta=json.loads((root/(label+".meta.json")).read_text())
  require(meta.get("status")==200 and meta.get("complete") is True and len(raw)<=8000000 and len(raw)==meta.get("bytes") and sha(raw)==meta.get("sha256"),"原件损坏或响应未完整")
  require(dt.datetime.fromisoformat(meta["observedAt"]).timestamp()*1000<=known_at,"原请求时间位于未来")
  if label.startswith("bse-list-"):
   params=urllib.parse.parse_qs(meta.get("requestBody",""),keep_blank_values=True)
   page=0 if label=="bse-list-query" else int(label.rsplit("-",1)[1])
   require(meta["url"]=="https://www.bse.cn/nqxxController/nqxxCnzq.do" and meta["method"]=="POST" and
           params=={"page":[str(page)],"typejb":["T"],"xxfcbj[]":["2"],"xxzqdm":[""],"sortfield":["xxzqdm"],"sorttype":["asc"]},"BSE原请求范围不符")
  elif label=="bse-holidays":require(meta["url"]=="https://www.bse.cn/disclosure/Rest_arrangement.html","休市表入口不符")
  else:
   url=urllib.parse.urlsplit(meta["url"]);params=urllib.parse.parse_qs(url.query)
   require(url.scheme=="https" and url.netloc=="www.szse.cn" and
    url.path in ["/api/report/ShowReport","/api/report/ShowReport/data"] and
    params.get("CATALOGID")==(["1793_ssgs"] if label=="szse-delisted-xlsx" else ["1110"]),"SZSE原请求范围不符")
  references[label]={k:meta[k] for k in ["url","method","observedAt","bytes","sha256"]}
  if "requestBody" in meta:references[label]["requestBody"]=meta["requestBody"]
  return raw
 rows=[];ids=set()
 def add(exchange,code,name,listing,delisting,ref,source_date,board=None):
  require(re.fullmatch(r"\d{6}",code) and name.strip() and len(name)<129,"证券代码或名称无效")
  require((exchange=="SZSE" and code.startswith(("000","001","002","003","200","300","301","302"))) or
          (exchange=="BSE" and code.startswith(("4","8","92"))),"证券所属市场不符")
  listed=legacy.parse_date(listing)
  retired=legacy.parse_date(delisting) if delisting else None
  require(listed<=str(dt.datetime.fromtimestamp(known_at/1000,CN).date()) and
          (retired is None or listed<=retired<=str(dt.datetime.fromtimestamp(known_at/1000,CN).date())),"上市退市区间无效")
  identity=exchange+":"+code+":"+listed
  require(identity not in ids,"重复证券身份")
  ids.add(identity)
  rows.append({"identity":identity,"symbol":code,"exchange":exchange,"nameAtObservation":name.strip(),
   "declaredListingDate":listed,"declaredDelistingDate":retired,"reportedStatus":"delisted" if retired else "listed",
   "listingDateMeaning":"provider-listing-field-not-certified-BSE-admission" if exchange=="BSE" else "exchange-listed-date",
   "sourceAsOf":source_date,"firstKnownAt":known_at,"sourceRef":ref,"boardAtObservation":board,
   "shareClass":"B" if exchange=="SZSE" and code.startswith("2") else "A",
   "historicalNamesComplete":False,"historicalMembershipCertified":False,"riskHistory":None})
 first=None;bse=[]
 for i in range(30):
  label="bse-list-query" if i==0 else "bse-list-"+str(i)
  raw=read(label);match=re.fullmatch(rb"\s*null\((.*)\);?\s*",raw,re.S)
  require(match,"BSE原件包装无效")
  page=json.loads(match[1])[0]
  if first is None:first=page;require(0<first["totalPages"]<=30,"BSE分页超限")
  require(page["number"]==i and page["totalPages"]==first["totalPages"] and
   page["totalElements"]==first["totalElements"] and page["numberOfElements"]==len(page["content"]) and
   page["lastPage"]==(i==first["totalPages"]-1),"BSE分页不完整")
  for r in page["content"]:
   require(r["xxfcbj"]=="2" and r["xxzqjb"]=="T","BSE分类不符")
   source_date=legacy.parse_date(r["xxjsrq"]);bse.append((r["xxzqdm"],source_date))
   add("BSE",r["xxzqdm"],r["xxzqjc"],r["fxssrq"],None,label,source_date,"bse")
  if page["lastPage"]:break
 require(len(bse)==first["totalElements"] and len({c for c,d in bse})==len(bse) and len({d for c,d in bse})==1,"BSE范围不一致")
 meta=json.loads(read("szse-roster"))[0]["metadata"]
 require(meta["name"]=="A股列表" and meta["tabkey"]=="tab1","SZSE名册类型不符")
 current=list(legacy.shenzhen_rows(read("szse-xlsx")))
 require(len(current)==meta["recordcount"],"SZSE名册行数与元数据不符")
 for board,code,name,listed,*_ in current:
  add("SZSE",code,name,listed,None,"szse-xlsx",meta["subname"].strip(),board)
 retired=workbook(read("szse-delisted-xlsx"),"终止上市",["证券代码","证券简称","上市日期","终止上市日期"])
 require(retired,"SZSE终止上市下载为空")
 for code,name,listed,retired_at in retired:
  add("SZSE",code,name,listed,retired_at,"szse-delisted-xlsx",None)
 raw=read("bse-holidays")
 calendar=bse_calendar(raw,known_at,references["bse-holidays"])
 return {"schemaVersion":1,"kind":"official-security-observations","knownAt":known_at,"rows":rows,"references":references,
  "counts":{"bseCurrent":len(bse),"szseCurrent":len(current),"szseDelisted":len(retired),"szseDelistedA":sum(not r[0].startswith("2") for r in retired),"szseDelistedB":sum(r[0].startswith("2") for r in retired)},
  "completeHistoricalUniverse":False,"canTrade":False,"canNotify":False,"researchOnly":True},calendar

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument("captured");p.add_argument("output")
 p.add_argument("--verify",action="store_true")
 a=p.parse_args()
 if a.verify:
  raw=Path(a.output).read_bytes();require(len(raw)<=2*1024*1024,"规范档案超限")
  obj=json.loads(raw);expected,cal=normalize(a.captured,obj["knownAt"])
  require(obj==expected,"原始证券回执与规范数据不符")
  print(json.dumps({"sha256":sha(raw),"knownAt":obj["knownAt"],"calendar":cal},ensure_ascii=False,separators=(",",":")))
  return
 dest=Path(a.output)
 require(dest.is_absolute() and "public" not in dest.parts and not dest.exists(),"输出须为新的私有绝对目录")
 for at in [dest,*dest.parents]:require(not at.is_symlink(),"输出不允许符号链接")
 now=int(dt.datetime.now(UTC).timestamp()*1000);bundle,calendar=normalize(a.captured,now)
 dest.mkdir(mode=0o700,parents=True)
 for name,obj in [("securities.json",bundle),("BSE-calendar.json",calendar)]:
  raw=json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode()
  with open(dest/name,"xb") as f:os.chmod(dest/name,0o600);f.write(raw);f.flush();os.fsync(f.fileno())
 print(json.dumps({"output":str(dest),"knownAt":now,"counts":bundle["counts"],"bseSessions":sum(r["open"] for r in calendar["sessions"]),"completeHistoricalUniverse":False},ensure_ascii=False))
if __name__=="__main__":main()
