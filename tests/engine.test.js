import { test } from 'node:test';
import assert from 'node:assert/strict';
import seed from '../src/demo-data.js';
import {
  redact,
  buildRecord,
  compareRecords,
  findSimilar,
  detectSignals,
  signalsForRecord,
  sliceProfile,
  buildRcaDraft,
  assessProtocols,
  parseReviewDate,
  adfToText,
  detectDevice,
  summarize,
  weekStart,
  buildSignalBrief,
  actionImpact,
  describeImpact,
  thankYouMessage,
} from '../src/engine/index.js';

const records = seed.reports.map((r, i) =>
  buildRecord({
    key: `SAFE-${i + 1}`,
    summary: r.summary,
    description: `Date of event: ${r.date}\n${r.description}`,
  })
);
const byKey = Object.fromEntries(records.map((r) => [r.key, r]));

test('redaction removes patient identifiers', () => {
  const { text, redactions } = redact(
    'Patient Mrs Rahman, MRN 4471-2290, bed 12, DOB 03/04/1950, call 01711 234567, email a.b@x.org. patient John Smith fell.'
  );
  assert.ok(!/Rahman|4471|1950|234567|a\.b@x|John Smith/.test(text), text);
  assert.ok(redactions >= 6);
  assert.match(text, /\[NAME\]/);
});

test('redaction: year-first and "born" dates of birth, "Pt" names, street addresses', () => {
  // Found by probing common UK and Bangladeshi formats; each one used to be kept.
  for (const [input, leak] of [
    ['date of birth: 1985-03-12', '1985'],
    ['born 12.03.1985', '1985'],
    ['Pt John Smith received the dose', 'John Smith'],
    ['lives at 12 Green Road, Dhanmondi', 'Green Road'],
    ['221B Baker Street', 'Baker'],
  ]) {
    assert.ok(!redact(input).text.includes(leak), `${input} -> ${redact(input).text}`);
  }
  // Bangla labelled identifiers (record text is digit-normalised first, as in buildRecord).
  const bn = (t) => buildRecord({ key: 'BN-1', summary: '', description: t }).text;
  for (const [input, leak] of [
    ['রোগীর নাম: করিম মিয়া', 'করিম'],
    ['জন্ম তারিখ ১২/০৩/১৯৮৫', '1985'],
    ['জন্মতারিখ: ১৯৮৫-০৩-১২', '1985'],
    ['এমআরএন ৪৪৭১২২৯০', '44712290'],
    ['হাসপাতাল নম্বর ১২৩৪৫৬৭', '1234567'],
    ['ঠিকানা: ১২ গ্রিন রোড, ধানমন্ডি', 'গ্রিন'],
  ]) {
    assert.ok(!bn(input).includes(leak), `${input} -> ${bn(input)}`);
  }
  // A bare name ending in a common family name, with the case ending kept.
  assert.equal(bn('রোগী রহিম উদ্দিনকে ভুল ওষুধ দেওয়া হয়েছে'), 'রোগী [NAME]কে ভুল ওষুধ দেওয়া হয়েছে');
  // Family names that are also everyday words are not used: "the government hospital".
  assert.equal(bn('সরকারি হাসপাতালের সরকার নীতি'), 'সরকারি হাসপাতালের সরকার নীতি');
  // Ordinary Bangla sentences are kept whole: "the patient fell, no injury".
  assert.equal(bn('রোগী পড়ে গিয়েছিলেন, কোনো আঘাত নেই।'), 'রোগী পড়ে গিয়েছিলেন, কোনো আঘাত নেই।');
  // Event dates drive the signals, so they are never redacted.
  assert.equal(redact('Date of event: 2026-11-03. Given on 2026-11-04.').text, 'Date of event: 2026-11-03. Given on 2026-11-04.');
});

test('records never contain unredacted identifiers', () => {
  const r = byKey['SAFE-1'];
  assert.ok(!/Rahman|4471-2290|bed 12/.test(JSON.stringify(r)));
  assert.ok(r.redactions >= 3);
});

