import './sample-quality.js';
import * as shared from './shortline-pressure.js';
const api = shared.default || globalThis.FayoShortlinePressureV1;
export const {
  chipHistory,
  mergePressureHistory,
  confirmedFact,
  addPressureRiskFacts,
  pressureLearningTags,
  renderPressure
} = api;
