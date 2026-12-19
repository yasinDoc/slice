// Glue between Atlassian data, storage and the pure engine.
import {
  buildRecord,
  adfToText,
  findSimilar,
  detectSignals,
  signalsForRecord,
  sliceProfile,
  assessProtocols,
  protocolTerms,
  buildRcaDraft,
  DEFENCES,
  summarize,
  recommend,
  buildSignalBrief,
  buildDigest,
  reportMonths,
  actionImpact,
  describeImpact,
  withCustomLasa,
  parseCustomPairs,
} from './engine/index.js';
import { getIssue, searchIssues, searchProtocols, visibleKeys, siteUrl } from './atlassian.js';
import { publishPage } from './demo.js';
import { saveRecord, getRecord, deleteRecord, allRecords, getSettings, getFeedback, allActionItems } from './store.js';

export function recordFromIssue(issue) {
  const record = buildRecord({
    key: issue.key,
    summary: issue.fields?.summary,
    description: adfToText(issue.fields?.description),
    created: issue.fields?.created,
    projectKey: issue.fields?.project?.key,
  });
  // Behind Jira issue security: its key is left out of comments, which anyone may read.
  if (issue.fields?.security) record.restricted = true;
  return record;
}

/** The hospital's own look-alike pairs from Settings (validated on save). */
export function customPairs(settings) {
  try {
    return parseCustomPairs(settings?.lasaPairs);
  } catch {
    return [];
  }
}

export async function isSafetyProject(projectKey) {
  const { projectKeys } = await getSettings();
  return projectKeys.includes(projectKey);
}

/** Slice's own action items live in the same project but are not safety reports. */
export const ACTION_LABEL = 'slice-action';
export const isActionItem = (issue) => (issue?.fields?.labels || []).includes(ACTION_LABEL);

/**
 * Index one issue (fetching it if needed). Returns the stored record, or null for
 * Slice action items, which are never treated as reports.
 */
export async function indexIssue(keyOrIssue) {
  const issue = typeof keyOrIssue === 'string' ? await getIssue(keyOrIssue) : keyOrIssue;
  if (isActionItem(issue)) {
    await deleteRecord(issue.key);
    return null;
  }
  const record = recordFromIssue(issue);
  await saveRecord(record);
  return record;
}

export const REINDEX_MAX = 1000;

/** Backfill every issue in the safety projects and drop records for deleted issues. */
export async function reindexAll({ max = REINDEX_MAX } = {}) {
  const { projectKeys } = await getSettings();
  // Newest first, so on a large project the recent reports (the ones signals use) are
  // always re-indexed. Older ones stay as the trigger indexed them.
  const issues = await searchIssues(`project in (${projectKeys.join(',')}) ORDER BY created DESC`, { max });
  const reports = issues.filter((i) => !isActionItem(i));
  // Save in parallel batches: one write at a time is too slow for large projects.
  for (let i = 0; i < reports.length; i += 10) {
    await Promise.all(reports.slice(i, i + 10).map((issue) => saveRecord(recordFromIssue(issue))));
  }
  const live = new Set(reports.map((i) => i.key));
  // Drop records from projects that are not (or no longer) safety projects. Records for
  // deleted issues are dropped only when the search saw the whole project: a report
  // beyond the cap is not deleted, just not re-indexed.
  const stale = (await allRecords()).filter(
    (r) => !projectKeys.includes(r.projectKey) || (!issues.truncated && !live.has(r.key))
  );
  for (const r of stale) await deleteRecord(r.key);
  return reports.length;
}

/** Thrown when an issue is outside the configured safety projects. */
export class NotWatchedError extends Error {
  constructor(projectKey) {
    super(`Slice is not watching project ${projectKey}. A Jira admin can add it in Slice settings.`);
    this.projectKey = projectKey;
  }
}

/** Only records from configured safety projects take part in matching and signals. */
export async function safetyRecords() {
  const { projectKeys } = await getSettings();
  return (await allRecords()).filter((r) => projectKeys.includes(r.projectKey));
}