test('extracts facets from a pump report', () => {
  const r = byKey['SAFE-1'];
  assert.equal(r.category, 'infusion');
  assert.equal(r.location, 'ward-6');
  assert.equal(r.deviceModel, 'VitaFlow 300');
  assert.equal(r.drug, 'heparin');
  assert.equal(r.shift, 'night');
  assert.equal(r.outcome, 'near-miss');
  assert.equal(r.eventDate, '2026-09-02');
  assert.ok(r.factors.includes('interruption'));
  assert.ok(r.factors.includes('device-ux'));
  assert.ok(r.defences.includes('double-check'));
});

test('device model detection ignores wards, drugs and units', () => {
  assert.equal(detectDevice('Ward 12 pump issue with potassium 10 mmol').deviceModel, null);
  assert.equal(detectDevice('the CareSense M2 monitor froze').deviceModel, 'CareSense M2');
});

test('falls report detects harm and alarm hole', () => {
  const r = byKey['SAFE-14'];
  assert.equal(r.category, 'falls');
  assert.equal(r.location, 'ward-3');
  assert.equal(r.outcome, 'harm');
  assert.ok(r.factors.includes('alarm-off'));
});

test('pump reports are similar, unrelated reports are not', () => {
  const a = compareRecords(byKey['SAFE-1'], byKey['SAFE-3']);
  assert.ok(a.score >= 0.45, JSON.stringify(a));
  assert.ok(a.reasons.some((x) => x.includes('VitaFlow 300')));
  assert.ok(a.reasons.includes('same location (Ward 6)'));
  assert.ok(!a.reasons.join().includes('wrong-rate'), 'reasons use words, not internal codes');
  const b = compareRecords(byKey['SAFE-1'], byKey['SAFE-22']);
  assert.ok(b.score < 0.45, JSON.stringify(b));
});

test('findSimilar returns the pump cluster for the newest pump report', () => {
  const sims = findSimilar(byKey['SAFE-5'], records);
  const keys = sims.map((s) => s.record.key);
  for (const k of ['SAFE-1', 'SAFE-2', 'SAFE-3', 'SAFE-4']) assert.ok(keys.includes(k), `${k} missing: ${keys}`);
  assert.ok(!keys.includes('SAFE-10'));
});

test('detects the four planted clusters as signals', () => {
  const signals = detectSignals(records, { asOf: '2026-11-20' });
  const titles = signals.map((s) => s.title).join('\n');
  const has = (pred, label) => assert.ok(signals.some(pred), `${label} missing:\n${titles}`);
  has((s) => s.facets.deviceModel === 'VitaFlow 300' || (s.facets.category === 'infusion' && s.facets.location === 'ward-6'), 'pump');
  has((s) => /potassium/.test(s.facets.drug || ''), 'potassium');
  has((s) => s.facets.category === 'specimen', 'specimen');
  has((s) => s.facets.category === 'falls' && s.facets.location === 'ward-3', 'falls');
});

test('signalsForRecord links a record to its signal', () => {
  const sigs = signalsForRecord(byKey['SAFE-13'], records, { asOf: '2026-11-20' });
  assert.ok(sigs.length >= 1);
  assert.ok(sigs[0].keys.includes('SAFE-10'));
});

test('slice profile shows holes lining up across layers', () => {
  const pump = ['SAFE-1', 'SAFE-2', 'SAFE-3', 'SAFE-4', 'SAFE-5'].map((k) => byKey[k]);
  const p = sliceProfile(pump);
  const holes = Object.fromEntries(p.map((l) => [l.layer, l.holes]));
  assert.ok(holes.preconditions >= 4, JSON.stringify(holes));
  assert.ok(holes.organisation >= 2, JSON.stringify(holes));
  assert.ok(holes.acts >= 2, JSON.stringify(holes));
});

