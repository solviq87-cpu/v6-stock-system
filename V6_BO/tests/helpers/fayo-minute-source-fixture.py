"""Exercise the real CLI/atomic publisher with no SDK or outbound request."""
import datetime
import json
import os
import pathlib
import runpy
import subprocess
import sys
import time

base = pathlib.Path(sys.argv[1])
script = pathlib.Path(__file__).resolve().parents[2] / 'scripts/six-photo-sources.py'
api = runpy.run_path(str(script))
day = '2026-12-29'
root, roster = base / 'minutes', base / 'roster'
(roster / day).mkdir(parents=True)
source = roster / day / 'roster.json'
source.write_text(json.dumps({'receivedAt': 1798504270000}), encoding='utf8')
# The independent replay of the official 22-file archive is not a fixture.
# Keep this self-contained fixture limited to the two candidate symbols.
runpy.run_path = lambda _: {'verified_archive': lambda *args: {'600000': [], '000001': []}}
for key in ['V6_ISOLATED_BOOT_SMOKE', 'V6_LOCAL_READONLY_MARKET', 'V6_TRADING_CALENDAR_FILE']:
    os.environ.pop(key, None)
clock = 0
calls = []


class TestDate(datetime.datetime):
    @classmethod
    def now(cls, tz=None):
        return cls.fromtimestamp(clock / 1000, tz)


datetime.datetime = TestDate
time.time_ns = lambda: clock * 1000000
time.time = lambda: clock / 1000


def offline_worker(argv, **options):
    calls.append(argv)
    code = argv[argv.index('--code') + 1]
    if code == '600000' and len(calls) > 2:
        raise subprocess.TimeoutExpired('isolated-sdk', 1)
    row = dict(date=day, time='20261229101500000', code=('sh.' if code == '600000' else 'sz.') + code,
               open='10', high='12', low='9', close='11', volume='300', amount='3300', adjustflag='3')
    packet = {'status': 'returned', 'sdkVersion': '0.9.4',
              'data': {'columns': list(row), 'records': [row, dict(row, time='20261229102000000')], 'truncated': False}}
    return subprocess.CompletedProcess(argv, 0, (json.dumps(packet) + '\n').encode())


subprocess.run = offline_worker


def invoke(hhmmss, code='600000', *, blocked=False, flags=()):
    global clock
    clock = int(TestDate.fromisoformat(day + 'T' + hhmmss + '+08:00').timestamp() * 1000)
    sys.argv = [str(script), '--minute-only', str(root), '--roster-root', str(roster),
                '--code', code, '--start', day, '--end', day, *flags]
    before = len(calls)
    try:
        api['main']()
    except (PermissionError, ValueError, FileExistsError):
        assert blocked and len(calls) == before
    else:
        assert not blocked and len(calls) == before + 1


invoke('09:34:59', blocked=True)
invoke('10:16:00', '600001', blocked=True)
invoke('10:16:01', blocked=True, flags=('--interval-seconds', '15'))
invoke('10:16:02', blocked=True, flags=('--output', str(base / 'unrelated.json')))
os.environ['V6_LOCAL_READONLY_MARKET'] = '1'
invoke('10:16:03', blocked=True)
os.environ.pop('V6_LOCAL_READONLY_MARKET')
invoke('10:17:00')
invoke('10:17:08', '000001', blocked=True)
invoke('10:17:16', blocked=True)
invoke('10:17:20', '000001')
invoke('10:21:00')
invoke('10:21:45', blocked=True)
invoke('12:30:00', blocked=True)
assert len(calls) == 3
assert all(argv[argv.index('--worker') + 1] == 'baostock.minute' for argv in calls)
assert [argv[argv.index('--minute-slot') + 1] for argv in calls] == ['1015', '1015', '1020']
assert not (base / 'unrelated.json').exists()
