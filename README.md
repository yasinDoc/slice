<p align="center"><img src="assets/slice-icon.svg" width="96" alt="Slice logo: four cheese slices with the holes lined up"></p>

<h1 align="center">Slice</h1>

<p align="center"><b>Hospital near-misses, connected before the holes line up.</b><br>
A patient-safety learning app for Jira, Confluence and Rovo, built on Atlassian Forge.</p>

<p align="center">
  <a href="https://github.com/yasinDoc/slice/actions/workflows/test.yml"><img src="https://github.com/yasinDoc/slice/actions/workflows/test.yml/badge.svg" alt="tests"></a>
  <img src="https://img.shields.io/badge/Atlassian-Forge-0C66E4" alt="Atlassian Forge">
  <img src="https://img.shields.io/badge/Runs%20on%20Atlassian-eligible-1F845A" alt="Runs on Atlassian eligible">
  <img src="https://img.shields.io/badge/external%20calls-none-1F845A" alt="No external calls">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#try-it-in-5-minutes">Try it</a> ·
  <a href="#what-slice-does">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#accuracy">Accuracy</a> ·
  <a href="docs/DESIGN.md">Design</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="docs/SUBMISSION.md">Codegeist kit</a>
</p>

---

## The problem

Most harm to patients in hospital shows up first as a **near-miss**: a wrong pump rate caught by a
second nurse, a mislabelled blood tube rejected by the lab. Hospitals ask staff to report these, but
each report is reviewed on its own. When the same failure finally reaches a patient, the
investigation finds the earlier warnings, filed weeks apart in different words. The knowledge was
there. Nothing connected it.

<p align="center"><img src="docs/img/swiss-cheese.svg" alt="Swiss cheese model: four defensive layers with holes that line up, letting a hazard through until a final safeguard stops it" width="900"></p>

James Reason's **Swiss cheese model** explains why: every safety system is a stack of defensive
layers, each with holes, and harm happens when the holes line up. **Slice reads every near-miss
report, works out which layers had holes, and tells you when the same holes keep appearing.**

> 🧀 **Slice signal: 6 infusion / IV pump reports involving VitaFlow 300 in Ward 6 in 83 days.**
> Preconditions 6/6 (confusing device interface, interruption, fatigue) · Unsafe acts 6/6 (wrong rate).
> The slice that held: smart-pump dose limit. Related protocol: last reviewed **56 months ago**.
> Strongest fix: *enforce smart-pump hard limits for this drug and concentration*. **[Create action]**

*A real signal from Slice's synthetic demo data, as shown in Jira.*

## What Slice does

| | |
|---|---|
| 🔒 **Redacts first** | Patient names, record numbers, dates of birth, phone numbers, emails, street addresses and bed numbers are removed **before** anything is stored |
| 🏷️ **Understands each report** | Category, ward, device model, drug, shift, outcome (near-miss, no-harm, harm), contributing factors, and the defence that caught the error. Understands negation ("staff were **not** tired") and clinical shorthand ("pt") |
| 🧀 **Slices it** | Maps contributing factors onto Reason's four layers: organisation, supervision, preconditions, unsafe acts |
| 🔗 **Connects the dots** | Explainable similarity (*"same device model · same ward · night shift"*) and automatic **signals** for recurring patterns |
| 🔔 **Alerts in context** | When a new report joins a pattern, Slice comments on it once and labels it `slice-signal` |
| 📄 **Checks protocols** | Finds the relevant Confluence protocols and flags any not reviewed in 24 months |
| 🛠️ **Recommends fixes** | System-level fixes ranked by the safety action hierarchy: strong (redesign) before intermediate (checks) before weak (training) |
| ✅ **Turns them into work** | One click creates a linked Jira action item, after a human agrees |
| 🙏 **Thanks the reporters** | When a fix from a pattern is done, every report in that pattern gets a note: *"Your report made a difference"*. Never names anyone |
| 💛 **Looks after staff** | Reports where harm reached the patient show a gentle staff-support note, with an optional link to your wellbeing service |
| 💊 **Watches look-alike medicines** | A single report naming a known look-alike / sound-alike pair (hydrALAZINE / hydrOXYzine) or a strength mix-up (concentrated potassium, weekly methotrexate given daily) is flagged at once, with tall-man lettering and storage advice, before a pattern of three builds up. Hospitals add pairs from their own formulary in Settings |
| 🇧🇩 **Understands Bangla** | Reports written in Bangla (বাংলা) are understood, redacted and matched into the same signals as English ones |
| 🔁 **Closes the loop** | Each signal tracks its action items, their live status, and **did it work?**: recurrence since the first action vs the same period before |
| 📝 **Briefs the committee** | One click publishes a Confluence **safety signal brief**: layers, defences that held, ranked fixes, stale protocols, a timeline linked to Jira, and a decision checklist |
| 📰 **Shares the learning** | A monthly **safety learning digest** in Confluence for every ward: reports vs last month, patterns and whether fixes worked, the slices that held, hotspots and questions for the team. One click, or automatic on the 1st of each month |
| 📊 **Shows the big picture** | A project dashboard: active signals, Swiss cheese profile, top causes, defences that held, weekly trend, latest reports |
| 🤖 **Talks via Rovo** | On Rovo-enabled sites: a Slice agent with eight actions and a reusable RCA skill, plus `rovo:mcp` tools |

