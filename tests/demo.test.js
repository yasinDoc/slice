// Tests the one-click demo loader against a fake Jira/Confluence that remembers
// what was created, so a second run must not duplicate anything.
import { test, mock, before } from 'node:test';
import assert from 'node:assert/strict';
import seed from '../src/demo-data.js';

const issues = [];
const pages = [];
const comments = [];
const labels = [];
let spaceExists = false;
let confluenceDown = false;
let isAdmin = true;
const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

const product = {
  async requestJira(path, init = {}) {
    const p = String(path);
    if (p.startsWith('/rest/api/3/mypermissions')) return json({ permissions: { ADMINISTER: { havePermission: isAdmin } } });
    if (p === '/rest/api/3/serverInfo') return json({ baseUrl: 'https://site.atlassian.net' });
    if (p === '/rest/api/3/project/SAFE') {
      return json({ issueTypes: [{ id: '1', name: 'Sub-task', subtask: true }, { id: '2', name: 'Task', subtask: false }] });
    }
    if (p === '/rest/api/3/issue/bulkfetch') {
      const { issueIdsOrKeys } = JSON.parse(init.body);
      const known = new Set(issues.map((i) => i.key));
      return json({ issues: issueIdsOrKeys.filter((k) => known.has(k)).map((key) => ({ key })), issueErrors: [] });
    }
    if (p === '/rest/api/3/search/jql') {
      const { jql } = JSON.parse(init.body);
      const label = jql.match(/labels = ([a-z-]+)/)?.[1];
      let list = label ? issues.filter((i) => (i.fields.labels || []).includes(label)) : issues;
      const linkedTo = jql.match(/linkedIssues\("([A-Z]+-\d+)"\)/)?.[1];
      if (linkedTo) list = list.filter((i) => (i.links || []).includes(linkedTo));
      return json({ issues: list });
    }
    if (p === '/rest/api/3/issue' && init.method === 'POST') {
      const f = JSON.parse(init.body).fields;
      const key = `SAFE-${issues.length + 1}`;
      issues.push({ key, fields: { ...f, project: { key: 'SAFE' }, status: { name: 'To Do', statusCategory: { key: 'new' } } } });
      return json({ key }, 201);
    }
    if (/^\/rest\/api\/3\/issue\/SAFE-\d+\/comment$/.test(p)) {
      comments.push({ key: p.match(/SAFE-\d+/)[0], text: JSON.stringify(JSON.parse(init.body).body) });
      return json({ id: String(comments.length) }, 201);
    }
    if (p === '/rest/api/3/issueLink') {
      const { inwardIssue, outwardIssue } = JSON.parse(init.body);
      const out = issues.find((x) => x.key === outwardIssue.key);
      if (out) {
        out.links = [...(out.links || []), inwardIssue.key];
        out.fields.issuelinks = [...(out.fields.issuelinks || []), { inwardIssue: { key: inwardIssue.key } }];
      }
      return json({}, 201);
    }
    if (/^\/rest\/api\/3\/issue\/SAFE-\d+$/.test(p) && init.method === 'PUT') {
      const i = issues.find((x) => x.key === p.match(/SAFE-\d+/)[0]);
      Object.assign(i.fields, JSON.parse(init.body).fields);
      return json(null, 204);
    }
    if (/^\/rest\/api\/3\/issue\/SAFE-\d+\?/.test(p)) {
      const k = p.match(/SAFE-\d+/)[0];
      const i = issues.find((x) => x.key === k);
      return i ? json(i) : json({}, 404);
    }
    if (p === '/rest/api/3/issue/bulk') {
      const { issueUpdates } = JSON.parse(init.body);
      assert.ok(issueUpdates.length <= 50);
      const made = issueUpdates.map((u) => {
        assert.equal(u.fields.issuetype.id, '2', 'uses the Task type, not a sub-task');
        const key = `SAFE-${issues.length + 1}`;
        issues.push({ key, fields: { ...u.fields, project: { key: 'SAFE' }, created: '2026-11-24T00:00:00Z' } });
        return { key };
      });
      return json({ issues: made, errors: [] }, 201);
    }
    throw new Error(`unexpected Jira call ${p}`);
  },
  async requestConfluence(path, init = {}) {
    const p = String(path);
    if (p === '/wiki/api/v2/spaces?keys=CLINPROT') return json({ results: spaceExists ? [{ id: '42', key: 'CLINPROT' }] : [] });
    if (p === '/wiki/api/v2/spaces' && init.method === 'POST') {
      assert.equal(JSON.parse(init.body).key, 'CLINPROT');
      spaceExists = true;
      return json({ id: '42', key: 'CLINPROT' });
    }
    if (confluenceDown) return json({ message: 'Service unavailable' }, 500);
    if (p.startsWith('/wiki/api/v2/spaces/42/pages')) {
      const title = new URLSearchParams(p.split('?')[1]).get('title');
      const list = pages
        .filter((x) => !title || x.title === title)
        .map((x) => ({ id: x.id, title: x.title, version: { number: x.version || 1 }, _links: { webui: `/spaces/CLINPROT/pages/${x.id}` } }));
      return json({ results: list, _links: { base: 'https://site.atlassian.net/wiki' } });
    }
    if (p === '/wiki/api/v2/pages' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      assert.equal(body.spaceId, '42');
      const id = String(pages.length + 1);
      pages.push({ ...body, id });
      return json({ id, _links: { base: 'https://site.atlassian.net/wiki', webui: `/spaces/CLINPROT/pages/${id}` } });
    }
    if (/^\/wiki\/api\/v2\/pages\/\d+$/.test(p) && init.method === 'PUT') {
      const body = JSON.parse(init.body);
      const page = pages.find((x) => x.id === p.split('/').pop());
      assert.equal(body.version.number, (page.version || 1) + 1, 'update must bump the version');
      Object.assign(page, { body: body.body, version: body.version.number });
      return json({ id: page.id, _links: { base: 'https://site.atlassian.net/wiki', webui: `/spaces/CLINPROT/pages/${page.id}` } });
    }
    if (p.startsWith('/wiki/rest/api/content/search')) return json({ results: [] });
    if (/^\/wiki\/rest\/api\/content\/\d+\/label$/.test(p)) {
      labels.push(JSON.parse(init.body)[0].name);
      return json({ results: [] });
    }
    throw new Error(`unexpected Confluence call ${p}`);
  },
};

