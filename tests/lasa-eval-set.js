// Look-alike / sound-alike evaluation set: short near-miss reports with the flags a
// medication-safety pharmacist would expect. Half should be flagged; the other half name
// the same high-alert or confusable medicines but describe a different error (rate,
// timing, wrong patient, allergy), so a flag there is a false alarm.
// Written after the LASA watch was built, but before it was run on these cases.
// Synthetic; no real patients.
//
// `flags` lists the expected labels exactly as lasaFlags() writes them; [] means "no flag".
export default [
  // Should be flagged: confusable names
  { text: 'Pharmacy dispensed hydroxyzine against a prescription for hydralazine. Nurse spotted the box at the bedside before giving it.', flags: ['hydralazine ↔ hydroxyzine'] },
  { text: 'Dobutamine syringe prepared when dopamine was prescribed. Labels are nearly identical. Picked up at second check.', flags: ['dopamine ↔ dobutamine'] },
  { text: 'Vincristine and vinblastine stored on the same shelf in the chemo fridge. Wrong one picked, caught by the pharmacist.', flags: ['vinblastine ↔ vincristine'] },
  { text: 'Order for carboplatin, cisplatin bag sent up from pharmacy. Oncology nurse noticed on checking against the chart.', flags: ['carboplatin ↔ cisplatin'] },
  { text: 'Prednisolone given? No - prednisone was on the chart, and the two names were confused on the handwritten kardex.', flags: ['prednisone ↔ prednisolone'] },
  { text: 'Verbal order for clonidine heard as clonazepam. Sound-alike names. Nurse read back and it was corrected.', flags: ['clonidine ↔ clonazepam'] },
  { text: 'Tramadol picked instead of trazodone from the night cupboard; similar packaging. Patient queried the tablet.', flags: ['tramadol ↔ trazodone'] },
  { text: 'Hydromorphone selected in error on the automated cabinet when morphine was ordered. Caught at the bedside scan.', flags: ['hydromorphone ↔ morphine'] },
  { text: 'Noradrenaline infusion label looked similar to the adrenaline one; wrong syringe almost connected in ICU.', flags: ['noradrenaline ↔ adrenaline'] },
  { text: 'Metformin and metronidazole mixed up on the discharge prescription. GP pharmacist rang to query.', flags: ['metformin ↔ metronidazole'] },
  { text: 'Quinidine dispensed by mistake for quinine. Spotted by the ward pharmacist.', flags: ['quinine ↔ quinidine'] },
  { text: 'Glyburide given in place of glipizide? Checked - wrong drug drawn from stock, caught before administration.', flags: ['glipizide ↔ glyburide'] },
  // Should be flagged: strengths and frequency of high-alert medicines
  { text: 'Heparin 5000 units/ml vial picked up instead of the 1000 units/ml vial. Same colour cap. Second nurse caught it.', flags: ['heparin (strengths)'] },
  { text: 'Insulin: 10 units written as 10U and read as 100 units. Wrong dose drawn up, noticed before it was given.', flags: ['insulin (strengths)'] },
  { text: 'Morphine 30 mg/ml ampoule taken in error instead of 10 mg/ml from the CD cupboard. Caught at the double check.', flags: ['morphine (strengths)'] },
  { text: 'Methotrexate 10 mg prescribed daily on admission; patient takes it weekly on Mondays. Pharmacist queried.', flags: ['methotrexate (dosing frequency)'] },
  { text: 'Wrong concentration of potassium chloride drawn up for the infusion; the ampoules look alike. Noticed on checking.', flags: ['potassium chloride (strengths)'] },
  // Should not be flagged: same medicines, different error
  { text: 'Heparin infusion running at 18 ml/hr instead of 1.8 ml/hr after a pump programming slip. Second nurse caught it.', flags: [] },
  { text: 'Morphine PCA started 2 hours late because the pump was not available.', flags: [] },
  { text: 'Insulin given to the patient in bed 4 instead of bed 5. Wristbands not checked.', flags: [] },
  { text: 'Patient allergic to morphine; allergy band missing. Pharmacist spotted the allergy before the dose.', flags: [] },
  { text: 'Hydralazine dose omitted overnight because the ward ran out of stock.', flags: [] },
  { text: 'Potassium chloride infusion bag hung without a second check; correct bag and rate. Reported as a process gap.', flags: [] },
  { text: 'Methotrexate weekly dose given on the right day; documentation missing from the chart.', flags: [] },
  { text: 'Prednisolone prescribed at the correct dose but not given before theatre; patient was nil by mouth.', flags: [] },
  { text: 'Dopamine infusion line disconnected at the hub; reconnected and patient stable.', flags: [] },
  { text: 'Tramadol given 4 hours early because the timing on the chart was unclear.', flags: [] },
  { text: 'Clonazepam missed for two doses after transfer from ICU; handover did not mention it.', flags: [] },
  { text: 'Adrenaline auto-injector out of date on the resuscitation trolley. Replaced.', flags: [] },
  { text: 'Metronidazole infusion given over 10 minutes instead of 20 minutes.', flags: [] },
];