### Where you find it in Atlassian

| Surface | What you see |
|---|---|
| **Issue panel** on every safety report | Signal banner, look-alike medicine warning, Swiss cheese layers, recommended fixes with **Create action**, similar reports with reasons, protocol staleness |
| **Slice safety signals** in the project sidebar | The dashboard: tiles, signal cards with actions, *did it work?* and **Publish brief to Confluence**, the look-alike medicine watch, the monthly digest, charts, latest reports |
| **Comments** on new reports | 🧀 signal alert with related reports and the layers that keep failing |
| **Confluence** | Signal briefs, monthly learning digests and the *Clinical Protocols* space |
| **Settings** (Administration → Connected apps → Slice → ⋯ → Configure) | Safety projects, signal threshold, look-back window, comments, reporter thank-yous, automatic monthly digest, your own look-alike medicine pairs, staff support note and link, **Load demo data** |

## Screenshots

*From a live production install, using the synthetic demo data.*

<table>
  <tr>
    <td width="50%"><img src="docs/img/dashboard.jpg" alt="Slice safety signals dashboard in Jira: stat tiles and signal cards with Swiss cheese layers, actions and Publish brief"><br><sub><b>Dashboard:</b> 4 signals, layers with holes, tracked actions and <i>did it work?</i></sub></td>
    <td width="50%"><img src="docs/img/panel-fixes.jpg" alt="Slice issue panel on SAFE-5: Swiss cheese layers, the slice that held, and recommended fixes with created action items"><br><sub><b>Issue panel:</b> layers, the slice that held, fixes ranked by strength, linked actions</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/brief.jpg" alt="Safety signal brief published to Confluence with a Swiss cheese table and the defences that held"><br><sub><b>Confluence brief:</b> one click, ready for the safety committee</sub></td>
    <td width="50%"><img src="docs/img/comment.jpg" alt="Slice comment on a new Jira report: signal title, related reports and the layers where the holes are lining up"><br><sub><b>Alert in context:</b> a new report joins the pattern, and Slice says so without blaming anyone</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/lasa.jpg" alt="Look-alike medicine watch on the Slice dashboard: concentrated potassium chloride strengths in SAFE-6 to SAFE-9 and methotrexate dosing frequency in SAFE-34, with advice"><br><sub><b>Look-alike medicine watch:</b> confusable strengths and frequencies, flagged from the first report</sub></td>
    <td width="50%"><img src="docs/img/digest.jpg" alt="Monthly safety learning digest in Confluence: 13 reports in November 2026, one fewer than October, with a patterns table and did it work?"><br><sub><b>Monthly learning digest:</b> what the ward reported, and what changed because of it</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/bangla.jpg" alt="A near-miss report written in Bangla, analysed by Slice: tagged বাংলা, heparin, Ward 6, night shift, and joined to the 7-report VitaFlow 300 pump signal"><br><sub><b>Bangla report:</b> written in বাংলা, understood by Slice and joined to the same pump signal as the English reports</sub></td>
  </tr>
</table>

## Try it in 5 minutes

1. Install Slice on a site with **Jira** (or Jira Service Management) and **Confluence**.
2. Create a Jira project with the key **`SAFE`**.
3. Open **Slice safety signals** in the project sidebar and click **Load demo data** (Jira admins).
   It creates 35 synthetic near-miss reports (one written in Bangla) and a *Clinical Protocols* Confluence space, then
   indexes everything. Clicking twice never duplicates anything. No API token or terminal needed.
   Demo dates are moved so the newest report is 3 days old, and clicking again later refreshes them,
   so the signals never age out of the 90-day window.
