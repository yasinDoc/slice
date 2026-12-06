// Look-alike / sound-alike (LASA) medicine watch. A single report involving a known
// confusable pair is flagged straight away, before a pattern of three builds up.
// Pairs and tall-man lettering follow widely used safety lists (ISMP / FDA tall-man
// lettering). Hospitals should review and extend this list for their own formulary.

/** Confusable name pairs, with the tall-man lettering used on labels and screens. */
export const LASA_PAIRS = [
  { names: ['hydralazine', 'hydroxyzine'], tallMan: ['hydrALAZINE', 'hydrOXYzine'] },
  { names: ['hydromorphone', 'morphine'], tallMan: ['HYDROmorphone', 'morphine'] },
  { names: ['dopamine', 'dobutamine'], tallMan: ['DOPamine', 'DOBUTamine'] },
  { names: ['noradrenaline', 'adrenaline'], tallMan: ['NORadrenaline', 'adrenaline'] },
  { names: ['norepinephrine', 'epinephrine'], tallMan: ['NORepinephrine', 'EPINEPHrine'] },
  { names: ['vinblastine', 'vincristine'], tallMan: ['vinBLAStine', 'vinCRIStine'] },
  { names: ['carboplatin', 'cisplatin'], tallMan: ['CARBOplatin', 'CISplatin'] },
  { names: ['prednisone', 'prednisolone'], tallMan: ['predniSONE', 'prednisoLONE'] },
  { names: ['chlorpromazine', 'chlorpropamide'], tallMan: ['chlorproMAZINE', 'chlorproPAMIDE'] },
  { names: ['clonidine', 'clonazepam'], tallMan: ['cloNIDine', 'clonazePAM'] },
  { names: ['metformin', 'metronidazole'], tallMan: ['metFORMIN', 'metroNIDAZOLE'] },
  { names: ['tramadol', 'trazodone'], tallMan: ['traMADol', 'traZODone'] },
  { names: ['quinine', 'quinidine'], tallMan: ['quiNINE', 'quiNIDine'] },
  { names: ['sulfasalazine', 'sulfadiazine'], tallMan: ['sulfaSALAzine', 'sulfADIAZINE'] },
  { names: ['glipizide', 'glyburide'], tallMan: ['glipiZIDE', 'glyBURIDE'] },
];

/** High-alert medicines where different strengths or frequencies are easily confused. */
export const STRENGTH_RISKS = [
  { name: 'potassium chloride', kind: 'strength', advice: 'Remove concentrated potassium from ward stock; use pre-mixed bags and store strengths apart.' },
  { name: 'heparin', kind: 'strength', advice: 'Stock one heparin strength per area where possible; separate flush (10 units/ml) from treatment strengths.' },
  { name: 'insulin', kind: 'strength', advice: 'Never abbreviate "units" as "U"; use insulin syringes only; double-check every dose.' },
  { name: 'morphine', kind: 'strength', advice: 'Separate morphine strengths; check mg vs ml at the bedside.' },
  { name: 'methotrexate', kind: 'frequency', advice: 'Prescribe oral methotrexate weekly only, with the day of the week written out; flag daily orders in the system.' },
];

// For strength risks, a rate error ("180 ml/hr instead of 18") is not a strength mix-up,
// so a bare "instead of" is not enough.
const STRENGTH_CONFUSION = /\b(?:wrong (?:strength|concentration|vial|ampoule|dose)|mix(?:ed)?[- ]?up|confused|look[- ]alike|sound[- ]alike|similar (?:packaging|labels?)|look(?:ed|s)? (?:very )?similar|picked (?:the wrong|\d+)|(?:picked|taken|drawn|grabbed|selected)(?: up| out)? instead of|same colou?r (?:cap|label|packaging|box)|by mistake|in error|selected (?:the wrong|in error)|daily instead of weekly|weekly instead of daily|prescribed daily|\d+ ?(?:mg|mmol|units?(?:\/ml)?) instead of)\b/i;
const has = (text, name) => new RegExp(`(?<![a-z])${name}(?![a-z])`, 'i').test(text);
// For a pair named only once, the report must describe the drug itself being confused.
// A wrong dose or rate ("10 mg instead of 1 mg", "24 ml/hr instead of 2.4") is not a
// look-alike name error, so dose, rate and bare "instead of" cues do not count.
const CONFUSION = /\b(?:wrong (?:drug|medication|medicine|vial|ampoule|syringe|bag)|mix(?:ed)?[- ]?up|confused|look[- ]alike|sound[- ]alike|similar (?:packaging|labels?|names?)|look(?:ed|s)? (?:very )?similar|picked (?:up )?the wrong|selected (?:the wrong|in error)|(?:given|drew up|picked|selected|dispensed) [a-z]+ instead of [a-z]+(?! ?\d))\b/i;

