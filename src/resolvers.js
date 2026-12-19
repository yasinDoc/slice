// Resolver for the Jira issue panel (UI Kit).
import ResolverPkg from '@forge/resolver';
import { panelData, reindexAll, indexIssue, dashboardData, publishSignalBrief, publishDigest, isActionItem, NotWatchedError, isSafetyProject } from './analysis.js';
import { markNotRelated, clearNotRelated, getSettings, saveSettings, validateSettings, getActionItem } from './store.js';
import { getIssue, isJiraAdmin } from './atlassian.js';
import { createSafetyAction } from './actions.js';
import { loadDemoReports, loadDemoProtocols } from './demo.js';

// Works both bundled by Forge and under plain Node ESM (CommonJS interop).
const Resolver = ResolverPkg.default ?? ResolverPkg;
const resolver = new Resolver();

const issueKey = (req) => req.payload?.issueKey || req.context?.extension?.issue?.key;

resolver.define('getPanel', async (req) => {
  const key = issueKey(req);
  const issue = await getIssue(key, { asUser: true }); // permission check
  if (isActionItem(issue)) {
    const item = await getActionItem(key);
    return { actionItem: true, from: item?.from || null, strength: item?.strength || null };
  }
  try {
    return await panelData(key);
  } catch (e) {
    if (e instanceof NotWatchedError) return { notWatched: true, projectKey: e.projectKey };
    throw e;
  }
});

resolver.define('refresh', async (req) => {
  const key = issueKey(req);
  await getIssue(key, { asUser: true });
  if (!(await isSafetyProject(String(key).split('-')[0]))) return { notWatched: true, projectKey: String(key).split('-')[0] };
  await indexIssue(key);
  return panelData(key);
});

// Re-reads up to 1,000 reports as the app, so only admins may start it.
resolver.define('reindexAll', async () => {
  if (!(await isJiraAdmin())) throw new Error('Only Jira administrators can re-index reports.');
  return { indexed: await reindexAll() };
});

resolver.define('notRelated', async (req) => {
  const key = issueKey(req);
  await getIssue(key, { asUser: true });
  const otherKey = String(req.payload?.otherKey || '');
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(otherKey)) throw new Error('Missing report key.');
  await markNotRelated(key, otherKey);
  return panelData(key);
});

// Undo: bring back every report hidden with "Not related".
resolver.define('restoreRelated', async (req) => {
  const key = issueKey(req);
  await getIssue(key, { asUser: true });
  await clearNotRelated(key);
  return panelData(key);
});

// Create a linked Jira action item for an approved fix (runs as the user).
resolver.define('createAction', async (req) => {
  const key = issueKey(req);
  await getIssue(key, { asUser: true });
  const { text, strength, addresses } = req.payload || {};
  if (!text) throw new Error('Missing action text.');
  const res = await createSafetyAction({
    issueKey: key,
    summary: text.length > 120 ? `${text.slice(0, 117)}…` : text,
    fixText: text,
    description: `${text}\n\nAddresses: ${addresses || 'contributing factors in related reports'}.`,
    strength,
  });
  if (res.error) throw new Error(res.error);
  return res;
});

// Admin-only one-click demo setup: reports in the first safety project + protocol pages.
resolver.define('loadDemo', async () => {
  if (!(await isJiraAdmin())) throw new Error('Only Jira administrators can load demo data.');
  const { projectKeys } = await getSettings();
  const reports = await loadDemoReports(projectKeys[0]);
  let protocols;
  try {
    protocols = await loadDemoProtocols();
  } catch (e) {
    protocols = { error: e.message };
  }
  const indexed = await reindexAll();
  return { project: projectKeys[0], reports, protocols, indexed };
});

resolver.define('publishBrief', async (req) => {
  const projectKey = req.payload?.projectKey || req.context?.extension?.project?.key;
  const signalId = req.payload?.signalId;
  if (!projectKey || !signalId) throw new Error('Missing project or signal.');
  return publishSignalBrief(projectKey, signalId);
});

resolver.define('publishDigest', async (req) => {
  const projectKey = req.payload?.projectKey || req.context?.extension?.project?.key;
  if (!projectKey) throw new Error('Open Slice from a project.');
  return publishDigest(projectKey, req.payload?.month);
});

resolver.define('getDashboard', async (req) => {
  const projectKey = req.payload?.projectKey || req.context?.extension?.project?.key;
  if (!projectKey) throw new Error('Open Slice from a project.');
  const [data, isAdmin] = await Promise.all([dashboardData(projectKey), isJiraAdmin()]);
  return { ...data, isAdmin };
});

resolver.define('getSettings', async () => ({ settings: await getSettings(), isAdmin: await isJiraAdmin() }));

resolver.define('saveSettings', async (req) => {
  if (!(await isJiraAdmin())) throw new Error('Only Jira administrators can change Slice settings.');
  const saved = await saveSettings(validateSettings(req.payload || {}));
  return { settings: saved, isAdmin: true };
});

export const handler = resolver.getDefinitions();
