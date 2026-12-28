import {fileURLToPath} from 'node:url';

const verifier = fileURLToPath(new URL('../src/vendor/research-context-evidence.js', import.meta.url));
const adapter = fileURLToPath(new URL('../src/browser-membership-hash.mjs', import.meta.url));
export const membershipBuild = {
  name: 'membership-hash',
  setup(build) {
    build.onResolve({filter: /^node:crypto$/}, args =>
      args.importer === verifier ? {path: adapter} : undefined);
  }
};