test('protocol review dates parse and flag stale protocols', () => {
  assert.equal(parseReviewDate('<p>Last reviewed: March 2022</p>'), '2022-03-01');
  assert.equal(parseReviewDate('Review date: 2021-11-01'), '2021-11-01');
  assert.equal(parseReviewDate('reviewed 04/2024'), '2024-04-01');
  const assessed = assessProtocols(seed.protocols.map((p) => ({ title: p.title, body: p.body })), new Date('2026-11-20'));
  assert.equal(assessed[0].stale, true);
  assert.equal(assessed[1].stale, false);
});

test('RCA draft ranks strong fixes first and keeps reminders', () => {
  const sims = findSimilar(byKey['SAFE-5'], records);
  const draft = buildRcaDraft(byKey['SAFE-5'], sims, []);
  assert.match(draft.headline, /similar reports/);
  assert.equal(draft.recommendations[0].strength, 'strong');
  assert.ok(draft.timeline.length >= 5);
  assert.ok(draft.defencesThatHeld.length >= 1);
  assert.ok(draft.reminders.some((r) => /blame/i.test(r)));
});

test('dashboard summary counts signals, layers, factors and weeks', () => {
  const s = summarize(records, { asOf: '2026-11-20', windowDays: 90, weeks: 12 });
  assert.equal(s.totals.reports, records.length);
  assert.equal(s.totals.signals, 4);
  assert.ok(s.totals.reachedPatient >= 2);
  assert.equal(s.layers.length, 4);
  assert.ok(s.layers.find((l) => l.layer === 'Unsafe acts').holes > 10);
  assert.ok(s.topFactors.length > 3 && s.topFactors[0].count >= s.topFactors[1].count);
  assert.equal(s.weekly.length, 24);
  assert.equal(s.weekly.reduce((n, w) => n + w.count, 0), records.length);
  assert.equal(s.latest[0].date, '2026-11-19');
  assert.ok(s.signals[0].layers.length === 4);
});

test('signal brief has every section, escapes text and links reports', () => {
  const [pump] = detectSignals(records, { asOf: '2026-11-20' });
  const protocols = assessProtocols(seed.protocols.slice(0, 1).map((p) => ({ title: p.title, body: p.body, url: 'https://x/wiki/p/1' })), new Date('2026-11-20'));
  const evil = { ...records[0], summary: '<script>alert(1)</script> & co' };
  const brief = buildSignalBrief(pump, [evil, ...records.slice(1)], { asOf: '2026-11-20', protocols, baseUrl: 'https://site.atlassian.net' });
  assert.match(brief.title, /^Safety signal brief: .*VitaFlow 300.*\(2026-11-20\)$/);
  for (const h of ['Where the holes lined up', 'The slices that held', 'Recommended system fixes', 'Related protocols', 'Timeline of reports', 'Decisions for the safety committee']) {
    assert.ok(brief.body.includes(h), h);
  }
  assert.ok(!brief.body.includes('<script>'), 'summary must be escaped');
  assert.ok(brief.body.includes('&lt;script&gt;'));
  assert.ok(brief.body.includes('https://site.atlassian.net/browse/SAFE-1'));
  assert.ok(brief.body.includes('stale · 56 months'));
  assert.equal(brief.reports, 6); // 5 English reports + 1 Bangla report in the same pattern
  assert.ok(brief.body.indexOf('>strong<') < brief.body.indexOf('>intermediate<'));
});

test('action impact compares equal windows before and after the first action', () => {
  const pump = ['SAFE-1', 'SAFE-2', 'SAFE-3', 'SAFE-4', 'SAFE-5'].map((k) => byKey[k]); // Sep 2, Sep 27, Oct 14, Nov 3, Nov 19
  const i = actionImpact(pump, '2026-10-15', '2026-11-20');
  assert.equal(i.days, 36);
  assert.equal(i.after, 2); // Nov 3, Nov 19
  assert.equal(i.before, 2); // Sep 27, Oct 14 (window from Sep 9)
  assert.equal(i.verdict, 'same');
  assert.equal(actionImpact(pump, '2026-11-15', '2026-11-20').verdict, 'too-early');
  assert.equal(actionImpact(pump, '2026-10-01', '2026-12-31').verdict, 'more');
  assert.equal(actionImpact(pump, '2026-11-20', '2027-01-30').verdict, 'fewer');
  assert.match(describeImpact(i), /2 similar reports in the 36 days since the first action, vs 2/);
});

