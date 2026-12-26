"""Collect one dated public A-share listing snapshot. Python standard library only."""
import argparse
import datetime as dt
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from email.utils import parsedate_to_datetime

CHINA = dt.timezone(dt.timedelta(hours=8))
SSE = 'https://query.sse.com.cn/sseQuery/commonQuery.do'
SZSE = 'https://www.szse.cn/api/report/ShowReport'
BSE = 'https://www.bse.cn/nqxxController/nqxxCnzq.do'
NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
INVALID_ARCHIVE = (OSError, ValueError, KeyError, IndexError, TypeError, RuntimeError,
                   OverflowError, EOFError, zipfile.BadZipFile, ET.ParseError)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def xml_member(archive, name):
    require(archive.getinfo(name).file_size <= 32_000_000, 'oversize workbook member')
    xml = archive.read(name)
    require(b'<!DOCTYPE' not in xml and b'<!ENTITY' not in xml, 'invalid workbook')
    return ET.fromstring(xml)


def _shares(text):
    # This workbook declares actual shares, including irregular lots. Never
    # guess the scale of a decimal, a suffix, or a malformed thousands group.
    if not isinstance(text, str) or not re.fullmatch(r'[1-9](?:[0-9]{0,15}|[0-9]{0,2}(?:,[0-9]{3}){1,5})', text):
        return None
    n = int(text.replace(',', ''))
    return n if n <= 9007199254740991 else None


def shenzhen_rows(body, *, float_shares=None):
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        sheet = xml_member(archive, 'xl/workbook.xml').find(f'{NS}sheets/{NS}sheet')
        require(sheet is not None and sheet.get('name') == 'A股列表', 'unexpected workbook')
        shared = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            shared = [''.join(item.itertext()) for item in xml_member(archive, 'xl/sharedStrings.xml')]
        data = xml_member(archive, 'xl/worksheets/sheet1.xml').find(f'{NS}sheetData')
        header = {}
        for row in data:
            cells = {}
            ambiguous = set()
            for cell in row:
                column = re.fullmatch(r'([A-Z]+)[0-9]+', cell.attrib['r'])[1]
                if (column in cells or cell.find(f'{NS}f') is not None or
                        cell.get('t') not in (None, 'n', 's', 'inlineStr', 'str')):
                    ambiguous.add(column)
                value = cell.findtext(f'{NS}v', '')
                if cell.get('t') == 's':
                    if not re.fullmatch(r'[0-9]+', value):
                        ambiguous.add(column)
                    value = shared[int(value)]
                elif cell.get('t') == 'inlineStr':
                    value = ''.join(part.text or '' for part in cell.iter(f'{NS}t'))
                cells[column] = value
            if not header:
                header = {value: key for key, value in cells.items()}
                capital = ('A股代码', 'A股总股本', 'A股流通股本')
                has_capital = float_shares is not None and all(
                    list(cells.values()).count(k) == 1 and header[k] not in ambiguous for k in capital)
            else:
                if has_capital and not any(header[k] in ambiguous for k in capital):
                    total, issued = (_shares(cells.get(header[k])) for k in capital[1:])
                    if total and issued and issued <= total:
                        float_shares[cells[header[capital[0]]]] = issued
                yield [cells[header[key]] for key in ('板块', 'A股代码', 'A股简称', 'A股上市日期')]


def parse_date(value):
    if re.fullmatch(r'[0-9]{8}', value):
        return dt.datetime.strptime(value, '%Y%m%d').date().isoformat()
    return dt.date.fromisoformat(value).isoformat()