/**
 * Flags for one report. A pair is flagged when both names appear, or when one appears
 * in a report that describes a mix-up. A strength or frequency risk is flagged when the
 * medicine appears in a report that describes a mix-up.
 * @returns {Array<{ id, kind, label, tallMan?, advice }>}
 */
export function lasaFlags(text) {
  const t = String(text || '');
  const flags = pairFlags(t, LASA_PAIRS);
  // A medicine already flagged in a name mix-up is not also a strength mix-up.
  const inPair = new Set(flags.flatMap((f) => f.id.slice(5).split('/')));
  for (const r of STRENGTH_RISKS) {
    if (inPair.has(r.name)) continue;
    if (has(t, r.name) && STRENGTH_CONFUSION.test(t)) {
      flags.push({ id: `${r.kind}:${r.name}`, kind: r.kind, label: `${r.name} (${r.kind === 'strength' ? 'strengths' : 'dosing frequency'})`, advice: r.advice });
    }
  }
  return flags;
}

/** Flags for confusable name pairs only (built-in or a hospital's own). */
export function pairFlags(text, pairs) {
  const t = String(text || '');
  const confusion = CONFUSION.test(t);
  const flags = [];
  for (const p of pairs) {
    const found = p.names.filter((n) => has(t, n));
    if (found.length === 2 || (found.length === 1 && confusion)) {
      flags.push({
        id: `pair:${p.names.join('/')}`,
        kind: 'pair',
        label: `${p.names[0]} ↔ ${p.names[1]}`,
        tallMan: p.tallMan,
        custom: p.custom || undefined,
        advice: `Use tall-man lettering (${p.tallMan.join(' / ')}) on labels, shelves and screens, and store them apart.`,
      });
    }
  }
  return flags;
}

const NAME = /^[A-Za-z][A-Za-z -]{1,38}[A-Za-z]$/;

/**
 * A hospital's own look-alike pairs, one per line: "hydrALAZINE / hydrOXYzine".
 * "/", "," and "↔" separate the names; capitals are kept as tall-man lettering.
 * Pairs already on the built-in list are skipped. Throws with the line number on a bad line.
 * @returns {Array<{ names: string[], tallMan: string[], custom: true }>}
 */
export function parseCustomPairs(input) {
  const builtIn = new Set(LASA_PAIRS.map((p) => [...p.names].sort().join('/')));
  const seen = new Set();
  const out = [];
  const lines = String(input || '').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const parts = line.split(/\s*(?:\/|,|↔)\s*/).filter(Boolean);
    if (parts.length !== 2 || !parts.every((p) => NAME.test(p))) {
      throw new Error(`Look-alike pairs, line ${i + 1}: write two medicine names separated by "/", for example hydrALAZINE / hydrOXYzine.`);
    }
    const names = parts.map((p) => p.toLowerCase().replace(/\s+/g, ' '));
    if (names[0] === names[1]) throw new Error(`Look-alike pairs, line ${i + 1}: the two names are the same.`);
    const id = [...names].sort().join('/');
    if (builtIn.has(id) || seen.has(id)) return;
    seen.add(id);
    out.push({ names, tallMan: parts, custom: true });
  });
  if (out.length > 50) throw new Error('Look-alike pairs: at most 50 of your own pairs.');
  return out;
}

/** Group flags across records for the dashboard: one row per pair or medicine. */
export function lasaWatch(records) {
  const groups = new Map();
  for (const r of records) {
    for (const f of r.lasa || []) {
      if (!groups.has(f.id)) groups.set(f.id, { ...f, keys: [] });
      groups.get(f.id).keys.push(r.key);
    }
  }
  return [...groups.values()].sort((a, b) => b.keys.length - a.keys.length);
}
