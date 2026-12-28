// Isolated MUSE writes exercise the same session registry as the server.
// Only the transport is mocked. The real HTTP boundary verifies its own token.
import { createSessionTrustAuthority } from '../public/nova/muse-wiring-envelope.mjs';

export function ownerWriteSession(sub = 'fixture-owner') {
  const sessionAuthority = createSessionTrustAuthority();
  const session = sessionAuthority.register({
    sub, role: 'edit', sid: 's-' + sub, expiresAt: Date.now() + 1e6,
  });
  return { session, sessionAuthority };
}