const store = new Map();
mock.module('@forge/api', {
  namedExports: {
    asApp: () => product,
    asUser: () => product,
    route: (s, ...v) => s.reduce((a, str, i) => a + str + (i < v.length ? v[i] : ''), ''),
  },
});
mock.module('@forge/kvs', {
  namedExports: {
    WhereConditions: { beginsWith: (v) => ({ beginsWith: v }) },
    kvs: {
      get: async (k) => store.get(k),
      set: async (k, v) => void store.set(k, v),
      delete: async (k) => void store.delete(k),
      query() {
        let prefix = '';
        const q = {
          where: (_f, c) => ((prefix = c.beginsWith), q),
          limit: () => q,
          cursor: () => q,
          getMany: async () => ({ results: [...store].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })) }),
        };
        return q;
      },
    },
  },
});

let app;
before(async () => {
  app = await import('../src/index.js');
});
const loadDemo = () => app.panelResolver({ call: { functionKey: 'loadDemo', payload: {} }, context: {} }).then((r) => r?.body ?? r);

test('non-admins cannot load demo data', async () => {
  isAdmin = false;
  await assert.rejects(loadDemo(), /administrators/);
  isAdmin = true;
  assert.equal(issues.length, 0);
});

test('loads reports, protocol space and pages, then indexes them', async () => {
  const res = await loadDemo();
  assert.equal(res.reports.created, seed.reports.length);
  assert.equal(res.protocols.created, seed.protocols.length);
  assert.equal(res.protocols.spaceCreated, true);
  assert.equal(res.indexed, seed.reports.length);
  assert.deepEqual(labels, seed.protocols.map(() => 'protocol'));
  assert.ok(store.has('report:SAFE-1'));
  // Demo dates move forward, so the newest report is 3 days old whenever the demo is loaded.
  const newest = [...store.values()].filter((r) => r?.eventDate).map((r) => r.eventDate).sort().pop();
  assert.equal(newest, new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10));
});

