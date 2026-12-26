// Only the synchronous SHA-256 string path used by the mirrored membership
// verifier. Do not silently accept additional Node crypto operations.
import {sha256} from '@noble/hashes/sha2';
import {bytesToHex} from '@noble/hashes/utils';

export function createHash(algorithm) {
  if (algorithm !== 'sha256') throw new TypeError('Unsupported membership hash');
  const hash = sha256.create();
  return {
    update(value) {
      if (typeof value !== 'string') throw new TypeError('Expected membership text');
      hash.update(value);
      return this;
    },
    digest(format) {
      if (format !== 'hex') throw new TypeError('Expected hexadecimal digest');
      return bytesToHex(hash.digest());
    }
  };
}