def collect(day, read, *, float_shares=None, bse_shares=None):
    securities, excluded, seen = {}, [], set()

    def add(board, code, name, listed, delisted=None):
        require(isinstance(code, str) and re.fullmatch(r'[0-9]{6}', code) and name.strip(), 'invalid security')
        listed = parse_date(listed)
        if delisted and delisted != '-':
            delisted = parse_date(delisted)
        else:
            delisted = None
        require(code not in seen, 'duplicate security ' + code)
        seen.add(code)
        if listed > day or delisted and delisted <= day:
            excluded.append([code, 'outside-listing-interval'])
        elif board == '科创板' and code.startswith('689'):
            excluded.append([code, '科创板存托凭证'])
        else:
            securities[code] = [board, name.strip(), listed, delisted]

    for label, category, board, exchange_board in [('sse-main', '1', '沪市主板', '1'), ('sse-star', '8', '科创板', '2')]:
        params = {'sqlId': 'COMMON_SSE_CP_GPJCTPZ_GPLB_GP_L', 'COMPANY_STATUS': '2,4,5,7,8',
                  'STOCK_TYPE': category, 'isPagination': 'true', 'pageHelp.pageSize': '10000',
                  'pageHelp.pageNo': '1', 'pageHelp.beginPage': '1', 'pageHelp.endPage': '1',
                  'type': 'inParams', 'STOCK_CODE': '', 'CSRC_CODE': '', 'REG_PROVINCE': ''}
        data = json.loads(read(label, SSE, params, False, 'https://www.sse.com.cn/assortment/stock/list/share/'))
        page, rows = data['pageHelp'], data['result']
        require(page['pageCount'] == page['pageNo'] == 1 and len(rows) == page['total'] > 0, 'incomplete SSE listing')
        for item in rows:
            require(item['STOCK_TYPE'] == category and item['LIST_BOARD'] == exchange_board, 'wrong SSE board')
            add(board, item['A_STOCK_CODE'], item['SEC_NAME_CN'], item['LIST_DATE'], item['DELIST_DATE'])

    params = {'SHOWTYPE': 'JSON', 'CATALOGID': '1110', 'TABKEY': 'tab1', 'PAGENO': '1'}
    refer = 'https://www.szse.cn/market/product/stock/list/index.html'
    meta = json.loads(read('szse-meta', SZSE + '/data', params, False, refer))[0]['metadata']
    require(meta['name'] == 'A股列表' and meta['subname'].strip() == day and meta['tabkey'] == 'tab1', 'stale SZSE report')
    rows = list(shenzhen_rows(read('szse', SZSE, {'SHOWTYPE': 'xlsx', 'CATALOGID': '1110', 'TABKEY': 'tab1'}, False, refer), float_shares=float_shares))
    require(len(rows) == meta['recordcount'] > 0, 'incomplete SZSE workbook')
    for board, code, name, listed in rows:
        add({'主板': '深市主板', '创业板': '创业板'}[board], code, name, listed)

    index, received, pages, total = 0, 0, None, None
    while pages is None or index < pages:
        form = {'page': str(index), 'typejb': 'T', 'xxfcbj[]': '2', 'xxzqdm': '', 'sortfield': 'xxzqdm', 'sorttype': 'asc'}
        body = read('bse' if not index else f'bse-{index}', BSE, form, True, 'https://www.bse.cn/nq/listedcompany.html')
        match = re.fullmatch(rb'\s*null\((.*)\);?\s*', body, re.S)
        require(match, 'invalid BSE page')
        page = json.loads(match[1])[0]
        if index == 0:
            pages, total = page['totalPages'], page['totalElements']
            require(0 < pages <= 500 and total > 0, 'invalid BSE totals')
        require(page['number'] == index and page['totalPages'] == pages and page['totalElements'] == total and
                len(page['content']) == page['numberOfElements'] > 0 and page['lastPage'] == (index == pages - 1), 'incomplete BSE page')
        for item in page['content']:
            require(item['xxjsrq'] == day.replace('-', '') and item['xxzqjb'] == 'T' and item['xxfcbj'] == '2', 'wrong BSE scope')
            code = item['xxzqdm']
            add('北交所', code, item['xxzqjc'], item['fxssrq'])
            # BSE listed-company response. Field semantics cross-checked with
            # AKShare 1.20.81, stock/issue/stock_info.py, stock_info_bj_name_code.
            # Preserve page lineage. No rounding or inference from market value.
            if bse_shares is not None and code in securities and re.fullmatch(r'92[0-9]{4}', code):
                issued, total_shares = item.get('xxfxsgb'), item.get('xxzgb')
                if (type(issued) is int and type(total_shares) is int
                        and 0 < issued <= total_shares <= 9007199254740991):
                    label = 'bse' if not index else f'bse-{index}'
                    bse_shares.setdefault(label, {})[code] = issued
        received += len(page['content'])
        index += 1
    require(received == total, 'incomplete BSE listing')
    return dict(sorted(securities.items())), excluded


def membership_digest(members):
    ordered = json.dumps(sorted(members.items()), ensure_ascii=False, separators=(',', ':'))
    return hashlib.sha256(ordered.encode()).hexdigest()


def verified_archive(directory, day, *, szse=None, bse=None):
    manifest = json.loads((directory / 'roster.json').read_text(encoding='utf-8'))
    require(manifest['schema'] == 1 and manifest['day'] == day, 'wrong archive date or schema')
    received = dt.datetime.fromtimestamp(manifest['receivedAt'] / 1000, CHINA)
    require(received.date().isoformat() == day, 'wrong archive acquisition day')
    sources = {entry['label']: entry for entry in manifest['sources']}
    require(len(sources) == len(manifest['sources']), 'duplicate source receipt')

    def read(label, url, params, post, refer):
        entry = sources.pop(label)
        observed = dt.datetime.fromisoformat(entry['receivedAt'])
        require(observed.tzinfo is not None and observed.astimezone(CHINA).date().isoformat() == day
                and int(observed.timestamp()*1000) <= manifest['receivedAt'], 'source acquisition time mismatch')
        require(entry['url'] == url and entry['params'] == params and entry['method'] == ('POST' if post else 'GET'),
                'archive request mismatch')
        with gzip.open(directory / (label + '.gz'), 'rb') as stream:
            raw = stream.read(8_000_001)
        require(len(raw) <= 8_000_000, 'oversize archived source')
        require(hashlib.sha256(raw).hexdigest() == entry['sha256'], 'source checksum mismatch')
        return raw

    workbook = sources.get('szse')
    shares = {} if szse is not None else None
    pages = {} if bse is not None else None
    receipts = sources.copy()
    members, excluded = collect(day, read, float_shares=shares, bse_shares=pages)
    require(not sources and members == manifest['securities'] and excluded == manifest['excluded'], 'archive membership mismatch')
    if 'securitiesSha256' in manifest:
        require(manifest['securitiesSha256'] == membership_digest(members), 'archive membership digest mismatch')
    if bse is not None:
        for label, stocks in pages.items():
            bse[label] = dict(sourceHash=receipts[label]['sha256'], receivedAt=receipts[label]['receivedAt'],
                              shares=stocks)
    if szse is not None:
        szse.update(sourceHash=workbook['sha256'], receivedAt=workbook['receivedAt'],
                    shares={code: n for code, n in shares.items() if code in members})
    return members