test('negated phrases are not counted as factors or defences', () => {
  const rec = (t) => buildRecord({ key: 'T-1', summary: 'pump rate', description: t });
  assert.deepEqual(rec('Staff were not tired and there was no distraction.').factors, []);
  const noCheck = rec('No double check was done before starting.');
  assert.deepEqual(noCheck.factors, ['no-double-check']);
  assert.deepEqual(noCheck.defences, [], 'an absent check must never count as a defence that held');
  assert.ok(rec('Second nurse double-checked and caught it.').defences.includes('double-check'));
  assert.ok(rec('I was tired at the end of a 12-hour shift.').factors.includes('fatigue'));
  // Negation only reaches back within the same clause.
  assert.ok(rec('No harm. I was interrupted by a bleep.').factors.includes('interruption'));
});

test('thank-you message names the fix and the pattern, never people', () => {
  const m = thankYouMessage({ fixText: 'Enforce pump hard limits', actionKey: 'SAFE-70', signalTitle: '6 infusion reports on Ward 6', reportCount: 6 });
  assert.match(m, /This report and 5 others in the pattern "6 infusion reports on Ward 6"/);
  assert.match(m, /Enforce pump hard limits \(SAFE-70\)/);
  assert.match(thankYouMessage({ fixText: 'x', actionKey: 'K-1' }), /^🙏.*\nThis report led to/);
  assert.match(thankYouMessage({ fixText: 'x', actionKey: 'K-1', signalTitle: 't', reportCount: 2 }), /and 1 other in/);
});

test('weekStart returns the Monday of the week', () => {
  assert.equal(weekStart('2026-11-19'), '2026-11-16');
  assert.equal(weekStart('2026-11-16'), '2026-11-16');
  assert.equal(weekStart('2026-11-22'), '2026-11-16');
});

test('adfToText flattens Atlassian Document Format', () => {
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ward 6' }, { type: 'hardBreak' }, { type: 'text', text: 'pump' }] }] };
  assert.equal(adfToText(adf).trim(), 'Ward 6\npump');
});

test('Bangla: digits, redaction and facets', () => {
  const r = buildRecord({
    key: 'SAFE-90',
    summary: 'পাম্পে ভুল রেট (VitaFlow 300)',
    description: 'Date of event: ২০২৬-১১-১০\nওয়ার্ড ৬, রাতের শিফট। VitaFlow 300 পাম্পে হেপারিনের রেট ১০ গুণ বেশি, কিপ্যাডে দশমিক বিন্দু বাদ পড়ে যায়। ফোন বেজে ওঠে। দ্বিতীয় নার্স ধরে ফেলেন, দেওয়ার আগেই। রোগী মিসেস ফাতেমা বেগম, বেড ১২, ফোন ০১৭১১২৩৪৫৬৭।',
  });
  assert.equal(r.language, 'bn');
  assert.equal(r.eventDate, '2026-11-10');
  assert.equal(r.category, 'infusion');
  assert.equal(r.location, 'ward-6');
  assert.equal(r.deviceModel, 'VitaFlow 300');
  assert.equal(r.drug, 'heparin');
  assert.equal(r.shift, 'night');
  assert.ok(r.factors.includes('interruption') && r.factors.includes('device-ux'));
  assert.ok(!r.factors.includes('omission'), 'a skipped decimal point is a keypad slip, not an omitted step');
  assert.deepEqual(r.defences, ['double-check']);
  assert.ok(!/ফাতেমা|01711234567|বেড 12/.test(JSON.stringify(r)), 'Bangla name, phone and bed are redacted');
  assert.match(r.text, /\[NAME\]/);
});

