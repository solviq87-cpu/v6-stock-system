from pathlib import Path
from datetime import datetime, timezone
import gzip, hashlib, io, json

ROOT = Path(__file__).resolve().parent
MANIFEST = ROOT / 'download-manifest.json'
sha = lambda data: hashlib.sha256(data).hexdigest()

def compress(data):
    stream = io.BytesIO()
    with gzip.GzipFile(filename='', mode='wb', fileobj=stream, mtime=0, compresslevel=9) as target:
        target.write(data)
    return stream.getvalue()

manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {
    'schemaVersion': 1, 'repository': 'solviq87-cpu/v6-stock-system',
    'expectedHead': 'd1b78cf9f704b63ecf7d75f7cb0793de29ac3f76',
    'expectedTree': '62cafd7ffbd2258464c6f21979b4db500975ebf2',
    'sourceFingerprint': '7758c1c24e2df205bfe639690b2bafe8d99b34fca3a3ac73c8b12196b8991c7b',
    'logRepresentation': 'Exact UTF-8 re-encoding of the complete decoded GitHub job log returned by the connector; BOM and line endings retained.',
    'files': []
}
known = {item['path']: item for item in manifest['files']}
processed = []
packets, chunks = [], {}
for packet_path in sorted((ROOT / 'spool').glob('*.json')):
    packet = json.loads(packet_path.read_text())
    if packet['kind'] == 'job-log-chunk':
        chunks.setdefault(packet['relativePath'], []).append((packet, packet_path))
    else:
        packets.append((packet, [packet_path]))
for relative_path, pieces in chunks.items():
    pieces.sort(key=lambda value: value[0]['chunkIndex'])
    count = pieces[0][0]['chunkCount']
    assert len(pieces) == count and [value[0]['chunkIndex'] for value in pieces] == list(range(count))
    assert all(value[0]['chunkCount'] == count for value in pieces)
    packet = {key: value for key, value in pieces[0][0].items() if key not in ['chunkCount', 'chunkIndex']}
    packet['kind'] = 'job-log'
    packet['content'] = ''.join(value[0]['content'] for value in pieces)
    packets.append((packet, [value[1] for value in pieces]))
for packet, packet_paths in packets:
    original = packet['content'].encode('utf-8')
    zipped = packet['kind'] == 'job-log'
    data = compress(original) if zipped else original
    relative = Path(packet['relativePath'])
    destination = (ROOT / relative).resolve()
    if not destination.is_relative_to(ROOT) or relative.is_absolute():
        raise RuntimeError('Unsafe evidence path')
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and destination.read_bytes() != data:
        raise RuntimeError('Refuse to overwrite different downloaded evidence: ' + str(relative))
    destination.write_bytes(data)
    stored = destination.read_bytes()
    decoded = gzip.decompress(stored) if zipped else stored
    assert decoded == original and sha(stored) == sha(data)
    if zipped:
        assert stored == compress(original) and stored[4:8] == b'\0\0\0\0' and not (stored[3] & 8)
    record = {key: value for key, value in packet.items() if key not in ['content', 'relativePath']}
    record.update(path=str(relative), originalBytes=len(original), originalSha256=sha(original),
                  encoding='gzip' if zipped else 'identity', storedBytes=len(stored), storedSha256=sha(stored),
                  decodedSha256=sha(decoded), decodedMatchesOriginal=True)
    known[str(relative)] = record
    processed.append({'path': str(relative), 'bytes': len(original), 'sha256': sha(original)})
    for packet_path in packet_paths:
        packet_path.unlink()
manifest['files'] = [known[key] for key in sorted(known)]
manifest['updatedAt'] = datetime.now(timezone.utc).isoformat()
MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'processed': processed, 'manifestFiles': len(manifest['files'])}, ensure_ascii=False))
