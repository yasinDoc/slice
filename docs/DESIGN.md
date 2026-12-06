# Slice: design

> Most harm in hospitals shows up first as a near-miss that nobody connected to the others.
> Slice connects them.

## 1. The problem

Hospitals ask staff to report near-misses: errors caught before they reached a patient,
or that caused no harm. Each report is reviewed on its own. When the same failure finally
does harm a patient, the investigation usually finds earlier reports of the same thing.
They were filed in different weeks, by different people, in slightly different words.

James Reason's **Swiss cheese model** explains why. Every safety system is a stack of
defensive layers (the "slices"). Each layer has holes, and harm happens when the holes in
every layer line up. Near-miss reports show where the holes are, but only if someone
reads them side by side.

## 2. What Slice does

| Step | What happens | Where |
|---|---|---|
| **Capture** | Staff file a near-miss as a Jira or JSM work item in the safety project (`SAFE` by default) | Jira / JSM |
| **Protect** | Patient identifiers (names, MRNs, DOB, phone, email, bed numbers) are redacted before anything is stored | `src/engine/redact.js` |
| **Understand** | Each report is turned into facets: category, location, device, drug, shift, contributing factors, and the defence that caught it | `src/engine/extract.js` |
| **Slice** | Contributing factors are mapped onto Reason's four layers: organisation, supervision, preconditions, unsafe acts | `src/engine/lexicon.js` |
| **Connect** | Each new report is compared with the history and grouped into signals ("4th pump-rate error on Ward 6 in 30 days") | `src/engine/similarity.js`, `signals.js` |
| **Check protocols** | Matching Confluence protocols are found and flagged if their review date is more than 24 months old | `src/engine/rca.js` |
| **Recommend** | System-level fixes for the layers with holes, sorted by the action hierarchy (strong → intermediate → weak) | `src/engine/rca.js` (`recommend`) |
| **Act** | After a human agrees, Slice creates a linked Jira action item (panel button or Rovo) | `createAction`, `create-safety-action` |
| **Close the loop** | Each signal tracks its action items, their live status, and recurrence since the first action vs an equal window before | `src/engine/impact.js` |
| **Brief** | A Confluence page per signal: layers, defences, fixes, stale protocols, linked timeline, decision checklist | `src/engine/brief.js`, `publishPage` |
| **Watch look-alikes** | A single report naming a known look-alike / sound-alike pair, or a mix-up of a high-alert strength or frequency, is flagged at once with tall-man lettering and advice. Admins add their own pairs in Settings; these are applied when reports are read, so they work at once without re-indexing | `src/engine/lasa.js` (`parseCustomPairs`), `withCustomLasa` |
| **Share the learning** | A monthly Confluence digest per project: reports vs last month, patterns and "did it work?", fixes, layers, defences, hotspots, questions for the team. Published on demand, or on the 1st of each month by a `scheduledTrigger` when turned on (a failed run is retried daily for the first week, and a published month is remembered so it never repeats); republishing updates the page in place | `src/engine/digest.js`, `publishDigest`, `onDailySchedule` |
| **Oversee** | Project dashboard: signals, Swiss cheese profile, top causes, defences that held, weekly trend | `jira:projectPage`, `src/engine/dashboard.js` |
| **Converse** *(Rovo sites)* | The Slice agent answers questions and drafts an RCA using the same actions | `rovo:agent`, `rovo:skill`, `action` ×8 |

## 3. Principles

1. **Blame-free.** Slice looks for system causes. It never ranks, scores or names individuals.
   The agent prompt forbids it.
2. **Humans decide.** Slice drafts and suggests. People approve every change. The only
   automatic write is a signal comment with a label, and admins can switch that off.
3. **No patient data stored.** Redaction runs before storage. Only redacted text and
   facets are kept in Forge storage.
4. **Runs on Atlassian.** No external egress. The pattern engine is deterministic and
   explainable, and runs inside Forge. All language generation goes through Rovo.
5. **Not clinical decision support.** Slice supports safety learning and quality
   improvement. It does not advise on the care of individual patients.
6. **Explainable.** Every match shows its reasons ("same device · same ward · night shift").

## 4. Architecture

![Slice architecture](img/architecture.svg)

- **Trigger** (`avi:jira:created|updated|deleted:issue`): fetch the issue, skip Slice's own
  action items (label `slice-action`), redact, extract and store. On delete, drop the record. Then
  check signals and comment once per report per signal.
- **Engine** (`src/engine/*`): pure JavaScript with no Forge imports, unit-tested with `node --test`.
- **Surfaces**: the issue panel, dashboard and settings (UI Kit resolvers), and the Rovo actions,
  all call the same engine, so behaviour is identical everywhere.
- **Scope**: only issues in configured safety projects are indexed or matched. On other projects
  the panel says so, and re-indexing removes any stray records.
- **Permissions**: user-facing results are filtered to issues the current user can open. Settings
  and demo data require the Jira `ADMINISTER` permission. Writes that a user triggers run as that user.

### Data model (KVS)