def listing_changes(root, day, members):
    days = sorted((p for p in root.iterdir() if re.fullmatch(r'\d{4}-\d{2}-\d{2}', p.name) and p.name < day), reverse=True)
    if not days:
        return {'status': 'no-prior-archive'}
    previous = days[0]
    try:
        prior = verified_archive(previous, previous.name)
    except INVALID_ARCHIVE:
        return {'status': 'prior-unverified', 'previousDay': previous.name}
    added = sorted(members.keys() - prior.keys())
    removed = sorted(prior.keys() - members.keys())
    unexplained_added = [c for c in added if members[c][2] <= previous.name]
    unexplained_removed = [c for c in removed if not prior[c][3] or prior[c][3] > day]
    return {'status': 'differences-pending' if unexplained_added or unexplained_removed else 'reconciled',
            'previousDay': previous.name, 'added': added, 'removed': removed,
            'unexplainedAdded': unexplained_added, 'unexplainedRemoved': unexplained_removed}


def archive(root, day, recover=False):
    root.mkdir(parents=True, exist_ok=True)
    target = root / day
    old_identity = None
    if target.is_dir():
        if not recover:
            return
        try:
            verified_archive(target, day)
            return
        except INVALID_ARCHIVE:
            old_identity = target.stat().st_ino
    staging = Path(tempfile.mkdtemp(dir=root, prefix='.collect-'))
    receipts = []

    def read(label, url, params, post, refer):
        if post and label != 'bse':
            time.sleep(1)
        query = urllib.parse.urlencode(params)
        request = urllib.request.Request(url if post else url + '?' + query, data=query.encode() if post else None,
                                         headers={'Referer': refer, 'User-Agent': 'FAYO public listing verification'})
        with urllib.request.urlopen(request, timeout=15) as response:
            body = response.read(8_000_001)
            source_day = parsedate_to_datetime(response.headers['Date']).astimezone(CHINA).date().isoformat()
        stamp = dt.datetime.now(CHINA)
        require(len(body) <= 8_000_000 and source_day == day == stamp.date().isoformat(), 'oversize or different-day response')
        (staging / (label + '.gz')).write_bytes(gzip.compress(body, mtime=0))
        receipts.append(dict(label=label, url=url, method='POST' if post else 'GET', params=params,
                             receivedAt=stamp.isoformat(), sha256=hashlib.sha256(body).hexdigest()))
        return body
    try:
        securities, excluded = collect(day, read)
        payload = dict(schema=1, day=day, receivedAt=int(time.time()*1000), sources=receipts,
                       securities=securities, excluded=excluded, changes=listing_changes(root, day, securities),
                       securitiesSha256=membership_digest(securities))
        (staging / 'roster.json').write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        if old_identity is not None and target.is_dir() and target.stat().st_ino == old_identity:
            from uuid import uuid4
            preserved = root / ('.preserved-' + day + '-' + uuid4().hex)
            os.rename(target, preserved)
            try:
                os.rename(staging, target)
            except OSError:
                if not target.exists():
                    os.rename(preserved, target)
                raise
            return
        try:
            os.rename(staging, target)
        except OSError:
            if not (target / 'roster.json').is_file():
                raise
    finally:
        if staging.exists():
            shutil.rmtree(staging)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--recover', action='store_true')
    parser.add_argument('--verify-day', type=dt.date.fromisoformat, help='replay an existing dated archive offline')
    parser.add_argument('--szse-capital', action='store_true', help='include verified SZSE and BSE float where available during offline verification')
    args = parser.parse_args()
    if args.szse_capital and not args.verify_day:
        parser.error('--szse-capital requires --verify-day')
    if args.verify_day:
        day = args.verify_day.isoformat()
        capital = {} if args.szse_capital else None
        beijing = {} if args.szse_capital else None
        digest = membership_digest(verified_archive(args.directory / day, day, szse=capital, bse=beijing))
        print(json.dumps({'digest': digest, 'szse': capital, 'bse': beijing},
                         separators=(',', ':')) if args.szse_capital else digest)
    else:
        archive(args.directory, dt.datetime.now(CHINA).date().isoformat(), recover=args.recover)
