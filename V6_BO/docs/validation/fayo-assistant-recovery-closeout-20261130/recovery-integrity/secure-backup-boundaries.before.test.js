'use strict';
// Read-only production-code audit. All changed inputs are disposable synthetic files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const app = process.env.FAYO_AUDIT_APP_ROOT || '/workspace/scratch/d1231d228727/fayo-integrated/V6_BO';
const {backup} = require(path.join(app, 'scripts/disaster-recovery'));
const {encrypt, decrypt} = require(path.join(app, 'scripts/secure-backup'));
const password = 'synthetic-fixture-password-only';
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-secure-backup-audit-'));
  const input = path.join(dir, 'state.json'), saved = path.join(dir, 'backup');
  fs.writeFileSync(input, 'original', {mode:0o600});
  backup([input], saved);
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return {dir, input, saved, encrypted:path.join(dir, 'backup.enc')};
}
test('encrypt rejects source bytes substituted after manifest verification', t => {
  const x = fixture(t), target = path.join(x.saved, 'state.json');
  const read = fs.readFileSync; let changed = false, result = null, error = null;
  t.mock.method(fs, 'readFileSync', function(file, ...args) {
    // verify() uses its bounded readSync helper; this is encrypt()'s second read.
    if (file === target && !changed) { fs.writeFileSync(target, 'replaced'); changed = true; }
    return read.call(fs, file, ...args);
  });
  try { result = encrypt(x.saved, x.encrypted, password); } catch (caught) { error = caught; }
  finally { t.mock.restoreAll(); }
  let decryptRejected = null;
  if (fs.existsSync(x.encrypted)) {
    try { decrypt(x.encrypted, path.join(x.dir, 'roundtrip'), password); decryptRejected = false; }
    catch { decryptRejected = true; }
  }
  t.diagnostic(JSON.stringify({substitutionObserved:changed, encryptedReturned:result?.encrypted===true,
    artifactPublished:fs.existsSync(x.encrypted), decryptRejected}));
  assert.equal(changed, true);
  assert.ok(error, 'changed verified bytes must be rejected before publishing a claimed-success backup');
  assert.equal(fs.existsSync(x.encrypted), false);
});
test('encrypt rejects a symlinked output ancestor before writing', t => {
  const x = fixture(t), real = path.join(x.dir, 'real'), alias = path.join(x.dir, 'alias');
  fs.mkdirSync(real, {mode:0o700}); fs.symlinkSync(real, alias);
  let error = null, result = null;
  try { result = encrypt(x.saved, path.join(alias, 'backup.enc'), password); }
  catch (caught) { error = caught; }
  t.diagnostic(JSON.stringify({encryptedReturned:result?.encrypted===true,
    followedAncestor:fs.existsSync(path.join(real, 'backup.enc'))}));
  assert.ok(error, 'backup must reject an aliased destination rather than writing through it');
  assert.deepEqual(fs.readdirSync(real), []);
});
test('decrypt rejects a symlinked output ancestor before creating directories', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const real = path.join(x.dir, 'real'), alias = path.join(x.dir, 'alias');
  fs.mkdirSync(real, {mode:0o700}); fs.symlinkSync(real, alias);
  let error = null;
  try { decrypt(x.encrypted, path.join(alias, 'created-before-validation', 'restored'), password); }
  catch (caught) { error = caught; }
  t.diagnostic(JSON.stringify({restoreRejected:Boolean(error), directoriesLeft:fs.readdirSync(real)}));
  assert.ok(error);
  assert.deepEqual(fs.readdirSync(real), [], 'path rejection must precede any writes through the alias');
});
test('decrypt does not replace a destination created after its initial absence check', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const dest = path.join(x.dir, 'restored'), mkdtemp = fs.mkdtempSync;
  let createdInode = null, result = null, error = null;
  t.mock.method(fs, 'mkdtempSync', function(prefix, ...args) {
    const stage = mkdtemp.call(fs, prefix, ...args);
    if (String(prefix).includes('.restore-')) { fs.mkdirSync(dest, {mode:0o700}); createdInode = fs.lstatSync(dest).ino; }
    return stage;
  });
  try { result = decrypt(x.encrypted, dest, password); } catch (caught) { error = caught; }
  finally { t.mock.restoreAll(); }
  t.diagnostic(JSON.stringify({concurrentDestinationCreated:createdInode!==null,
    restoredReturned:result?.restored===true, destinationReplaced:fs.lstatSync(dest).ino!==createdInode}));
  assert.ok(error, 'a newly appeared restore destination is not an authorized publication target');
  assert.equal(fs.lstatSync(dest).ino, createdInode);
  assert.deepEqual(fs.readdirSync(dest), []);
});
test('normal encryption roundtrip and preexisting-target refusal remain valid controls', t => {
  const x = fixture(t), restored = path.join(x.dir, 'restored');
  assert.equal(encrypt(x.saved, x.encrypted, password).encrypted, true);
  assert.throws(() => encrypt(x.saved, x.encrypted, password));
  assert.throws(() => decrypt(x.encrypted, path.join(x.dir, 'wrong'), 'wrong-fixture-password-012345'));
  assert.equal(fs.existsSync(path.join(x.dir, 'wrong')), false);
  assert.equal(decrypt(x.encrypted, restored, password).restored, true);
  assert.equal(fs.readFileSync(path.join(restored, 'state.json'), 'utf8'), 'original');
  assert.equal(fs.statSync(restored).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(restored, 'state.json')).mode & 0o777, 0o600);
  assert.throws(() => decrypt(x.encrypted, restored, password));
});
