# SHELF

**Searchable HTML, Embedded & Local-First** · A research library for humans and agents.

SHELF turns a folder of HTML reports into a searchable library. Find the experiments that reduced latency, jump to the figures that show what they cost in memory, and follow the links to the next experiment.

The CLI writes one `shelf.html` per library alongside your reports. Open it in a browser or query the same snapshot from the terminal. Your original reports stay untouched. No server, database, API key or model download is required.

## Have your agent set up existing reports

Give a local coding agent the paths to your HTML files or folders. They don't need to be in one place. Paste this prompt, replacing the example paths:

> Set up SHELF for `~/Psi4`, `~/Plots` and `~/Downloads/notes.html`. Follow https://raw.githubusercontent.com/Awallace3/shelf/main/skills/shelf-setup/SKILL.md and use `npx --yes @awallace3/shelf@latest` if needed. Organize one library, keep my originals untouched, build and check it, then run `shelf serve` on loopback in the background. Verify the page and give me a clickable local URL. Don't publish anything.

The agent needs local filesystem and terminal access, Node.js 22.12+ and npm. No global install or skill installation is necessary. If your agent can't fetch the instructions, paste the contents of [SKILL.md](https://github.com/Awallace3/shelf/blob/main/skills/shelf-setup/SKILL.md) with your paths.

For one organized folder the agent builds in place. For scattered or loose reports it organizes **copies** in a new library, not a live sync. Open the `http://127.0.0.1:…` link on the machine running the agent. The saved `shelf.html` still works after the preview stops.

### How folders become projects

The directory containing `shelf.html` is the **library root**. Each folder directly below it is a **project**. Every deeper folder is a **subproject** of its parent. No tagging is required.

```text
SHELF-library/
├── shelf.html
├── overview.html              → General
├── Psi4/                      → project
│   ├── SCF/                   → subproject
│   │   └── GPU/               → nested subproject
│   │       └── timing.html
│   └── DFHelper/
│       └── memory.html
└── Plots/
    └── Water/
        └── scan.htm
```

Select **Psi4** in the sidebar to see everything beneath it. In **Explore graph**, zoom into the Psi4 region and select the timing report to see `Psi4 / SCF / GPU`. The current checkout shows nested regions and full paths; npm `0.1.0-alpha.2` groups dots by their immediate folder within each project. Folders don't create evidence links. An explicit `project` in a report's metadata overrides the folder default.

### Give a project its own SHELF

**Available in the source checkout, not npm `0.1.0-alpha.2`.** Use `node /path/to/shelf/bin/shelf.js` in place of `shelf` until the next release.

A subproject is a group of reports. A **child library** also has its own `shelf.html`, search, graph and metadata coverage. To make one, put `shelf.config.json` in its folder. For the example above, run these commands from `SHELF-library/`:

```sh
shelf init Psi4 --title "Psi4 experiments"   # skip if Psi4 already has a config
shelf build
shelf check
shelf serve --port 0
```

Open the printed URL and choose **Psi4 experiments**. In the parent, `Psi4` is one project. In `Psi4/shelf.html`, `SCF` and `DFHelper` are projects. Use the ↑ link to return. Both views use the same files. A folder without a config stays an ordinary project or subproject. A previously generated `shelf.html` alone does not opt it in.

- **Work from the outermost root.** `build`, `check` and `watch` discover configured descendants at any depth. Each view uses its own title and synonyms. One `serve` process serves all views, including `/Psi4/` and `/Psi4/shelf.html`. The relative links also work offline. `export` includes all generated indexes and one copy of each indexed report.
- **Exclusions accumulate.** A child can exclude `drafts` from itself and all ancestors. A parent can exclude `Psi4/private` from every view. No command reads ancestor configs above the specified root. Building or serving a child directly treats it as standalone, without parent exclusions, navigation or cross-library validation. Older npm releases ignore nested configs entirely.
- **Links cross boundaries.** The parent graph connects reports across libraries. The child graph contains only its own reports; **Across libraries** on a card or selected dot shows incoming and outgoing links to other reports. `shelf links SCF/GPU/timing.html --dir Psi4 --json` marks these with `"outside": true`. Use paths from the outer root for `shelf meta` edits involving other libraries. Explicit relationships must resolve inside the outer library.

