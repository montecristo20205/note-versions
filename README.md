# Note Versions

![Freeze and link to a specific note version](https://github.com/user-attachments/assets/ba069d62-16ba-4d24-979d-1791e182ff73)

Keep immutable versions of a note inside the same Markdown file, and link other notes to a specific version.

## The Problem

In Obsidian, when you update a note, every `[[Note A]]` link pointing to it automatically reflects the new content. Over time, you lose track of *which version* of a note a past project, document, or log actually relied on.

## The Solution

**Note Versions** stores snapshots as collapsed callouts inside an `## Archive` section at the end of the same file. Each version gets a stable block ID (`^v1`, `^v2`, ...), so other notes can link directly to the exact snapshot they used—even after the main body of the note changes.

* **Single file per note:** No clutter from duplicate files.
* **Schema-free:** Works with any note type (recipes, templates, SOPs, policies, project briefs, contracts) without requiring frontmatter.
* **Explicit, confirmation-based workflow:** Nothing is silently versioned or modified in the background.
* **Desktop only** (`isDesktopOnly: true`).

## How It Looks

```markdown
# Project Brief

Scope: 3 deliverables, deadline 12 May...
Budget: 5000.

## Archive

> [!archive]- v1 (2026-03-12)
> # Project Brief
>
> Scope: 2 deliverables, deadline 30 April...
> Budget: 4000.

^v1

> [!archive]- v2 (2026-04-02)
> ...

^v2
```

In another note, a pinned link looks like:

```markdown
Based on [[Project Brief#^v2|Project Brief v2]]
```

> **Note:** Frontmatter at the top of the file is excluded from both the body and the archived snapshots, and remains untouched. The `## Archive` section must stay at the end of the note (legacy `## Arşiv` headings are also recognized when reading).

## Commands

Open the Command Palette (`Ctrl/Cmd + P`) to access:

1. **Freeze version** Saves the active note's current body as a new version (`vN`) under `## Archive`. If the content is identical to the latest archived version (ignoring trailing whitespace and extra blank lines), nothing is written.

2. **Link to a version (with confirmation)** Run this in the note where you want to insert a link. Pick a target note (notes with an existing archive appear first), then choose a version—or select *Create new version* if the target note has changed since its last snapshot. Inserts a `[[Note#^vN|Note vN]]` link at the cursor.

   *Tip:* If you accidentally deleted a `^vN` block ID line right after an archived callout, linking to that version automatically restores it (unless a different `^v` ID is in its place, in which case you'll get a warning).

3. **Pin links in this note to versions** Lists all unpinned links in the active note that point to versioned notes (grouped by target and link text). Select a link to pick a version and replace all its identical occurrences in the note. Custom aliases and Markdown link text are preserved. Links inside the note's own `## Archive` section are never modified.

![Pin existing unpinned links to versions](https://github.com/user-attachments/assets/c34dc327-6d75-4c06-8d64-8c53b075c180)

## Installation

### Manual Installation

1. Download `main.js` and `manifest.json` from this repository.
2. Create a folder named `note-versions` inside your vault's `.obsidian/plugins/` directory.
3. Place both files inside `.obsidian/plugins/note-versions/`.
4. Reload Obsidian and enable **Note Versions** in **Settings → Community plugins**.

No build step is required.

## Known Limitations

* **Search & Graph noise:** Because archived versions live in collapsed callouts within the same file, their text still appears in Obsidian search results, backlinks, and the Graph view.
* **No diff view:** There is currently no built-in way to compare changes between `v1` and `v2`.
* **Archive placement:** Keep `## Archive` at the very end of the file; any content added below it may end up above newly appended versions.
* **Line endings:** Files with `CRLF` line endings may be normalized to `LF` when updated by the plugin.

## License

MIT