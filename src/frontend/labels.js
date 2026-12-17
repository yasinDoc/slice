// Display labels shared by the report panel and the dashboard.

const OUTCOME = {
  'near-miss': { label: 'Near miss', appearance: 'success' },
  'no-harm': { label: 'Reached patient, no harm', appearance: 'moved' },
  harm: { label: 'Harm', appearance: 'removed' },
  'severe-harm': { label: 'Severe harm', appearance: 'removed' },
};

export const outcomeLabel = (o) => OUTCOME[o]?.label || o || '–';
export const outcomeAppearance = (o) => OUTCOME[o]?.appearance || 'default';

/** "ward-4b" -> "Ward 4B", "icu" -> "ICU". */
export const place = (loc) =>
  !loc ? null : loc.startsWith('ward-') ? `Ward ${loc.slice(5).toUpperCase()}` : loc.toUpperCase();