test('running it again creates nothing new, and refreshes dates that went stale', async () => {
  const { shiftDates, demoOffsetDays } = await import('../src/demo.js');
  assert.equal(shiftDates('Date of event: 2026-11-19. Seen 2026-02-28.', 2), 'Date of event: 2026-11-21. Seen 2026-03-02.');
  assert.equal(demoOffsetDays(new Date('2026-11-01T12:00:00Z')), 0, 'never moves dates backwards');
  assert.equal(demoOffsetDays(new Date('2026-11-25T12:00:00Z')), 3);
  // Make one report look like it was loaded long ago.
  const old = issues[0];
  old.fields.description = JSON.parse(JSON.stringify(old.fields.description).replace(/Date of event: \d{4}-\d{2}-\d{2}/, 'Date of event: 2026-01-01'));
  const res = await loadDemo();
  assert.equal(res.reports.refreshed, 1);
  assert.equal((await loadDemo()).reports.refreshed, 0);
  assert.equal(res.reports.created, 0);
  assert.equal(res.reports.skipped, seed.reports.length);
  assert.equal(res.protocols.created, 0);
  assert.equal(issues.length, seed.reports.length);
  assert.equal(pages.length, seed.protocols.length);
});

test('publishes a signal brief to Confluence once, then links to it', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const dash = await call('getDashboard', { projectKey: 'SAFE' });
  const pump = dash.signals.find((s) => /VitaFlow 300/.test(s.title));
  assert.ok(pump, JSON.stringify(dash.signals.map((s) => s.title)));
  const before = pages.length;
  const first = await call('publishBrief', { projectKey: 'SAFE', signalId: pump.id });
  assert.equal(first.created, true);
  assert.match(first.url, /^https:\/\/site\.atlassian\.net\/wiki\/spaces\/CLINPROT\/pages\/\d+$/);
  const page = pages.at(-1);
  assert.match(page.title, /^Safety signal brief: .*VitaFlow 300/);
  assert.ok(page.body.value.includes('https://site.atlassian.net/browse/SAFE-1'));
  const again = await call('publishBrief', { projectKey: 'SAFE', signalId: pump.id });
  assert.equal(again.created, false);
  assert.equal(pages.length, before + 1);
  await assert.rejects(call('publishBrief', { projectKey: 'SAFE', signalId: 'nope' }), /no longer active/);
});

test('Rovo actions: signals include an id the publish action accepts', async () => {
  const res = await app.getSafetySignals({});
  const pump = res.signals.find((s) => /VitaFlow 300/.test(s.title));
  assert.ok(pump.signalId && pump.projectKey === 'SAFE', JSON.stringify(pump));
  const out = await app.publishSignalBriefAction({ signalId: pump.signalId, projectKey: pump.projectKey });
  assert.ok(!out.error, out.error);
  assert.equal(out.alreadyExisted, true, 'brief from the previous test is reused');
  assert.match(out.url, /CLINPROT/);
  const bad = await app.publishSignalBriefAction({});
  assert.match(bad.error, /signalId is required/);
});