test('Bangla: a fall verb is not confused with "got skipped"', () => {
  const r = buildRecord({ key: 'T-1', summary: '', description: 'ডোজের সময় বাদ পড়ে যায়। কোনো ক্ষতি হয়নি।' });
  assert.notEqual(r.category, 'falls');
  assert.equal(r.outcome, 'near-miss');
});

test('Bangla report joins the English signal for the same pattern', () => {
  const bn = buildRecord({
    key: 'SAFE-90',
    summary: 'পাম্পে ভুল রেট (VitaFlow 300)',
    description: 'Date of event: 2026-11-10\nওয়ার্ড ৬, রাতের শিফট। VitaFlow 300 পাম্পে ইনসুলিনের রেট ১০ গুণ বেশি দেওয়া হয়েছিল, কিপ্যাডে দশমিক বিন্দু বাদ পড়ে যায়। পাম্পের অ্যালার্ম বাজে।',
  });
  const sims = findSimilar(bn, records).map((m) => m.record.key);
  for (const k of ['SAFE-1', 'SAFE-2', 'SAFE-3', 'SAFE-5']) assert.ok(sims.includes(k), `${k} missing: ${sims}`);
  const [sig] = signalsForRecord(bn, [...records, bn], { asOf: '2026-11-20' });
  assert.ok(sig && /VitaFlow 300/.test(sig.title) && sig.keys.includes('SAFE-90'));
});

test('event dates: written months are read; mistyped and future dates never break the dashboard', () => {
  const date = (line) => buildRecord({ key: 'SAFE-1', summary: 'Wrong pump rate', description: line, created: '2026-12-01T08:00:00Z' }).eventDate;
  assert.equal(date('Date of event: 2026-11-03'), '2026-11-03');
  assert.equal(date('Date of event: 3 November 2026'), '2026-11-03');
  assert.equal(date('Occurred on 21st Nov 2026'), '2026-11-21');
  for (const bad of ['2026-13-45', '2026-02-30', '2999-01-01']) assert.equal(date(`Date of event: ${bad}`), '2026-12-01');
  // A record stored by an earlier version may still hold a bad date.
  assert.doesNotThrow(() => summarize([{ ...records[0], eventDate: '2026-13-45' }], { asOf: '2026-12-01' }));
});

test('monthly digest: a fix is listed in the month it was completed', async () => {
  const { buildDigest } = await import('../src/engine/index.js');
  const action = { key: 'SAFE-70', from: 'SAFE-5', text: 'Lock the pump', createdAt: '2026-10-25', status: 'Done', done: true, doneAt: '2026-11-04T10:00:00.000+0000' };
  const done = (month) => buildDigest({ records, signals: [], actions: [action], month, projectKey: 'SAFE' });
  assert.equal(done('2026-11').stats.actionsDone, 1);
  assert.equal(done('2026-12').stats.actionsDone, 0);
  assert.ok(done('2026-10').body.includes('Lock the pump'), 'still listed as raised in October');
});