| Key | Value |
|---|---|
| `report:<ISSUE-KEY>` | `{ key, summary, text, eventDate, category, location, device, deviceModel, drug, shift, outcome, factors[], lasa[], defences[], tokens[], language, redactions }`, all redacted |
| `alert:<signalId>` | `{ keys[], count, at }`: reports already alerted for this signal (one comment per report) |
| `settings` | `{ projectKeys: ["SAFE"], commentOnSignal: true, minSignalCount: 3, windowDays: 90, thankReporters: true, autoDigest: false, lasaPairs: "", supportNote: true, supportUrl: "" }` |
| `action:<ISSUE-KEY>` | `{ key, from, text, strength, createdAt }`: action items Slice created (excluded from indexing via the `slice-action` label) |
| `thanked:<ACTION-KEY>` | `{ targets[], at }`: reports already thanked for a completed action |
| `feedback:<ISSUE-KEY>` | `{ notRelated[] }`: matches a user marked "not related", hidden for that report |

### Similarity

The score between two reports is a weighted sum (weights in `similarity.js`):

| Facet | Weight |
|---|---|
| category | 0.30 |
| device (model match counts in full; a generic device type counts 60%) | 0.20 |
| location | 0.15 |
| drug | 0.10 |
| contributing factors (Jaccard) | 0.10 |
| shift | 0.05 |
| text (term cosine) | 0.10 |

A report counts as "similar" at a score of 0.45 or more. A **signal** is a group of at least
`minSignalCount` (default 3) reports within the look-back window (default 90 days) that share one of:

- the same **category and location** (e.g. infusion errors on Ward 6)
- the same **category and device model** (e.g. infusion errors on VitaFlow 300)
- the same **drug** (e.g. potassium chloride)

Signals whose reports are a subset of a larger signal are merged into it. Both thresholds are
admin settings.

### Outcome levels

Each report gets one outcome, following standard patient-safety levels:

| Outcome | Meaning | Examples Slice recognises |
|---|---|---|
| `near-miss` | Caught before it reached the patient | "caught before it was given", "nearly given" |
| `no-harm` | Reached the patient, no harm | "fell, no injury", "given 40 minutes late" |
| `harm` | Reached the patient and caused harm | "small bruise", "developed bleeding", "needed naloxone" |
| `severe-harm` | Severe harm or death | "cardiac arrest", "transferred to ICU" |

Clinical findings are not harm ("an X-ray showing a fracture"), and a reporter's explicit "no harm"
always overrides them.

### Negation and shorthand

A factor, defence or harm term only counts if no negation cue ("no", "not", "without", "denied"…)
appears shortly before it in the same clause. So "staff were not tired" is not fatigue, and "no
double check was done" is a missing check, never a defence that held. Common shorthand ("pt",
"pts", "meds", "abx") is expanded before detection. The stored text is unchanged.

### Accuracy

A held-out evaluation set (`tests/eval-set.js`, 30 reports) is scored on every test run, and the
build fails below 90% for category, location and outcome, below 85% for factor and defence
recall, or on any negation error. Current results: category 97%, location 100%, outcome 100%,
factors and defences 100%.

### Closing the loop with reporters

When a Slice action item moves to a *done* status, the trigger finds its source report (Slice's
record, or the linked report in Jira), finds the signal that report belongs to, and posts one
thank-you on every report in it: the fix, its key and the pattern, and never any names. Each action
thanks once (`thanked:<ACTION-KEY>`), and admins can switch it off.

### Staff support ("second victim")

On reports where harm reached the patient, the panel shows a short support note for staff who were
involved, with an optional link to the organisation's wellbeing service (admin setting, https only).

### Bangla

`src/engine/bangla.js` converts Bangla digits to ASCII, then rewrites Bangla clinical phrases into the
engine's vocabulary before detection, including Bangla's after-the-verb negation ("ক্লান্ত ছিলেন না" →
"not tired"). Redaction also covers Bangla honorific names and bed numbers. The stored text keeps its
language, and the panel tags it **বাংলা**. Because detection runs on the shared vocabulary, a Bangla
report joins the same signals as English ones.

### Recommendation strength

The strength levels follow the action hierarchy used in safety science (strongest first):

- **Strong:** forcing functions, physical redesign, removing the hazard.
  Examples: separate storage, smart-pump hard limits.
- **Intermediate:** standardisation, checklists, redundancy.
  Examples: an independent double check, barcode scanning.
- **Weak:** training, a new policy, warnings.

Fixes are listed strongest first, and the agent's prompt tells it never to propose weak fixes alone.

## 5. Bonus-prize mapping

| Bonus | Module |
|---|---|
| Best Agents (entered) | `rovo:agent` Slice, eight reusable `action` modules and the `rovo:skill` safety-rca |
| Best MCP (not entered) | `rovo:mcp` is included but could not be verified without Rovo |
| Teamwork Graph | Planned: links reports, protocols, wards and actions in the graph |
| Marketplace | The no-egress, identifier-free design is built with a listing in mind |

## 6. Roadmap

- [x] Engine: redaction, extraction, Swiss cheese layers, similarity, signals, RCA draft
- [x] Forge: trigger indexing, Rovo agent, actions, skill, MCP, issue panel
- [x] Synthetic seed data with deliberate clusters
- [x] Project dashboard, admin settings (admin-only, validated), one-click demo data
- [x] Recommended fixes with one-click linked action items in the panel
- [ ] Assignable investigator (`rovo:agentConnector`, which needs a remote A2A service)
- [x] Confluence "safety signal brief" per signal (dashboard button and Rovo action)
- [ ] Teamwork Graph objects for reports and protocols
- [x] Action tracking per signal with live status and a before/after recurrence check
- [ ] Feedback-driven tuning of similarity weights