test('dashboard shows actions created from a signal, their status and impact', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const made = await call('createAction', { issueKey: 'SAFE-5', text: 'Enforce smart-pump hard limits', strength: 'strong', addresses: 'Wrong rate programmed' });
  assert.ok(made.created);
  assert.ok(store.has(`action:${made.created}`));
  const dash = await call('getDashboard', { projectKey: 'SAFE' });
  const pump = dash.signals.find((s) => /VitaFlow 300/.test(s.title));
  assert.equal(pump.actions.length, 1);
  assert.equal(pump.actions[0].key, made.created);
  assert.equal(pump.actions[0].status, 'To Do');
  assert.equal(pump.actions[0].strength, 'strong');
  assert.equal(pump.impact.verdict, 'too-early');
  assert.match(pump.impact.text, /too early/);
  const other = dash.signals.find((s) => !/VitaFlow 300/.test(s.title));
  assert.deepEqual(other.actions, []);
});

test('Slice action items are never indexed as safety reports', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const made = await call('createAction', { issueKey: 'SAFE-9', text: 'Separate potassium strengths', strength: 'strong', addresses: 'Look-alike' });
  await app.onIssueEvent({ issue: { key: made.created, fields: { project: { key: 'SAFE' } } } });
  assert.ok(!store.has(`report:${made.created}`), 'trigger must skip action items');
  await call('reindexAll', {});
  assert.ok(!store.has(`report:${made.created}`), 're-index must skip action items');
  const panel = await call('getPanel', { issueKey: made.created });
  assert.equal(panel.actionItem, true);
  assert.equal(panel.from, 'SAFE-9');
});

test('panel remembers fixes that already have an action item', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const before = await call('getPanel', { issueKey: 'SAFE-3' });
  const fix = before.recommendations[0].text;
  assert.equal(before.existingActions[fix], undefined);
  const made = await call('createAction', { issueKey: 'SAFE-3', text: fix, strength: 'strong', addresses: 'x' });
  const after = await call('getPanel', { issueKey: 'SAFE-3' });
  assert.equal(after.existingActions[fix], made.created);
  const long = 'x'.repeat(150);
  const madeLong = await call('createAction', { issueKey: 'SAFE-3', text: long, strength: 'weak', addresses: 'x' });
  const again = await call('getPanel', { issueKey: 'SAFE-3' });
  assert.equal(again.existingActions[long], madeLong.created, 'full fix text is kept even when the summary is truncated');
});

test('panel finds existing actions from Jira links even if Slice storage was reset', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const panel = await call('getPanel', { issueKey: 'SAFE-4' });
  const fix = panel.recommendations[0].text;
  const made = await call('createAction', { issueKey: 'SAFE-4', text: fix, strength: 'strong', addresses: 'x' });
  store.delete(`action:${made.created}`); // simulate a reinstall wiping Slice's records
  const after = await call('getPanel', { issueKey: 'SAFE-4' });
  assert.equal(after.existingActions[fix], made.created);
  // The dashboard still lists it under the pump signal, so "did it work?" counts it.
  const dash = await call('getDashboard', { projectKey: 'SAFE' });
  const pump = dash.signals.find((s) => /VitaFlow 300/.test(s.title));
  const found = pump.actions.find((a) => a.key === made.created);
  assert.ok(found, JSON.stringify(pump.actions));
  assert.equal(found.from, 'SAFE-4');
  assert.ok(pump.impact, 'impact is computed from it');
});

test('when a fix is done, every report in the pattern is thanked once', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const dash = await call('getDashboard', { projectKey: 'SAFE' });
  const pump = dash.signals.find((x) => /VitaFlow 300/.test(x.title));
  const made = await call('createAction', { issueKey: 'SAFE-5', text: 'Enforce smart-pump hard limits', strength: 'strong', addresses: 'x' });
  const action = issues.find((i) => i.key === made.created);
  // Not done yet: nothing happens.
  await app.onIssueEvent({ eventType: 'avi:jira:updated:issue', issue: { key: made.created, fields: { project: { key: 'SAFE' } } } });
  assert.equal(comments.filter((c) => c.text.includes(made.created)).length, 0);
  // Done: every report in the pump signal gets one thank-you that names the fix, not people.
  action.fields.status = { name: 'Done', statusCategory: { key: 'done' } };
  await app.onIssueEvent({ eventType: 'avi:jira:updated:issue', issue: { key: made.created, fields: { project: { key: 'SAFE' } } } });
  const thanks = comments.filter((c) => c.text.includes(made.created));
  assert.deepEqual(thanks.map((c) => c.key).sort(), [...pump.keys].sort());
  assert.ok(thanks[0].text.includes('Your report made a difference'));
  assert.ok(thanks[0].text.includes('Enforce smart-pump hard limits'));
  // A retried event does not thank twice.
  await app.onIssueEvent({ eventType: 'avi:jira:updated:issue', issue: { key: made.created, fields: { project: { key: 'SAFE' } } } });
  assert.equal(comments.filter((c) => c.text.includes(made.created)).length, pump.keys.length);
  assert.ok(!store.has(`report:${made.created}`), 'the action item itself is never indexed');
});

