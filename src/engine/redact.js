// Removes patient identifiers BEFORE anything is stored or sent to Rovo.
// Deliberately conservative: over-redacting a word is cheaper than leaking an identifier.

const RULES = [
  // Record numbers: "MRN 4471-22", "Hospital no: A12345", "NHS number 943 476 5919"
  {
    tag: '[ID]',
    re: /\b(?:MRN|NHS(?:\s*(?:no|number))?|hospital\s*(?:no|number)|patient\s*id|record\s*(?:no|number)|UHID)\b\.?[:#\s]*[A-Z0-9][A-Z0-9 -]{3,14}\d\b/gi,
  },
  // Dates of birth, day-first or year-first: "DOB 12/03/1985", "born 12.03.1985",
  // "date of birth: 1985-03-12". Event dates ("Date of event: 2026-11-03") are kept.
  {
    tag: '[DOB]',
    re: /\b(?:DOB|D\.O\.B\.?|date of birth|born(?: on)?)[:\s]*(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}[/.-]\d{1,2}[/.-]\d{1,2})\b/gi,
  },
  // Street addresses: "12 Green Road", "4B High St", "221 Baker Street"
  {
    tag: '[ADDRESS]',
    re: /\b\d{1,4}[A-Z]?,?\s+(?:[A-Z][a-z]+\s+){1,3}(?:Road|Rd|Street|St|Lane|Ln|Avenue|Ave|Close|Drive|Way|Crescent|Place|Square|Terrace|Sarani|Lane)\b\.?/g,
  },
  // Emails
  { tag: '[EMAIL]', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  // Phone-like numbers (7+ digits with separators)
  { tag: '[NUMBER]', re: /(?<![\w.])(?!\d{4}-\d{2}-\d{2}(?!\d))(?:\+?\d[\d\s-]{7,}\d)(?![\w.])/g },
  // Honorific + name: "Mrs Rahman", "Mr. John Smith"
  { tag: '[NAME]', re: /\b(?:Mr|Mrs|Ms|Miss|Mx)\.?\s+[A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?/g },
  // "patient John Smith", "pt named Ayesha Khan"
  {
    tag: '[NAME]',
    re: /\b(?<lead>(?:[Pp]atient|[Pp]t\.?)\s+(?:named\s+|called\s+)?)[A-Z][a-z'-]+\s+[A-Z][a-z'-]+/g,
    keepGroup: 'lead',
  },
  // Bangla honorific + name: "জনাব রহিম", "মিসেস ফাতেমা বেগম"
  { tag: '[NAME]', re: /(?:জনাব|জনাবা|মিসেস|মিস্টার|মিঃ|মোসাম্মৎ|মোঃ)\s+[ঀ-৿]+(?:\s+[ঀ-৿]+)?/g },
  // Bangla bed numbers: "বেড ১২" (digits are normalised to ASCII before redaction)
  { tag: 'bed [N]', re: /বেড\s*(?:নং\.?\s*)?\d+/g },
  // Bed / room numbers can identify a patient on a given night
  { tag: 'bed [N]', re: /\bbed\s*(?:no\.?\s*)?\d+[A-Z]?\b/gi },
  { tag: 'room [N]', re: /\broom\s*\d+[A-Z]?\b/gi },
];

/**
 * @param {string} text
 * @returns {{ text: string, redactions: number }}
 */
export function redact(text) {
  let out = String(text || '');
  let redactions = 0;
  for (const rule of RULES) {
    out = out.replace(rule.re, (...args) => {
      redactions++;
      if (rule.keepGroup) {
        const groups = args[args.length - 1];
        return `${groups[rule.keepGroup]}${rule.tag}`;
      }
      return rule.tag;
    });
  }
  return { text: out, redactions };
}