export async function ensureRecord(key) {
  const projectKey = String(key).split('-')[0];
  if (!(await isSafetyProject(projectKey))) throw new NotWatchedError(projectKey);
  const record = (await getRecord(key)) || (await indexIssue(key));
  if (!record) throw new Error(`${key} is a Slice action item, not a safety report.`);
  return record;
}

/** Records the current user can see. Keeps results permission-aware. */
async function filterVisible(records) {
  if (!records.length) return records;
  const allowed = await visibleKeys(records.map((r) => r.key));
  return records.filter((r) => allowed.has(r.key));
}

const brief = (r) => ({
  key: r.key,
  date: r.eventDate,
  summary: r.summary,
  category: r.category,
  location: r.location,
  device: r.deviceModel || r.device,
  drug: r.drug,
  shift: r.shift,
  outcome: r.outcome,
  language: r.language || 'en',
});

export async function similarFor(key, { limit = 8, checkVisibility = true } = {}) {
  const record = await ensureRecord(key);
  const [records, feedback] = await Promise.all([safetyRecords(), getFeedback(key)]);
  let matches = findSimilar(record, records, { limit: limit * 2, exclude: feedback.notRelated });
  if (checkVisibility) {
    const visible = new Set((await filterVisible(matches.map((m) => m.record))).map((r) => r.key));
    matches = matches.filter((m) => visible.has(m.record.key));
  }
  return { record, matches: matches.slice(0, limit), records, hiddenCount: feedback.notRelated.length };
}

export async function signals({ location, category, days } = {}) {
  const settings = await getSettings();
  // Only reports the user can see, so counts and titles never hint at hidden ones.
  const records = await filterVisible(await safetyRecords());
  const today = new Date().toISOString().slice(0, 10);
  let list = detectSignals(records, {
    windowDays: days || settings.windowDays,
    minSignalCount: settings.minSignalCount,
    asOf: today,
  });
  if (location) list = list.filter((s) => (s.facets.location || '').includes(String(location).toLowerCase().replace(/\s+/g, '-')));
  if (category) list = list.filter((s) => s.facets.category === category);
  return list;
}

export async function protocolsFor(record) {
  try {
    return assessProtocols(await searchProtocols(protocolTerms(record)));
  } catch (e) {
    console.warn('protocol search failed', e.message);
    return [];
  }
}

/** Everything the issue panel needs in one call. */
export async function panelData(key) {
  const { record, matches, records, hiddenCount } = await similarFor(key, { limit: 6 });
  const settings = await getSettings();
  const opts = {
    windowDays: settings.windowDays,
    minSignalCount: settings.minSignalCount,
    asOf: new Date().toISOString().slice(0, 10),
  };
  // Find the signals, then recount them with only the reports this user can see. Checking
  // just the members keeps this to one small request, not a scan of the project.
  const memberKeys = new Set(signalsForRecord(record, records, opts).flatMap((s) => s.keys));
  const members = await filterVisible(records.filter((r) => memberKeys.has(r.key)));
  const sigs = signalsForRecord(record, members, opts);
  const protocols = await protocolsFor(record);
  const clusterSlices = sliceProfile([record, ...matches.map((m) => m.record)]);
  const recommendations = recommend(clusterSlices).slice(0, 4);
  return {
    recommendations,
    hiddenCount, // reports someone marked "Not related" to this one
    // Looking after staff involved in harm ("second victim" support).
    support:
      settings.supportNote && (record.outcome === 'harm' || record.outcome === 'severe-harm')
        ? { url: settings.supportUrl || null }
        : null,
    // Fixes that already have an action item from this report (text -> issue key),
    // so the panel shows "Created SAFE-70" instead of offering a duplicate.
    existingActions: await existingActionsFor(key, recommendations),
    record: {
      ...brief(record),
      factors: record.factors,
      lasa: withCustomLasa(record, customPairs(settings)).lasa || [],
      defences: record.defences.map((id) => DEFENCES.find((d) => d.id === id)?.label || id),
      redactions: record.redactions,
    },
    similar: matches.map((m) => ({ ...brief(m.record), score: m.score, reasons: m.reasons })),
    signal: sigs[0] ? { title: sigs[0].title, count: sigs[0].count, keys: sigs[0].keys, harmCount: sigs[0].harmCount } : null,
    slices: clusterSlices,
    ownSlices: sliceProfile([record]),
    protocols,
  };
}