test('thank-yous can be switched off', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  await call('saveSettings', { thankReporters: false });
  const made = await call('createAction', { issueKey: 'SAFE-10', text: 'Bedside label printing', strength: 'strong', addresses: 'x' });
  issues.find((i) => i.key === made.created).fields.status = { name: 'Done', statusCategory: { key: 'done' } };
  await app.onIssueEvent({ eventType: 'avi:jira:updated:issue', issue: { key: made.created, fields: { project: { key: 'SAFE' } } } });
  assert.equal(comments.filter((c) => c.text.includes(made.created)).length, 0);
  await call('saveSettings', { thankReporters: true });
});

test('harm reports show a staff support note; near-misses do not', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const harmKey = [...store.values()].find((r) => r && r.outcome === 'harm')?.key;
  assert.ok(harmKey, 'demo data has a harm report');
  let panel = await call('getPanel', { issueKey: harmKey });
  assert.deepEqual(panel.support, { url: null });
  await call('saveSettings', { supportUrl: 'https://intranet.example.org/wellbeing' });
  panel = await call('getPanel', { issueKey: harmKey });
  assert.equal(panel.support.url, 'https://intranet.example.org/wellbeing');
  assert.equal((await call('getPanel', { issueKey: 'SAFE-5' })).support, null);
  await assert.rejects(call('saveSettings', { supportUrl: 'http://not-secure.example.org' }), /https/);
  await call('saveSettings', { supportNote: false });
  assert.equal((await call('getPanel', { issueKey: harmKey })).support, null);
  await call('saveSettings', { supportNote: true, supportUrl: '' });
});

test("a hospital's own look-alike pairs apply at once on the panel and dashboard", async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const label = 'potassium chloride ↔ sodium chloride';
  assert.ok(!(await call('getDashboard', { projectKey: 'SAFE' })).summary?.lasa?.some?.((g) => g.label === label));
  await assert.rejects(call('saveSettings', { lasaPairs: 'ceFAZolin / cefTRIAXone\nheparin' }), /line 2/);
  await call('saveSettings', { lasaPairs: 'POTASSIUM chloride / SODIUM chloride\nhydralazine / hydroxyzine' });
  // SAFE-9: "Look-alike potassium chloride ampoules" names one of the pair in a mix-up.
  const panel = await call('getPanel', { issueKey: 'SAFE-9' });
  const flag = panel.record.lasa.find((f) => f.label === label);
  assert.ok(flag, JSON.stringify(panel.record.lasa));
  assert.equal(flag.custom, true);
  assert.match(flag.advice, /POTASSIUM chloride \/ SODIUM chloride/);
  const dash = await call('getDashboard', { projectKey: 'SAFE' });
  const lasa = dash.lasa || dash.summary?.lasa;
  assert.ok(lasa.find((g) => g.label === label).keys.includes('SAFE-9'));
  assert.equal(lasa.filter((g) => g.label === 'hydralazine ↔ hydroxyzine').length <= 1, true, 'built-in pairs are not doubled');
  await call('saveSettings', { lasaPairs: '' });
  assert.ok(!(await call('getPanel', { issueKey: 'SAFE-9' })).record.lasa.some((f) => f.label === label));
});

