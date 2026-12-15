"""Join *stored* research statuses to the twelve dates. No signal or price evaluation."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path

folder = Path(__file__).parent
archive = folder.parent.parent
dates = [x['date'] for x in json.loads((folder/'result.json').read_bytes())['days']]
sources = {}


def load(name):
    raw = (archive/name).read_bytes()
    sources[name] = {'sha256': sha256(raw).hexdigest()}
    return json.loads(raw)


for file, field, tag, value in [
    ('linked-three-20261212.json', 'research', 'id', 'status'),
    ('ablation500-20261212.json', 'variants', 'baselineId', 'baselineStatus'),
    ('native-pattern-window-baseline-result.json', 'patterns', 'id', 'status'),
    ('risk-pattern-window-baseline-result.json', 'predicateStates', 'id', 'state')
]:
    doc = load(file)
    samples = {}
    counts = defaultdict(Counter)
    for row in doc.get('actual', doc)['rows']:
        day = row['date']
        if day not in dates:
            continue
        if day in samples:
            raise ValueError('duplicate date')
        samples[day] = {}
        for item in row[field]:
            identity = item[tag]
            status = item[value]
            if identity in samples[day]:
                # There are two counterfactual variants for each baseline.
                if field != 'variants' or samples[day][identity] != status:
                    raise ValueError('inconsistent rows')
                continue
            samples[day][identity] = status
            counts[identity][status] += 1
    sources[file].update(field=field, identifier=tag, predicate=value, dates=list(samples), counts=counts)

file = 'learning-recovery-live-20261212.json'
facts = load(file)
sources[file].update(fullArchiveOnly=True, securities=facts['securities'], bars=facts['bars'], systems=facts['strategies'])
print(json.dumps({'dates': dates, 'sources': sources}, ensure_ascii=False, indent=2))