export async function rcaDraft(key) {
  const { record, matches } = await similarFor(key, { limit: 10 });
  const protocols = await protocolsFor(record);
  return buildRcaDraft(record, matches, protocols);
}

export { brief };

/**
 * Everything Slice knows about one safety project: visible records, the dashboard
 * summary, and each signal's action items, their live status and impact.
 * asApp is for scheduled jobs, which have no user (no per-user visibility filter).
 */
async function projectSnapshot(projectKey, { asApp = false } = {}) {
  const settings = await getSettings();
  const all = (await allRecords()).filter((r) => r.projectKey === projectKey);
  let records = all;
  if (!asApp) {
    const allowed = await visibleKeys(all.map((r) => r.key));
    records = all.filter((r) => allowed.has(r.key));
  }
  const pairs = customPairs(settings);
  records = records.map((r) => withCustomLasa(r, pairs));
  const asOf = new Date().toISOString().slice(0, 10);
  const summary = summarize(records, { asOf, windowDays: settings.windowDays, minSignalCount: settings.minSignalCount });
  // Close the loop: action items created from reports in each signal, their status,
  // and whether the pattern recurred less after the first one.
  const stored = (await allActionItems()).filter((a) => String(a.from).startsWith(`${projectKey}-`));
  const statuses = await actionStatuses(projectKey, { asApp });
  // Slice's own records first; then action items found only in Jira (created before a
  // reinstall or a storage reset), rebuilt from their Jira link, so none drop off.
  const known = new Set(stored.map((a) => a.key));
  const items = [
    ...stored,
    ...[...statuses.entries()]
      .filter(([key, s]) => !known.has(key) && s.from)
      .map(([key, s]) => ({ key, from: s.from, text: s.text, strength: null, createdAt: s.createdAt })),
  ];
  const actions = items
    .filter((a) => statuses.has(a.key))
    .map((a) => ({ ...a, status: statuses.get(a.key).name, done: statuses.get(a.key).done, doneAt: statuses.get(a.key).doneAt }));
  const impacts = {};
  for (const s of summary.signals) {
    const mine = actions.filter((a) => s.keys.includes(a.from));
    s.actions = mine;
    if (mine.length) {
      const since = mine.map((a) => a.createdAt).sort()[0];
      const impact = actionImpact(records.filter((r) => s.keys.includes(r.key)), since, asOf);
      s.impact = { ...impact, text: describeImpact(impact) };
      impacts[s.id] = s.impact;
    }
  }
  return { settings, records, summary, actions, impacts, asOf };
}

/** Project-level overview for the Slice dashboard page (permission-aware). */
export async function dashboardData(projectKey) {
  const settings = await getSettings();
  if (!settings.projectKeys.includes(projectKey)) return { configured: false, projectKey, projectKeys: settings.projectKeys };
  const { summary, records } = await projectSnapshot(projectKey);
  return { configured: true, projectKey, months: reportMonths(records).slice(0, 6), ...summary };
}

/**
 * Publish (or update) the monthly safety learning digest for a project.
 * month defaults to the current month; asApp is used by the scheduled job.
 */
