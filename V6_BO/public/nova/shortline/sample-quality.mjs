import * as shared from './sample-quality.js';
const api = shared.default || globalThis.FayoSampleQualityV1;
export const {
  isTestSample,
  isLearningTestSample,
  sampleMatches,
  sampleEvidenceTime,
  evidenceVisibleAt,
  learningIdentityVisibleAt,
  settlementObservation,
  verifiedLearningObservation,
  uniqueEvidenceRows,
  candidateEvidenceReview,
  approvedModelEvidenceReview
} = api;
