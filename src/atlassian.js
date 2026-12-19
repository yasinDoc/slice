// Thin wrappers over the Jira and Confluence REST APIs.
import { asApp, asUser as asUserApi, route } from './api.js';

const as = (asUser) => (asUser ? asUserApi() : asApp());

async function ok(res, what) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${what} failed: ${res.status} ${body.slice(0, 300)}`);
  }
  return res.status === 204 ? null : res.json();
}

const ISSUE_FIELDS = 'summary,description,created,project,labels,status,issuetype,issuelinks,security';

export async function getIssue(key, { asUser = false } = {}) {
  const res = await as(asUser).requestJira(route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS}`);
  return ok(res, `get issue ${key}`);
}

/** JQL search using the paginated /search/jql endpoint. */
export async function searchIssues(jql, { asUser = false, max = 500, fields = ISSUE_FIELDS.split(',') } = {}) {
  const issues = [];
  let nextPageToken;
  do {
    const res = await as(asUser).requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      readOnly: true,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql, fields, maxResults: Math.min(100, max - issues.length), nextPageToken }),
    });
    const page = await ok(res, 'jql search');
    issues.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < max);
  // True when more issues matched than were fetched, so callers never treat a partial
  // result as the whole project.
  issues.truncated = Boolean(nextPageToken);
  return issues;
}

/**
 * Of the given keys, return the ones the current user is allowed to see.
 * Checks only these keys, 100 per request, a few requests at a time, so the cost
 * grows with what is shown, not with the size of the project. Missing keys (deleted
 * reports) are skipped by Jira without failing the request.
 */
export async function visibleKeys(keys) {
  const unique = [...new Set(keys)];
  if (!unique.length) return new Set();
  const chunks = [];
  for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100));
  const out = new Set();
  try {
    for (let i = 0; i < chunks.length; i += 5) {
      const pages = await Promise.all(
        chunks.slice(i, i + 5).map(async (chunk) => {
          const res = await asUserApi().requestJira(route`/rest/api/3/issue/bulkfetch`, {
            method: 'POST',
            readOnly: true,
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ issueIdsOrKeys: chunk, fields: ['summary'] }),
          });
          if (!res.ok) throw new Error(`bulkfetch ${res.status}`);
          return res.json();
        })
      );
      for (const p of pages) for (const issue of p.issues || []) out.add(issue.key);
    }
    return out;
  } catch (e) {
    console.warn('slice: bulk visibility check failed, using project search', e.message);
    return visibleKeysBySearch(unique);
  }
}

/** Fallback: search the reports' projects as the user (newest first, capped). */
async function visibleKeysBySearch(keys) {
  // Search by project, not "key in (...)": Jira rejects the whole query if any key
  // no longer exists (e.g. a deleted report still in Slice's index).
  const projects = [...new Set(keys.map((k) => String(k).split('-')[0]))].filter((p) => /^[A-Z][A-Z0-9_]*$/.test(p));
  if (!projects.length) return new Set();
  // Newest first: on a very large project, the reports that matter (recent ones) are
  // always checked. Anything beyond the cap is treated as not visible, never shown.
  const issues = await searchIssues(`project in (${projects.join(',')}) ORDER BY created DESC`, { asUser: true, fields: ['summary'], max: 5000 });
  const wanted = new Set(keys);
  return new Set(issues.map((i) => i.key).filter((k) => wanted.has(k)));
}

/** The Jira site's base URL, e.g. https://example.atlassian.net (for links in Confluence). */
export async function siteUrl() {
  const res = await asApp().requestJira(route`/rest/api/3/serverInfo`);
  if (!res.ok) return '';
  return ((await res.json()).baseUrl || '').replace(/\/$/, '');
}

/** True if the current user is a Jira administrator. */
export async function isJiraAdmin() {
  const res = await asUserApi().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if (!res.ok) return false;
  const data = await res.json();
  return Boolean(data?.permissions?.ADMINISTER?.havePermission);
}

const adfParagraphs = (text) => ({
  type: 'doc',
  version: 1,
  content: String(text)
    .split('\n')
    .map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })),
});

export async function addComment(key, text) {
  const res = await asApp().requestJira(route`/rest/api/3/issue/${key}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfParagraphs(text) }),
  });
  return ok(res, `comment on ${key}`);
}

export async function addLabel(key, label) {
  const res = await asApp().requestJira(route`/rest/api/3/issue/${key}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ update: { labels: [{ add: label }] } }),
  });
  return ok(res, `label ${key}`);
}

/** Create an action item as the requesting user, so it respects their permissions. */
export async function createIssue({ projectKey, summary, description, issueType = 'Task', labels = [] }) {
  const res = await asUserApi().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        issuetype: { name: issueType },
        summary: summary.slice(0, 250),
        description: adfParagraphs(description || ''),
        labels,
      },
    }),
  });
  return ok(res, 'create issue');
}

export async function linkIssues(inwardKey, outwardKey, type = 'Relates') {
  const res = await asUserApi().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: { name: type }, inwardIssue: { key: inwardKey }, outwardIssue: { key: outwardKey } }),
  });
  return ok(res, 'link issues');
}

// Slice publishes its briefs and digests in the same space; they are not protocols.
const SLICE_PAGE = /^(?:Safety signal brief|Safety learning digest): /;

/** Confluence pages labelled "protocol" that mention any of the terms. */
export async function searchProtocols(terms, { limit = 5 } = {}) {
  const text = terms.map((t) => `text ~ "${String(t).replace(/"/g, '')}"`).join(' OR ');
  // Pages labelled "protocol" anywhere, or any page in the Clinical Protocols space.
  const cql = `type = page AND (label = "protocol" OR space = "CLINPROT")${text ? ` AND (${text})` : ''}`;
  const res = await asUserApi()
    .requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&limit=50&expand=body.storage,version`);
  const data = await ok(res, 'confluence search');
  const pages = (data.results || []).filter((p) => !SLICE_PAGE.test(p.title)).slice(0, limit);
  return pages.map((p) => ({
    id: p.id,
    title: p.title,
    url: data._links?.base ? `${data._links.base}${p._links?.webui || ''}` : p._links?.webui,
    body: p.body?.storage?.value || '',
    lastModified: p.version?.when,
  }));
}