test('monthly digest: counts, comparison, patterns, fixes and escaping', async () => {
  const { buildDigest, previousMonth, monthLabel, reportMonths, detectSignals: ds } = await import('../src/engine/index.js');
  assert.equal(previousMonth('2026-01'), '2025-12');
  assert.equal(monthLabel('2026-11'), 'November 2026');
  assert.deepEqual(reportMonths(records).slice(0, 3), ['2026-11', '2026-10', '2026-09']);
  const signals = ds(records, { asOf: '2026-11-20' });
  const pump = signals.find((s) => /VitaFlow 300/.test(s.title));
  const evil = records.map((r) => (r.key === 'SAFE-5' ? { ...r, summary: '<b>x</b>' } : r));
  const d = buildDigest({
    records: evil,
    signals,
    month: '2026-11',
    projectKey: 'SAFE',
    baseUrl: 'https://site.atlassian.net',
    actions: [
      { key: 'SAFE-70', from: 'SAFE-5', text: 'Enforce smart-pump hard limits for this drug and concentration', strength: 'strong', createdAt: '2026-11-25', status: 'Done', done: true },
    ],
    impacts: { [pump.id]: { text: 'too early to judge', verdict: 'too-early' } },
  });
  assert.equal(d.title, 'Safety learning digest: SAFE, November 2026');
  const nov = records.filter((r) => r.eventDate.startsWith('2026-11')).length;
  const oct = records.filter((r) => r.eventDate.startsWith('2026-10')).length;
  assert.equal(d.stats.reports, nov);
  assert.equal(d.stats.previous, oct);
  assert.match(d.body, new RegExp(`${nov} safety reports in November 2026`));
  assert.ok(d.body.includes('Thank you to everyone who reported'));
  assert.ok(d.body.includes('Patterns this month') && d.body.includes(pump.title));
  assert.ok(d.body.includes('too early to judge'));
  assert.ok(d.body.includes('https://site.atlassian.net/browse/SAFE-70'));
  assert.ok(!d.body.includes('Enforce smart-pump hard limits for this drug and concentration</li>') || d.body.includes('done'));
  // The completed fix is not listed again under "strong fixes not yet acted on".
  const openPart = d.body.split('Strong fixes not yet acted on')[1] || '';
  assert.ok(!openPart.includes('Enforce smart-pump hard limits for this drug and concentration'));
  assert.ok(!d.body.includes('<b>x</b>'));
  assert.ok(d.body.includes('1 report was written in Bangla') || !records.some((r) => r.language === 'bn' && r.eventDate.startsWith('2026-11')));
});

test('LASA watch: pairs, strengths and frequency flagged on a single report; no false alarms', async () => {
  const { lasaFlags, lasaWatch } = await import('../src/engine/index.js');
  const labels = (t) => lasaFlags(t).map((f) => f.label);
  assert.deepEqual(labels('Hydroxyzine 25 mg was given instead of hydralazine.'), ['hydralazine ↔ hydroxyzine']);
  assert.ok(lasaFlags('Dopamine infusion started; the dobutamine bag looked similar.')[0].advice.includes('DOPamine / DOBUTamine'));
  assert.deepEqual(labels('Patient on hydralazine for blood pressure, given on time.'), [], 'one name without a mix-up is not flagged');
  assert.deepEqual(labels('Heparin rate 180 ml/hr instead of 18 ml/hr.'), [], 'a rate error is not a strength mix-up');
  assert.deepEqual(labels('Morphine 10 mg given as prescribed.'), []);
  // Found by scanning the held-out set: a rate or dose error with one name of a pair is not a name mix-up.
  assert.deepEqual(labels('Syringe driver for morphine set to 24 ml/hr instead of 2.4 ml/hr.'), []);
  assert.deepEqual(labels('Wrong dose of morphine (10 mg instead of 1 mg) given.'), ['morphine (strengths)']);
  assert.deepEqual(labels('Patient given morphine instead of hydromorphone.'), ['hydromorphone ↔ morphine']);
  assert.deepEqual(labels('Picked the wrong ampoule: dobutamine.'), ['dopamine ↔ dobutamine']);
  assert.deepEqual(labels('Picked potassium chloride 20 mmol by mistake.'), ['potassium chloride (strengths)']);
  assert.deepEqual(labels('Methotrexate prescribed daily instead of weekly.'), ['methotrexate (dosing frequency)']);
  const watch = lasaWatch(records);
  const k = watch.find((g) => /potassium/.test(g.label));
  assert.deepEqual(k.keys, ['SAFE-6', 'SAFE-7', 'SAFE-8', 'SAFE-9']);
  assert.ok(!watch.some((g) => g.keys.includes('SAFE-1')), 'pump rate errors are not strength mix-ups');
});
