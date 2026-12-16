# Note Versions

Keep immutable versions of a note inside the same file, and link other notes to a specific point-in-time version.

## Why Note Versions?

In Obsidian, when you update a note, every `[[Note]]` link pointing to it automatically reflects the new content. While usually helpful, this breaks historical accuracy when working with living documents—such as recipes, formulas, templates, contracts, specifications, or standard operating procedures (SOPs). If you want to know *which exact version* of a document you used on a past project, that context is lost.

**Note Versions** solves this by letting you freeze snapshots of your note at the bottom of the very same file and link directly to those immutable blocks.

## Features

- **Single-File Storage:** No folder clutter. Versions are appended to the bottom of the original note under an `## Archive` heading using folded callouts (`> [!archive]-`).
- **Block-ID Linking:** Links target unique block IDs (`#^v1`, `#^v2`) rather than headings, ensuring your links never break even if you rename the note or its headings.
- **No Silent Automation:** The plugin never modifies your files behind your back. Versioning happens only when you explicitly freeze a version or confirm it while linking.
- **Smart Change Detection:** Ignores minor whitespace or line-ending differences so you don't accidentally create duplicate versions.
- **Zero Frontmatter Required:** Works out of the box with any Markdown note.

## How to Use

### 1. Freeze a Version
1. Open the note you want to snapshot.
2. Open the Command Palette (`Ctrl/Cmd + P`) and run **Note Versions: Freeze version**.
3. If the current body differs from the last archived version, a new collapsed callout block (e.g., `v1`, `v2`) is added under `## Archive` at the bottom of your note.

### 2. Link to a Specific Version
1. Place your cursor in the note where you want to insert the link.
2. Run **Note Versions: Link to a version (with confirmation)** from the Command Palette.
3. Select the target note (notes that already contain an archive appear at the top of the list).
4. Select an existing version, or choose **Create new version** if the note has unsaved changes since its last snapshot.
5. A version-locked link (e.g., `[[Project Brief#^v2|Project Brief v2]]`) is inserted at your cursor.

## How It Looks in Your Note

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
```

## Known Limitations (v0.1.0)

- **Search, Graph & Backlinks:** Because archived versions live inside the same Markdown file as folded callouts, their text remains searchable in Obsidian's global search, and any links inside archived blocks will still appear in your Graph view and Backlinks pane.
- **Keep `## Archive` at the Bottom:** The plugin assumes the archive section is at the very end of the note. Avoid writing new content below the archive block, or future versions will be appended beneath that new content.
- **Desktop Only:** Currently tested and supported on desktop (`isDesktopOnly: true`).
- **Manual Block IDs:** Do not manually delete the `^vN` block IDs beneath the callouts, as links rely on them to locate specific versions.

## Installation

### From Obsidian Community Plugins (Once Approved)
1. Open **Settings** → **Community plugins**.
2. Disable Restricted Mode if enabled.
3. Click **Browse**, search for **Note Versions**, and click **Install**.
4. Enable the plugin.

### Manual Installation
1. Download `main.js` and `manifest.json` from the latest release.
2. Create a folder named `note-versions` inside your vault's `.obsidian/plugins/` directory.
3. Move both files into that folder.
4. Reload Obsidian and enable **Note Versions** in **Settings** → **Community plugins**.