test("last month's digest does not count later reports in its patterns", async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const now = new Date();
  const thisMonth = now.toISOString().slice(0, 10);
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)).toISOString().slice(0, 10);
  const base = { ...store.get('report:SAFE-5'), projectKey: 'SAFE', location: 'ward-99', deviceModel: null, drug: null };
  const dates = { 'SAFE-901': last, 'SAFE-902': thisMonth, 'SAFE-903': thisMonth };
  for (const [key, eventDate] of Object.entries(dates)) {
    store.set(`report:${key}`, { ...base, key, eventDate });
    issues.push({ key, fields: { summary: key, project: { key: 'SAFE' } } });
  }
  const res = await call('publishDigest', { projectKey: 'SAFE', month: last.slice(0, 7) });
  const page = pages.find((p) => p.title === res.title);
  assert.ok(!page.body.value.includes('Ward 99</td>') && !/in Ward 99 in/.test(page.body.value), 'one report last month is not a pattern');
  for (const key of Object.keys(dates)) {
    store.delete(`report:${key}`);
    issues.splice(issues.findIndex((i) => i.key === key), 1);
  }
  pages.splice(pages.indexOf(page), 1);
});

test('learning digest: publish, then update in place; Rovo action; monthly schedule', async () => {
  const call = (functionKey, payload) => app.panelResolver({ call: { functionKey, payload }, context: {} }).then((r) => r?.body ?? r);
  const dash = await call('getDashboard', { projectKey: 'SAFE' });
  assert.ok(dash.months.includes('2026-11'));
  const first = await call('publishDigest', { projectKey: 'SAFE', month: '2026-11' });
  assert.equal(first.created, true);
  assert.equal(first.title, 'Safety learning digest: SAFE, November 2026');
  assert.ok(first.stats.reports > 0 && first.stats.signals > 0);
  const page = pages.find((x) => x.title === first.title);
  assert.ok(page.body.value.includes('Patterns this month'));
  const before = pages.length;
  const again = await call('publishDigest', { projectKey: 'SAFE', month: '2026-11' });
  assert.equal(again.updated, true);
  assert.equal(pages.length, before, 'publishing again updates, never duplicates');
  assert.equal(page.version, 2);
  const viaRovo = await app.publishLearningDigestAction({ projectKey: 'SAFE', month: '2026-10' });
  assert.ok(!viaRovo.error, viaRovo.error);
  assert.equal(viaRovo.title, 'Safety learning digest: SAFE, October 2026');
  await assert.rejects(call('publishDigest', { projectKey: 'DEV' }), /not watching/);

  // Scheduled job: off by default; from the 1st, retried daily after a failure for the
  // first week; published once, never twice.
  const version = () => pages.find((x) => x.title === 'Safety learning digest: SAFE, November 2026')?.version || 1;
  const day = (d) => mock.timers.setTime(new Date(`2026-12-${d}T03:00:00Z`).getTime());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T03:00:00Z') });
  try {
    const v0 = version();
    await app.onDailySchedule();
    assert.equal(version(), v0, 'off by default');
    await call('saveSettings', { autoDigest: true });
    confluenceDown = true; // the run on the 1st fails
    await app.onDailySchedule();
    confluenceDown = false;
    assert.equal(version(), v0);
    assert.ok(!store.has('digest-done:SAFE:2026-11'));
    day('02'); // retried the next day, and remembered
    await app.onDailySchedule();
    assert.equal(version(), v0 + 1);
    assert.ok(store.get('digest-done:SAFE:2026-11').url);
    day('03'); // never published twice
    await app.onDailySchedule();
    assert.equal(version(), v0 + 1);
    store.delete('digest-done:SAFE:2026-11');
    day('08'); // after the first week it no longer tries
    await app.onDailySchedule();
    assert.equal(version(), v0 + 1);
  } finally {
    mock.timers.reset();
    confluenceDown = false;
    await call('saveSettings', { autoDigest: false });
  }
});
