import strategy from './strategy.mjs';
import opportunity from './opportunity.mjs';
import pattern from './pattern.mjs';
import market from './market.mjs';
import resonance from './resonance.mjs';
import chart from './chart.mjs';
import risk from './risk.mjs';
import sector from './sector.mjs';
import delivery from './delivery.mjs';
import performance from './performance.mjs';
import health from './health.mjs';
// Static allowlist: replace a single module without replacing data producers.
export const renderers=Object.freeze({market,resonance,chart,risk,sector,delivery,performance,health,strategy,opportunity,pattern});
