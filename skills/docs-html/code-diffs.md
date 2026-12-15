# Baseline-aware code panes

Use this reference when generating panes from Git or comparing cropped source
excerpts. Keep source provenance separate from syntax highlighting.

## On-demand panes

Put the comparison beside the finding it explains. The default button opens
a modal; a link like `<a href="#route" data-pane="route" data-line="104">L104</a>`
also unfolds and highlights the current-side line. Set `data-display="inline"`
on the pane only for code-centric reviews. `data-display="dialog"` opts a plain
source excerpt into a popup. Override the button label with `data-action`.

```html
<div class="codepane" id="route" data-lang="cpp" data-path="src/route.cc"
  data-change="modified" data-before-label="CPU baseline" data-before-rev="BASE_SHA"
  data-after-label="GPU candidate" data-after-rev="CANDIDATE_SHA"
  data-start-before="80" data-start="100" data-hl="104">
<script type="text/plain" class="before">EXACT BASELINE EXCERPT</script>
<script type="text/plain" class="after">EXACT CURRENT EXCERPT</script>
</div>
```

Set `data-change` from the actual comparison:

| Value | Required evidence |
|---|---|
| `new-file` | File absent at baseline; include an explicitly empty `script.before`. |
| `added-block` | Block added in an existing file; baseline side may contain nearby retained context or be explicitly empty. |
| `modified` | Existing source changed; include the corresponding baseline excerpt. |
| `unchanged` | Both exact excerpts agree; the renderer uses a plain current-side view with both coordinate labels. |
| `example` | Illustrative input, not a source diff. |

Without a baseline, the renderer labels a pane **source excerpt**, not **new
code**. Legacy `data-rev="BASE → CURRENT"` and plain `script` panes still work.
Added files/blocks and phone screens default to Unified; other modified blocks default to Split.
Override with `data-mode`, and retain the reader's Split/Unified controls.

## Embedded source metadata

Instead of inline source scripts, an empty pane can refer to its ID in the
page's existing `script#data` JSON:

```json
{
  "sources": {
    "route": {
      "path": "src/route.cc",
      "kind": "modified",
      "before_label": "CPU baseline",
      "before_rev": "BASE_SHA",
      "before_start": 80,
      "before": "EXACT BASELINE EXCERPT\n",
      "after_label": "GPU candidate",
      "rev": "CANDIDATE_SHA",
      "start": 100,
      "after": "EXACT CURRENT EXCERPT\n",
      "added_lines": [104],
      "removed_lines": [84]
    }
  }
}
```

Use real file coordinates. Supply **both** `added_lines` and `removed_lines`
from the full-file Git diff; the renderer limits their counts to the displayed
excerpts. Omit both only for an explicitly excerpt-local comparison. Empty
arrays mean zero changed lines; missing arrays are not that same claim.

For a new file use `before: ""`, `before_start: null`, `kind: "new-file"` and
the actual added current-line numbers. For unchanged context include identical
old/new text and empty change arrays. `scope: "candidate"` adds an experimental
badge; give it its real comparison baseline rather than relabelling its code
as the main branch. Inline pane attributes override matching metadata fields.

The template performs no Git queries and cannot establish file existence:
validate the metadata in the report builder. In particular, a common CPU
ancestor and the latest CPU branch tip are different comparisons. Name which
one you use. Branch additions can include host fixes and tests; green is not
proof of GPU execution.

## Review and test

The dialog supplies the legend; add a `.diff-key` for inline diffs: green `+` added, red `−` removed/replaced, plain
retained context, amber edge rule for decision emphasis. Keep experimental
scope visible. Preserve at least three lines of useful context.

Check dark, light and 420px views. Exercise an empty baseline, a folded first
row, a link into folded current-side context, Split/Unified, Wrap, dialog focus
return, Close, Escape and inline Expand.
Confirm narrow gutters leave room for source, old/new line numbers are real,
and amber emphasis preserves green/red backgrounds. Escape JSON closing-script
sequences when embedding arbitrary source, and keep code bodies whitespace-safe.