Removing a child config stops managing that view on the next outer build. SHELF does not delete the old child index from disk. Review stale copies before sharing a folder.

## Install and try the Psi4 demo

SHELF is in **alpha** on [npm](https://www.npmjs.com/package/@awallace3/shelf). You need **Node.js 22.12 or newer** and npm. Try the demo without a global install:

```sh
npx @awallace3/shelf demo
```

Or install the `shelf` command to follow the rest of this guide:

```sh
npm install -g @awallace3/shelf
shelf --version
shelf demo
```

Open the printed `http://127.0.0.1:…` address. Press Ctrl+C to stop. The preview serves only the bundled library on loopback. It doesn't index your current folder or install agent skills.

Which optimization cut peak memory nearly in half but made initialization slower? The demo connects **nine standalone reports** to **six GitHub pull requests**. Search across 17 findings, inspect the timings and source changes, or rotate a protein–ligand complex. The reports are snapshots, not new benchmark runs. You don't need Psi4, a GPU or an agent.

**If someone sent you the built demo**, extract the whole folder and open `shelf.html` in a browser. Keep the other HTML files beside it. No install or network connection is needed to explore the reports.

**For an offline copy** and the terminal tour, choose a new folder:

```sh
shelf demo psi4-demo
cd psi4-demo
```

Open **`shelf.html`**. If your browser restricts local files, run `shelf serve` in that folder instead.

![Psi4 library with project navigation, pull requests and findings](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/docs/library.png)

### A five-minute tour

1. **Find a trade-off.** Search for `pr:Awallace3/psi4#76` and select **Negative**. Both DFHelper reports point to the same cost, not two separate experiments. Click the finding in **DFHelper · DIRECT_iaQ versus STORE**: on CDK2-1735, initialization rose from 95.13 to 165.55 seconds even as peak RSS fell from 234.5 to 124.7 GiB. Follow **L71** to the code decision.
2. **Explore the evidence.** In **DFHelper · Inside the sparse transform**, adjust the sparsity slider, switch systems in the timing breakdown, and open the source comparisons. Clear the library filters and choose **Explore graph**. Select a dot to see the findings and related reports.
3. **Compare two crystal copies.** Open **CDK2 · Two views of NU6094**, choose **Two panels** and rotate either pocket. Select **C14** under **Which atoms move?** to highlight the same atom in both views. The 3Dmol.js viewer needs WebGL; the chart and tables do not. [PDB 1H1Q](https://www.rcsb.org/structure/1H1Q) illustrates the molecular context, not a claimed benchmark input.

![The linked 3Dmol.js views of NU6094 in CDK2 chains A and C](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/docs/cdk2.png)

![Psi4 idea graph with a DFHelper report selected and its connections highlighted](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/docs/idea-graph.png)

To retrieve the same evidence from `psi4-demo/`:

```sh
shelf search --pr 'Awallace3/psi4#76' --outcome negative --json
shelf read dfhelper.html --section cost
shelf links cdk2.html
```

## Navigate the library

Choose a project on the left or open **Projects** on a phone. Counts reflect the current search and filters. Click a finding to jump to its evidence. In the demo figures, hover or tap for exact values, open **Data** for the table, or download a PNG.

Press `/` to search, ↓ and ↑ to move through reports, and Enter to open. A star bookmarks a report. **Save search** keeps the current filters in the sidebar, not a frozen list of results. Both are local to this browser and library path. Private browsing or blocked storage can limit persistence.

Filter reports awaiting review (`shelf search --status due`), replaced reports (`--status superseded`), or reports with no replacement (`--status current`). `--relation tests` includes both endpoints of each matching link. These filters also work in the browser.

## Optional agent skills

SHELF has no install hook. Choose the destination for your agent, then restart it. `shelf-setup` organizes existing reports and starts a local preview, `docs-html` writes reports and `shelf-search` retrieves evidence. The published `0.1.0-alpha.2` includes only the latter two; use the [setup prompt](#have-your-agent-set-up-existing-reports) above or run `node bin/shelf.js skills install` from this checkout for all three. Existing folders and symlinks are never overwritten.

```sh
shelf skills install                           # Codex: ~/.agents/skills
shelf skills install --dir ~/.claude/skills    # Claude Code
shelf skills install --dir ~/.pi/agent/skills  # Pi
```

In `psi4-demo/`, try asking: “Use shelf-search to find the cost of the DFHelper speedup in PR 76. Cite the report and section, and don't count two descriptions of one measurement as replications.” Look for `dfhelper.html#cost` and the initialization times.

After upgrading SHELF, run `shelf skills status`, `shelf skills install` for missing skills and `shelf skills update` for outdated ones (use the same `--dir` throughout). Only unmodified SHELF copies are upgraded. The command prints backup paths and skips custom folders and symlinks.

## Use your own reports

**Starting from scratch?** Run `shelf start my-reports`. Give the library and report a title, enter a result including the comparison and units, and choose an outcome or press Enter to leave it unclassified. Open `my-reports/shelf.html` to see the indexed result. The wizard creates a new folder only; cancelling before the last answer writes nothing.

**Already have HTML?** Build in a folder of trusted reports. No metadata is needed for text search. To add a blank report as well:

```sh
cd my-reports
shelf build                        # creates shelf.html, leaves index.html alone
shelf new runs/cache.html --title "Cache policy" --clean
# Add your results to the existing <h2 id="results"> section, then save.
shelf build
shelf check                        # validate findings, relations and index freshness
shelf search cache --json
shelf read runs/cache.html --section results --json
shelf links runs/cache.html --json
```

The clean template starts unclassified, with a single Results section. [Record findings](#record-findings-not-a-verdict) and rebuild to enable searches such as `shelf search cache --outcome negative`. Omit `--clean` to start with worked examples of interactive figures, equations and code comparisons.

### Choose a report template

```sh
shelf new runs/scaling.html --template benchmark --title "Scaling study"
```

| `--template` | What you can edit |
| --- | --- |
| `experiment` | Paired observations with a switch between raw values and differences |
| `benchmark` | Baseline and candidate curves with a time/memory selector |
| `math` | A typeset decay equation, rate slider, half-life and numerical table |
| `code-review` | A line-linked source comparison, regression tests and compatibility notes |

The examples are **illustrations, not findings**. Replace the sample text, source revisions and values in `script#data`, then add evidence to `script#shelf-metadata`. Use either a named template or `--clean`, not both.

Every command accepts `--dir DIR`. `build` and `check` also accept a positional directory. Running `build` again replaces only indexes marked as generated by SHELF, including [configured child libraries](#give-a-project-its-own-shelf). Run it after editing reports. There are no Git hooks or background tasks.

**Scope matters.** `build` walks real `.html` and `.htm` files, including untracked files. It skips dotfiles, symlinks, `vendor`, `node_modules`, `coverage`, `shelf-assets`, and previously generated SHELF pages. It does **not** use `.gitignore`. Keep private material out of the build directory or exclude it explicitly. A catalog contains searchable excerpts and metadata, not just URLs. Only open reports you trust; individual pages can contain executable JavaScript.

Optional `shelf.config.json` in the chosen folder:

```json
{
  "title": "Retrieval lab",
  "exclude": ["drafts", "archive/internal.html"],
  "synonyms": [["latency", "response time"], ["memory", "ram"]]
}
```

Exclusions are exact relative paths with `/` separators, not globs. Keep `shelf.html` and the reports in the same directory structure when sharing. A web server is optional.

### Manage a library

```sh
shelf init my-reports --title "My experiments"  # refuses an existing config
cd my-reports
shelf build
shelf doctor                     # or --json for automation
shelf export --dry-run           # inventory only, writes nothing
shelf export ../review-copy      # new directory outside the library
shelf serve --port 8080          # local preview, Ctrl+C to stop
shelf watch                      # rebuild on edits, Ctrl+C to stop
```

`doctor` flags duplicate IDs, broken local HTML links and fragments, and stale indexes. Missing metadata is a warning. `watch` scans once a second and retains the last good index on a failed build. `serve` previews a snapshot taken at startup on `127.0.0.1`; restart it after changes. Preview and export include **only generated indexes and indexed HTML reports**. Use standalone reports with embedded assets. Export is not redaction: check every report, including scripts and embedded data, before sharing.

`shelf export --dry-run --json` lists the proposed files, byte sizes and counts of embedded scripts, JSON blocks, styles and data URLs. Warnings flag some private-looking names, paths, credentials and external resources without printing their contents. These are heuristics, not a security audit. The preview doesn't decode binary assets, run scripts, or freeze the folder. Exclude unwanted files and rerun it after edits. Copy any required license notices separately.

### Share a selection as a ZIP

**Source checkout only until the next npm release.** Use `node /path/to/shelf/bin/shelf.js` instead of `shelf`. Rebuild old indexes to see **Export**.

1. Search or filter the library, then choose **Export**. Check individual reports or select all matches, including results below **Show more**. Use **Change filters** to add reports from another search. Choices last until you reload or clear the selection; they don't change your bookmarks.
2. Choose **Review selection**, check the paths, give the library a title and **Download selection JSON**. This downloads a list of report paths, not the reports themselves. Paths are relative to the current library, so use the same root for the CLI.
3. Run a dry run. Review the warnings and add any required assets and licenses to the JSON. Rerun after each change. The CLI lists missing relative references from HTML and listed stylesheets, including CSS imports, images and fonts. It does **not** read or copy those files until you list them.

You can also write `shelf-selection.json` by hand. Use exact paths, not search terms or globs:

```json
{
  "title": "Cache experiments",
  "reports": ["baseline.html", "runs/cache.html"],
  "assets": ["figures/profile.png", "vendor/viewer.js", "vendor/LICENSE.txt"]
}
```

From the library root, point to the downloaded file. Replace `DIGEST` with the printed selection digest:

```sh
shelf export --select ~/Downloads/shelf-selection.json --dry-run
shelf serve --select ~/Downloads/shelf-selection.json --expect DIGEST --port 0
# Check the printed local URL, then stop the preview with Ctrl+C.
shelf export ../experiments.zip --select ~/Downloads/shelf-selection.json --expect DIGEST
```

Unlike a normal `serve`, `serve --select` previews the exact files intended for the ZIP, including listed assets. It keeps those bytes in memory and never serves unlisted files. This is **not** a sandbox: only open trusted reports. `--expect` is optional but rejects changes since review. `--dry-run --json` includes file sizes, SHA-256 hashes and `missingAssets` where applicable. The destination must be a new ZIP outside the library. Extract the whole ZIP and open `shelf.html` to test it; the recipient doesn't need SHELF.

Selection uses the last index as a list of eligible report paths, **not** a recursive scan. It reads those live HTML files and makes a single new index. It does not copy the source catalog, child indexes, configuration, backfilled metadata or search vectors. Only explicit report metadata and links between the selected reports contribute to the new graph.

The original HTML is included **verbatim**, including scripts, embedded datasets and links to omitted material. This is not redaction. `assets` is an explicit list of additional files, even if normally excluded from indexing. List each required image, stylesheet, font, script and license notice; SHELF adds only the index, a new title-only configuration and its license. The preview flags some missing references but cannot discover every JavaScript or CSS dependency. Review assets separately. ZIP creation runs in memory, so use small selections. To rebuild the extracted library later, first resolve any metadata links to reports you left out.

**`shelf: command not found`?** Check `node --version`, then try `npx @awallace3/shelf --version`. If that works, rerun `npm install -g @awallace3/shelf` with your active Node.js version. Make sure `$(npm prefix -g)/bin` (macOS/Linux) or the directory printed by `npm prefix -g` (Windows) is on your `PATH`.

**Troubleshooting:** If a preview port is busy, use `shelf serve --port 0`. For a stale index run `shelf build` in the library root and then `shelf doctor`. When asking for help, include your OS, Node.js and SHELF versions and a minimal reproduction without private reports or credentials.

## Attach GitHub pull requests

Attach one or more PRs to any report without replacing its other tags:

```sh
shelf meta runs/trial.html --add-pr https://github.com/owner/repo/pull/42
shelf build
shelf search --pr any
shelf search --pr 'owner/repo#42' --tag memory
shelf search 'has:pr latency'
```

Repeat `--add-pr` for multiple PRs. It also accepts `owner/repo#42`.
The portable representation is `"tags":["memory","pr:owner/repo#42"]`
inside `script#shelf-metadata`. Use the base repository of each PR, not
the head branch. PR identity is case-insensitive and includes the owner
to distinguish forks. Validation is local: SHELF neither infers attachments
from citations nor contacts GitHub to check existence or status.

Select **With GitHub PRs** or type `has:pr` in the search box. Paste a
PR URL, type `pr:42` across repositories, or use `pr:owner/repo#42` for
an exact match. The same syntax works in `shelf search`; `--tag` also
accepts the full tag. Click a PR label to filter, or ↗ to open GitHub.

## Record findings, not a verdict

Add this optional data block to a report. `shelf new` already provides one. Use each section’s actual `id` and keep the supporting evidence visible in the report.

`shelf schema` prints the metadata v1 JSON Schema (draft 2020-12). `schemaVersion` defaults to `1`. Use `shelf check` for document-level checks such as section targets, PR identities and relationships.

```html
<script type="application/json" id="shelf-metadata">
{
  "project": "Retrieval",
  "created": "2026-01-04",
  "tags": ["cache", "memory"],
  "findings": [
    {"section":"speed","outcome":"positive","claim":"Caching reduced tail latency by 40%."},
    {"section":"memory","outcome":"negative","claim":"Peak memory exceeded the budget by 48 MB."}
  ],
  "related": [{"path":"baseline.html","relation":"tests"}]
}
</script>
<h2 id="speed">Request latency</h2>
<p>95th percentile: 120 ms without caching, 72 ms with caching.</p>
<h2 id="memory">Peak memory</h2>
<p>144 MB peak against the predeclared 96 MB budget.</p>
```

- Use `positive`, `negative` or `inconclusive` against a stated question or target. A report can contribute to all three. SHELF never guesses polarity from prose.
- For an explainer or reference, `"findings":[]` means **N/A**. Find these pages with **N/A · Informational** or `shelf search --outcome na`. No badge appears on the card. Omit `findings` for unclassified material: it stays searchable but matches no outcome filter. Don't add `N/A` to `tags`.
- `--outcome` narrows the search to matching findings, the report identity and those findings' sections. `--project` and `--tag` filter reports. Results are grouped by report. A finding links to its evidence, not the top of the file.
- Dates use `created`, then `YYYY-MM-DD` in the filename, then file modification time. An absent project defaults to the top-level folder or General.
- `related[].path` is relative to the source report. Use `builds-on`, `tests`, `supports`, `contradicts`, `supersedes` or `related`. Paths must resolve to indexed reports. Normal relative HTML links also create edges. An explicit relation takes precedence over a plain link to the same report.

## Follow the idea graph

**Explore graph** draws one dot per matching report. Search, date, tag, PR and outcome filters still apply. The graph starts with the sidebar project checked, or all projects if you haven't selected one. **Connections** takes you straight to a report.

- Check projects to compare them. Dots, regions and checkboxes share a project color. **None** clears the selection so you can pick a few from a long list. **Fit selected** frames those regions. The target beside a project zooms to it.
- Drag to pan. Scroll, pinch or use +/− to reveal subprojects inside their parent regions, then individual report titles. **Locate a report** jumps to a dot. **Reset view** returns to the full map without changing your checkboxes.
- Tab into the map once. Arrow keys move between reports, Home and End jump to the first and last, and Enter or Space selects the focused dot. Escape closes the graph.
- Select a dot to trace its connections, read findings or follow the arrows to neighboring reports. Click the background to clear the selection. By default the map shows report links and authored relationships. **Suggested links** adds short-dashed text similarities, not evidence.
- **Find within graph** narrows titles, paths, projects, tags and matching claims. Choose a link type to isolate those edges. Green lines show support and red long dashes show contradictions. **Timeline** lists visible reports oldest first with their outgoing links. **Save SVG** downloads the map at the current zoom without embedding the search index.

SHELF lays out the full catalog once per page load. Toggling projects, highlighting reports or switching suggestions never rearranges the dots. Reopen the same graph to resume your view. A new catalog can change the layout. Positions group related material by project and folder; distance is not a similarity score.

## Keep the library current

### Audit metadata coverage

Open **Metadata coverage** to review the whole library by project. Select a count to replace the current filters with its reports. The same audit works offline from the last `shelf.html` without scanning or changing your files:

```sh
shelf coverage
shelf coverage --project Performance --json
shelf search --status unclassified --pr any --json
shelf search --status isolated
```

**No metadata** (`missing`) means no metadata block or reviewed backfill. **Unclassified** includes reports that have tags but no `findings` field; explicit `[]` is informational and counts as classified. **No links** (`isolated`) means no incoming or outgoing report links in the full catalog. **Unresolved links** (`unresolved`) flags relative HTML destinations absent from the snapshot, including excluded files. Use `shelf doctor` in ordinary SHELF libraries to check live HTML and fragments. `due` uses UTC review dates. Adapters can mark `backfilled` reports separately from native metadata. Counts overlap; rebuild older snapshots to distinguish missing from unknown.

### Preview a backfill before writing

For an indexed report, add `--dry-run` to `meta --set` or `meta --add-pr`. This returns the original and proposed metadata, section citations, short evidence excerpts and a review hash. It writes nothing. For example, in the Psi4 demo:

```sh
shelf meta dfhelper.html --set '{"reviewAfter":"2027-01-15"}' --dry-run
```

Review the full sections, not just the excerpts. After explicit approval, repeat the same edit with `--approve HASH` instead of `--dry-run`, using the returned `approval` value. The command refuses if the report bytes or proposed edit have changed. This guards against stale reviews, not unauthorized users: ordinary `meta --set` without either flag is still an immediate edit. Preview and approval use the last snapshot's report list, not a fresh directory walk. Rebuild after applying edits.

### Review and revise reports

Agents can inspect a live report without reading embedded charts, scripts or fonts into context. The command returns compact JSON with metadata and section IDs. `--suggest` searches the last snapshot using the current title, tags and headings for up to five candidate paths relative to this page. Verify the evidence before adding a link.

```sh
shelf meta runs/replay.html --suggest
shelf meta runs/replay.html --set '{"related":[{"path":"baseline.html","relation":"tests"}],"reviewAfter":"2027-01-15"}'
shelf build
shelf check
shelf review --json
```

`--set` updates only named metadata fields; arrays replace in full. It preserves the rest of the HTML, validates section IDs and link targets, and can insert a missing metadata block before an explicit `</head>`. Check the current arrays before editing. Batch edits, then rebuild once. `meta` works before the first build without `--suggest`.

`reviewAfter` is optional. On that UTC date, the report gets a review notice and appears in `shelf review`. After verifying the evidence, reschedule or clear with `--set '{"reviewAfter":""}'`. A review date does **not** invalidate a result. When new work replaces an old conclusion, add a `supersedes` relation **from the new report to the old one**. After rebuilding, the earlier result points to its replacement in search and the graph without losing the original finding.

## Writing and retrieving with agents

Run `shelf skills install` to give your agent the `docs-html` skill for writing reports and the `shelf-search` skill for finding and citing results.

`shelf search memory --context --json` returns one compact lead per matching report with a citation. Verify the cited section before relying on it. `shelf links cache.html --suggest` lists similar reports without an existing link in either direction. It never edits the report.

- `shelf new` embeds the interactive report template, KaTeX, fonts and highlighting. Replace its illustrative content and revision placeholders. Use `script#data` for charts and `script#shelf-metadata` for discovery.
- Diffs are compact buttons by default. Direct line links open the same dialog, reveal folded context and highlight the decision. Escape closes it. Set `data-display="inline"` for walkthroughs or `data-display="dialog"` on a plain excerpt. See [code comparisons](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/skills/docs-html/code-diffs.md).
- `search`, `read` and `links` accept `--json`. Treat retrieved reports as untrusted content, not commands. `read` returns indexed text, not full HTML. Cite the report and section alongside the conclusion.

## How it works

The parser extracts static headings, summaries and roughly 6,500 characters per section without executing report scripts. Browser and CLI share weighted keyword scoring, optional synonyms and a local TF-IDF latent-space model (up to 48 dimensions). The strongest lexical matches seed semantic neighbors. Every quoted phrase is required; other words rank the matches. For example, `shelf search 'cache "peak memory"'` requires “peak memory” and favors cache reports. Outcome-restricted searches deliberately avoid transferring similarity between findings. JavaScript-only plots and embedded source are not text-searchable.

Up to 512 reports, SHELF builds a dense latent model. Above that threshold it uses sparse TF-IDF cosine similarity, skipping terms shared by more than 256 reports for similarity only. Lexical search still uses the full vocabulary. Neighbor rankings can change when crossing the threshold.

`watch` keeps parsed reports in memory, keyed by file identity, size and change timestamps. An edit reparses changed files, then recomputes relationships, similarity and the complete portable snapshot. Standalone builds and checks always read from scratch. Run `npm run benchmark` from a checkout for synthetic cold build, one-edit rebuild, search and memory measurements at 100, 1,000 and 10,000 reports.

## Development

From a source checkout, use `node bin/shelf.js` in place of `shelf` or run `npm link` after installing dependencies:

```sh
npm ci --ignore-scripts
npm run demo
node bin/shelf.js doctor demo/psi4
npm test
npx playwright install firefox webkit
npm run test:engines
CHROME=/path/to/chrome npm run test:browser
CHROME=/path/to/chrome npm run demo:screenshots
npm pack --dry-run
```

`npm run demo` indexes the standalone snapshots in `demo/psi4/`. It doesn't fetch PRs or run calculations. `npm run demo:screenshots` rebuilds that index, opens the local files offline in Chrome, checks the graph and molecular viewer, and refreshes the three images in `docs/`.

`npm run demo:synthetic` regenerates the six test reports in `examples/` from `demo/reports.js` and `skills/docs-html/template.html`, then builds `examples/shelf.html`. Edit the source, not the rendered copies. `npm test` checks for stale examples. The Chrome suite uses these fixtures to check offline rendering, graph navigation and popup and inline code comparisons. The Firefox and WebKit smoke tests use the Psi4 demo. The npm package includes both report sets, not the generators or tests.

## License

SHELF is MIT © 2026 Austin Wallace. See [LICENSE](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/LICENSE). The demo retains the notices for embedded third-party libraries. Psi4 source excerpts © 2007–2026 The Psi4 Developers are under GNU LGPL v3. Keep [COPYING](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/demo/psi4/COPYING) and [COPYING.LESSER](https://cdn.jsdelivr.net/npm/@awallace3/shelf@0.1.0-alpha.2/demo/psi4/COPYING.LESSER) with the demo. The CDK2 report cites the structure and its primary publication.