export async function publishDigest(projectKey, month, { asApp = false } = {}) {
  const settings = await getSettings();
  if (!settings.projectKeys.includes(projectKey)) throw new NotWatchedError(projectKey);
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? month : new Date().toISOString().slice(0, 7);
  const { records, actions, impacts } = await projectSnapshot(projectKey, { asApp });
  // A past month is judged as of its last day, using only reports up to that month, so
  // last month's digest does not count this month's reports.
  const isPast = m !== new Date().toISOString().slice(0, 7);
  const signals = detectSignals(records.filter((r) => String(r.eventDate).slice(0, 7) <= m), {
    asOf: isPast
      ? new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
    windowDays: settings.windowDays,
    minSignalCount: settings.minSignalCount,
  });
  const digest = buildDigest({ records, signals, actions, month: m, projectKey, baseUrl: await siteUrl(), impacts });
  const page = await publishPage(digest.title, digest.body, { update: true, asApp });
  return { ...page, title: digest.title, month: m, stats: digest.stats };
}

/** Publish a Confluence brief for one signal in a project. */
export async function publishSignalBrief(projectKey, signalId) {
  const settings = await getSettings();
  if (!settings.projectKeys.includes(projectKey)) throw new NotWatchedError(projectKey);
  const all = (await allRecords()).filter((r) => r.projectKey === projectKey);
  const allowed = await visibleKeys(all.map((r) => r.key));
  const records = all.filter((r) => allowed.has(r.key));
  const asOf = new Date().toISOString().slice(0, 10);
  const signal = detectSignals(records, { asOf, windowDays: settings.windowDays, minSignalCount: settings.minSignalCount }).find(
    (s) => s.id === signalId
  );
  if (!signal) throw new Error('That signal is no longer active. Refresh the dashboard.');
  const members = records.filter((r) => signal.keys.includes(r.key));
  const protocols = await protocolsFor(members[members.length - 1]);
  const baseUrl = await siteUrl();
  const brief = buildSignalBrief(signal, members, { asOf, protocols, baseUrl });
  const page = await publishPage(brief.title, brief.body);
  return { ...page, title: brief.title };
}

/** Every Slice action item in the project, from Jira: status, source report, text. */
async function actionStatuses(projectKey, { asApp = false } = {}) {
  const map = new Map();
  const issues = await searchIssues(`project in (${projectKey}) AND labels = slice-action ORDER BY created DESC`, {
    asUser: !asApp,
    fields: ['status', 'summary', 'created', 'issuelinks', 'statuscategorychangedate'],
    max: 500,
  });
  for (const i of issues) {
    // The report this action came from: its linked issue in the same project.
    const linked = (i.fields?.issuelinks || [])
      .map((l) => (l.inwardIssue || l.outwardIssue)?.key)
      .find((k) => k && k.startsWith(`${projectKey}-`));
    map.set(i.key, {
      name: i.fields?.status?.name || 'Unknown',
      done: i.fields?.status?.statusCategory?.key === 'done',
      doneAt: i.fields?.statuscategorychangedate || null,
      from: linked || null,
      text: i.fields?.summary || '',
      createdAt: i.fields?.created || null,
    });
  }
  return map;
}

/**
 * Fixes from this report that already have an action item (fix text -> issue key).
 * Uses Slice's own records, plus linked `slice-action` issues in Jira so the answer
 * survives a storage reset (e.g. reinstalling the app).
 */
async function existingActionsFor(key, recommendations) {
  const out = Object.fromEntries((await allActionItems()).filter((a) => a.from === key).map((a) => [a.text, a.key]));
  try {
    const linked = await searchIssues(`issue in linkedIssues("${key}") AND labels = slice-action`, {
      asUser: true,
      fields: ['summary'],
      max: 50,
    });
    for (const i of linked) {
      const summary = String(i.fields?.summary || '').replace(/…$/, '');
      const fix = recommendations.find((r) => r.text === summary || r.text.startsWith(summary));
      if (fix && !out[fix.text]) out[fix.text] = i.key;
    }
  } catch (e) {
    console.warn('linked action lookup failed', e.message);
  }
  return out;
}