4. The dashboard shows **4 signals**: pump errors on Ward 6, look-alike potassium in ICU, specimen
   labelling in the emergency department, and falls on Ward 3.
5. Open **SAFE-5**. On a fresh install, click the cheese-slices icon above the description once to add the panel.
   Try **Create action** on the strongest fix.
6. On the dashboard, click **Publish brief to Confluence** on the pump signal and open the page.
   Then pick a month under **Monthly learning digest** and publish it. The **Look-alike medicine
   watch** card on the Signals tab already lists concentrated potassium and methotrexate.
7. Create a new report: *"VitaFlow 300 rate entered wrong again. Ward 6, night shift 03:00. Heparin
   rate entered 10x too high on the keypad, was interrupted. Second nurse double-checked and caught
   it."* Within 1–3 minutes Slice comments 🧀 on it.
8. On a Rovo-enabled site, pick the **Slice** agent in Rovo chat and ask *"What safety signals are
   emerging this month?"* or *"Draft an RCA for SAFE-5"*.

## How it works

<p align="center"><img src="docs/img/architecture.svg" alt="Architecture: Jira events feed a trigger that redacts and indexes reports into Forge storage; a pure tested engine powers the issue panel, dashboard, settings, Rovo agent and MCP; Slice writes comments, action items and Confluence pages back" width="900"></p>

- **A deterministic, explainable engine** ([`src/engine/`](src/engine)) does the analysis: a safety
  lexicon, redaction, weighted similarity (category, device, location, drug, factors, shift, text),
  signal detection, Swiss cheese profiles, fixes ranked by the action hierarchy, protocol staleness,
  briefs, monthly digests, a look-alike medicine watch and before/after impact. Every match shows its reasons, so a safety lead can check it or
  disagree with it.
- **Useful without AI, better with it.** Every outcome above works with no LLM. On Rovo-enabled
  sites, the agent adds conversation. Its [prompt](prompts/slice-agent.md) and
  [skill](skills/safety-rca/SKILL.md) enforce blame-free, cite-every-claim answers and forbid clinical advice.
- **Permission-aware.** Users only ever see reports they can already open in Jira. Settings, demo
  data and re-indexing are admin-only.

Full details: [docs/DESIGN.md](docs/DESIGN.md) (data model, scoring, signal rules).

## Accuracy

Slice's extraction is measured on a **held-out evaluation set** ([`tests/eval-set.js`](tests/eval-set.js)):
30 English near-miss reports written independently of the demo data, in varied wording and shorthand,
labelled the way a patient-safety reviewer would, plus 6 Bangla reports. CI fails if accuracy drops
below the thresholds. (The Bangla cases were written alongside the Bangla vocabulary, so they show it
works but are not as independent as the English set.) The look-alike medicine watch has its own
set ([`tests/lasa-eval-set.js`](tests/lasa-eval-set.js)): 17 reports that should be flagged, in varied
wording, and 13 that name the same medicines but describe a different error, such as a pump rate,
a late dose or an allergy.

| Measure | Result | Threshold |
|---|---|---|
| Incident category | **97%** | ≥ 90% |
| Location | **100%** | ≥ 90% |
| Outcome (near-miss / no-harm / harm) | **100%** | ≥ 90% |
| Contributing factors and defences found | **100%** | ≥ 85% |
| Negated phrases wrongly counted | **0** | must be 0 |
| Bangla reports fully correct (6) | **100%** | ≥ 80% |
| Look-alike medicine flags found (17, in 30 reports) | **100%** | ≥ 85% |
| Look-alike false alarms (13 reports that should not flag) | **0** | ≤ 1 |

Building the set found real weaknesses, and each one is now fixed: drug names did not count towards
*medication*, *"no double check was done"* was read as a defence that held, *"a CT showing a bleed"*
was read as harm to the patient, and falls without injury were not separated from near-misses.
The look-alike set scored 94% with 1 false alarm on its first run: *"vial picked up instead of"*
was not read as a strength mix-up, and a hydromorphone / morphine name mix-up was also flagged as a
morphine strength error. Both are fixed.
The one remaining disagreement (a misheard verbal order filed as *medication* rather than
*communication*) is a judgement call, so the engine was left as it is rather than tuned to the test.

## Principles

