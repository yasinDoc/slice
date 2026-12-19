// Monthly safety learning digest: one Confluence page a ward or safety committee can read
// in five minutes. Pure and unit-tested; built only from stored, redacted records.
import { CATEGORIES, DEFENCES } from './lexicon.js';
import { sliceProfile } from './signals.js';
import { recommend } from './rca.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const status = (title, colour) =>
  `<ac:structured-macro ac:name="status"><ac:parameter ac:name="title">${esc(title)}</ac:parameter><ac:parameter ac:name="colour">${colour}</ac:parameter></ac:structured-macro>`;
const panel = (type, body) => `<ac:structured-macro ac:name="${type}"><ac:rich-text-body>${body}</ac:rich-text-body></ac:structured-macro>`;
const link = (baseUrl, key) => (baseUrl ? `<a href="${esc(baseUrl)}/browse/${esc(key)}">${esc(key)}</a>` : esc(key));
const catLabel = (id) => CATEGORIES.find((c) => c.id === id)?.label || 'Other';
const defLabel = (id) => DEFENCES.find((d) => d.id === id)?.label || id;
const place = (loc) => (!loc ? 'Unknown' : loc.startsWith('ward-') ? `Ward ${loc.slice(5).toUpperCase()}` : loc.toUpperCase());

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11" → "November 2026". */
export const monthLabel = (month) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** The month before "YYYY-MM". */
export function previousMonth(month) {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Months that have reports, newest first (for the month picker). */
export const reportMonths = (records) =>
  [...new Set(records.map((r) => String(r.eventDate).slice(0, 7)))].sort().reverse();

export const digestTitle = (projectKey, month) => `Safety learning digest: ${projectKey}, ${monthLabel(month)}`;

const countBy = (items, fn) => {
  const m = new Map();
  for (const x of items) {
    const k = fn(x);
    if (k) m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

/**
 * @param {object} p
 * @param {Array}  p.records    all stored records for the project
 * @param {Array}  p.signals    current signals (detectSignals)
 * @param {Array}  p.actions    Slice action items: { key, from, text, strength, createdAt, status, done, doneAt }
 * @param {string} p.month      "YYYY-MM"
 * @param {string} p.projectKey
 * @param {string} [p.baseUrl]  Jira site URL for links
 * @param {object} [p.impacts]  signalId → { text, verdict } from the dashboard
 */
export function buildDigest({ records, signals, actions = [], month, projectKey, baseUrl = '', impacts = {} }) {
  const inMonth = (d) => String(d).slice(0, 7) === month;
  const reports = records.filter((r) => inMonth(r.eventDate));
  const prev = records.filter((r) => String(r.eventDate).slice(0, 7) === previousMonth(month));
  const by = (o) => reports.filter((r) => r.outcome === o).length;
  const harm = by('harm') + by('severe-harm');
  const bangla = reports.filter((r) => r.language === 'bn').length;

  const active = signals.filter((s) => reports.some((r) => s.keys.includes(r.key)));
  const actionsCreated = actions.filter((a) => inMonth(a.createdAt));
  // Done this month. Without a completion date, a done fix is still listed.
  const actionsDone = actions.filter((a) => a.done && (!a.doneAt || inMonth(a.doneAt)));
  const profile = sliceProfile(reports);
  const defences = countBy(reports.flatMap((r) => r.defences || []), (d) => d);
  const hotspots = countBy(reports, (r) => r.location).slice(0, 5);
  const categories = countBy(reports, (r) => r.category);

  // Strong fixes for active signals that nobody has acted on yet.
  const actedTexts = new Set(actions.map((a) => a.text));
  const openFixes = [];
  for (const s of active) {
    const members = records.filter((r) => s.keys.includes(r.key));
    for (const f of recommend(sliceProfile(members))) {
      if (f.strength !== 'strong' || actedTexts.has(f.text) || openFixes.some((x) => x.text === f.text)) continue;
      openFixes.push({ ...f, signal: s.title });
    }
  }

  const delta = reports.length - prev.length;
  const trend = prev.length
    ? `${delta === 0 ? 'the same as' : `${Math.abs(delta)} ${delta > 0 ? 'more than' : 'fewer than'}`} ${monthLabel(previousMonth(month))} (${prev.length})`
    : `no reports in ${monthLabel(previousMonth(month))} to compare with`;

  const out = [];
  out.push(
    panel(
      'info',
      `<p><strong>${reports.length} safety report${reports.length === 1 ? '' : 's'} in ${esc(monthLabel(month))}</strong>, ${esc(trend)}. ` +
        `${by('near-miss')} near-miss${by('near-miss') === 1 ? '' : 'es'} caught in time, ${by('no-harm')} reached a patient without harm, ${harm} caused harm.` +
        `${bangla ? ` ${bangla} report${bangla === 1 ? ' was' : 's were'} written in Bangla.` : ''}</p>` +
        `<p>Thank you to everyone who reported. More near-miss reports means a safer service: every one shows a hole before it lines up. ` +
        `Generated by Slice from redacted reports. Blame-free; for safety learning, not clinical advice.</p>`
    )
  );

  out.push('<h2>Patterns this month</h2>');
  if (active.length) {
    out.push('<table><tbody><tr><th>Signal</th><th>Reports</th><th>Layers with holes</th><th>Did it work?</th></tr>');
    for (const s of active) {
      const holes = s.slices.filter((l) => l.holes > 0).map((l) => l.short).join(', ') || 'none recorded';
      const imp = impacts[s.id];
      out.push(
        `<tr><td>${esc(s.title)}</td><td>${s.keys.map((k) => link(baseUrl, k)).join(', ')}</td><td>${esc(holes)}</td><td>${
          imp ? esc(imp.text) : 'No action yet'
        }</td></tr>`
      );
    }
    out.push('</tbody></table>');
  } else {
    out.push('<p>No recurring pattern involved this month\'s reports.</p>');
  }

  out.push('<h2>Fixes</h2>');
  if (actionsCreated.length || actionsDone.length) {
    out.push('<ul>');
    for (const a of actionsDone) out.push(`<li>${status('done', 'Green')} ${esc(a.text)} (${link(baseUrl, a.key)})</li>`);
    for (const a of actionsCreated.filter((x) => !actionsDone.includes(x))) {
      out.push(`<li>${status('new this month', 'Blue')} ${esc(a.text)} (${link(baseUrl, a.key)}, ${esc(a.status || 'open')})</li>`);
    }
    out.push('</ul>');
  } else {
    out.push('<p>No fixes were raised or completed this month.</p>');
  }
  if (openFixes.length) {
    out.push('<p><strong>Strong fixes not yet acted on:</strong></p><ul>');
    for (const f of openFixes.slice(0, 5)) out.push(`<li>${status('strong', 'Green')} ${esc(f.text)} <em>(${esc(f.signal)})</em></li>`);
    out.push('</ul>');
  }

  out.push('<h2>Where the holes were</h2>');
  out.push('<table><tbody><tr><th>Layer</th><th>Reports with a hole</th><th>Most common factors</th></tr>');
  for (const l of profile) {
    out.push(
      `<tr><td>${status(l.short, l.holes ? 'Red' : 'Green')}</td><td>${l.holes} / ${l.of}</td><td>${
        l.factors.slice(0, 3).map((f) => `${esc(f.label)} (${f.count})`).join(', ') || 'None recorded'
      }</td></tr>`
    );
  }
  out.push('</tbody></table>');

  out.push('<h2>The slices that held</h2>');
  out.push(
    defences.length
      ? `<ul>${defences.map(([d, n]) => `<li>${esc(defLabel(d))}: ${n}</li>`).join('')}</ul><p>These safeguards turned errors into near-misses. Protect them.</p>`
      : '<p>No defences were recorded this month.</p>'
  );

  out.push('<h2>Hotspots and categories</h2>');
  out.push(
    `<p><strong>Where:</strong> ${hotspots.map(([l, n]) => `${esc(place(l))} (${n})`).join(', ') || 'not recorded'}<br/>` +
      `<strong>What:</strong> ${categories.map(([c, n]) => `${esc(catLabel(c))} (${n})`).join(', ') || 'none'}</p>`
  );

  out.push('<h2>For discussion</h2>');
  out.push('<ac:task-list>');
  out.push('<ac:task><ac:task-status>incomplete</ac:task-status><ac:task-body>Agree owners for the strong fixes not yet acted on</ac:task-body></ac:task>');
  out.push('<ac:task><ac:task-status>incomplete</ac:task-status><ac:task-body>Share this month\'s learning with the wards involved, without attributing blame</ac:task-body></ac:task>');
  out.push('</ac:task-list>');

  return {
    title: digestTitle(projectKey, month),
    body: out.join('\n'),
    stats: { reports: reports.length, previous: prev.length, signals: active.length, actionsDone: actionsDone.length, openFixes: openFixes.length },
  };
}