- **Blame-free.** Slice looks at systems, never individuals. It never ranks or names staff.
- **Identifiers never stored.** Redaction runs before storage. No account IDs, names or emails are kept.
- **Runs on Atlassian.** No external calls, no third parties, no tracking. See [PRIVACY.md](PRIVACY.md).
- **Humans decide.** Slice drafts and suggests. People approve every action.
- **Not clinical decision support.** Slice is for safety learning and quality improvement only.

## For developers

Requirements: **Node 22.3+** and, to deploy, the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/).

```bash
npm install
npm test         # 70 tests: engine, held-out accuracy, Forge integration (mocked Jira, Confluence, KVS), demo loader
npm run demo     # run the engine on the demo data offline: signals plus a sample RCA
```

Deploy your own copy:

```bash
forge register   # writes your own app.id into manifest.yml
forge deploy
forge install --product jira --site your-site.atlassian.net
forge install --product confluence --site your-site.atlassian.net
```

<details>
<summary>Forge modules</summary>

| Module | Purpose |
|---|---|
| `jira:issuePanel` | Per-report analysis, fixes and actions |
| `jira:projectPage` | Safety signals dashboard |
| `jira:adminPage` | Settings (admin-only, validated) and one-click demo data |
| `trigger` | Index on issue created/updated; forget on delete; one alert per report per signal; thank reporters when a fix is done |
| `scheduledTrigger` | Daily; on the 1st of the month publishes last month's learning digest (if turned on) |
| `rovo:agent` | Slice agent |
| `action` ×8 | `find-similar-reports`, `get-safety-signals`, `explain-slices`, `find-protocols`, `draft-rca`, `create-safety-action`, `publish-signal-brief`, `publish-learning-digest` |
| `rovo:skill` | `safety-rca`: reusable RCA write-up method |
| `rovo:mcp` | The five read-only tools for external MCP clients |

</details>

<details>
<summary>Project layout</summary>

```
manifest.yml            Forge modules and permissions
src/engine/             Pure, unit-tested logic (redaction, lexicon, similarity, signals,
                        RCA, dashboard, briefs, impact)
src/analysis.js         Glue between Atlassian data, storage and the engine
src/api.js              Forge API with retries for rate limits (429, and 503 on reads)
src/actions.js          Rovo action handlers
src/triggers.js         Issue event handler (index, forget, signal alert)
src/resolvers.js        Backend for the panel, dashboard and settings
src/demo.js             One-click demo data and Confluence publishing (Confluence v2 API)
src/demo-data.js        Synthetic reports and protocols (fictional devices, no real patients)
src/frontend/           index.jsx (panel), dashboard.jsx (project page), settings.jsx (admin)
prompts/, skills/       Rovo agent prompt and RCA skill
scripts/                demo.js (offline), seed.js and remove-duplicates.js (scripted setup)
tests/                  engine, held-out accuracy (eval-set.js), Forge integration and demo-loader tests
```

</details>

## Limitations

- **Rovo was not available on our test sites**, so the agent and `rovo:mcp` are covered by
  automated tests but were not demonstrated live. Everything else is verified on a live production install.
- **Re-index all reports** refreshes the newest 1,000 reports per run. New and edited reports are
  always indexed as they happen; older reports keep their earlier analysis, and none are ever deleted
  because they fell outside a run.
- In Bangla, names are redacted after a title (মিসেস, জনাব), a label (রোগীর নাম:), or when they end in a
  common family name (উদ্দিন, বেগম, রহমান…). Other bare names are kept: without a list of names they
  cannot be told apart from ordinary words. Family names that are also everyday words (সরকার, দাস) are not used.
- Redaction is pattern-based. It catches common identifiers but cannot guarantee every one, so local
  policy should still keep patient details out of near-miss reports.
- The vocabulary covers English and Bangla. The held-out evaluation shows it generalises beyond the
  demo data, but real deployments would still extend it with local terms, devices and drugs.
- *Did it work?* compares simple counts over equal windows. It is a prompt for discussion, not a
  statistical test.

## Roadmap

- Assign a report to Slice in Jira and let it run the investigation (`rovo:agentConnector`)
- Teamwork Graph links between reports, protocols, wards and actions
- Harm-weighted trends and significance testing for the before/after check
- A configurable lexicon editor for local devices, drugs and wards

## Disclaimer

Slice supports patient-safety learning and quality improvement. It is not a medical device and does
not provide clinical advice. All demo data is synthetic; *VitaFlow 300* and *LabelJet 2* are
fictional products.

## License

[MIT](LICENSE) © 2026 Mobassirul islam Yasin. Built for Atlassian Codegeist 2026.
