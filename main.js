"use strict";
const { Plugin, Notice, FuzzySuggestModal } = require("obsidian");

/* ---------- Pure helpers (no Obsidian dependency) ---------- */

// "## Archive" is written; the legacy "## Arşiv" is still recognised when reading.
const ARCHIVE_HEADING_RE = /^## (?:Archive|Arşiv)[ \t]*$/m;
const FRONTMATTER_RE = /^---\n[\s\S]*?\n---\n?/;

function today() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

// Normalise whitespace and line endings so cosmetic differences are ignored
function normalize(s) {
  return s
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Split a note into the "current body" and the "archive" (frontmatter excluded)
function splitNote(raw) {
  const data = raw.replace(/\r\n/g, "\n");
  const fm = data.match(FRONTMATTER_RE);
  const rest = data.slice(fm ? fm[0].length : 0);
  const idx = rest.search(ARCHIVE_HEADING_RE);
  const body = (idx < 0 ? rest : rest.slice(0, idx)).trim();
  const archive = idx < 0 ? "" : rest.slice(idx);
  return { body, archive };
}

function parseVersions(archive) {
  const re = /^> \[!archive\]- v(\d+) \((\d{4}-\d{2}-\d{2})\)[ \t]*\n((?:>.*(?:\n|$))*)/gm;
  const out = [];
  let m;
  while ((m = re.exec(archive)) !== null) {
    const content = m[3]
      .replace(/\n$/, "")
      .split("\n")
      .map((l) => l.replace(/^> ?/, ""))
      .join("\n");
    out.push({ n: parseInt(m[1], 10), date: m[2], content });
  }
  out.sort((a, b) => a.n - b.n);
  return out;
}

function analyze(raw) {
  const { body, archive } = splitNote(raw);
  const versions = parseVersions(archive);
  const last = versions.length ? versions[versions.length - 1] : null;
  const changed = body.length > 0 && (!last || normalize(last.content) !== normalize(body));
  return { body, versions, last, changed };
}

// Append the current body as a new archive block at the end of the file
function appendVersion(raw) {
  const data = raw.replace(/\r\n/g, "\n");
  const s = analyze(data);
  if (!s.body) return { text: raw, n: null };
  const n = (s.last ? s.last.n : 0) + 1;
  const quoted = s.body.split("\n").map((l) => (l ? "> " + l : ">")).join("\n");
  const entry = "> [!archive]- v" + n + " (" + today() + ")\n" + quoted + "\n\n^v" + n + "\n";
  const trimmed = data.replace(/\s+$/, "");
  const hasHeading = ARCHIVE_HEADING_RE.test(data);
  const text = hasHeading
    ? trimmed + "\n\n" + entry
    : trimmed + "\n\n## Archive\n\n" + entry;
  return { text, n };
}

// Make sure the "^vN" block ID line exists right after the callout of version N.
// Returns { text, restored, mismatch }:
//   restored: the ID line was missing and has been written back
//   mismatch: a different ^v ID sits where ^vN should be (not touched, caller should warn)
function restoreId(raw, n) {
  const data = raw.replace(/\r\n/g, "\n");
  const re = /^> \[!archive\]- v(\d+) \((\d{4}-\d{2}-\d{2})\)[ \t]*\n((?:>.*(?:\n|$))*)/gm;
  let m;
  while ((m = re.exec(data)) !== null) {
    if (parseInt(m[1], 10) !== n) continue;
    const end = m.index + m[0].length;
    const tail = data.slice(end);
    const next = tail.match(/^\s*\^(v\d+)[ \t]*(?:\n|$)/);
    if (next) {
      return next[1] === "v" + n
        ? { text: raw, restored: false, mismatch: false }
        : { text: raw, restored: false, mismatch: true };
    }
    const before = data.slice(0, end);
    const rest = tail.replace(/^\n+/, "");
    const text = before + (before.endsWith("\n") ? "" : "\n") + "\n^v" + n + "\n" + (rest ? "\n" + rest : "");
    return { text, restored: true, mismatch: false };
  }
  return { text: raw, restored: false, mismatch: false };
}

// Apply text replacements by offset. Each edit is { start, end, original, text }.
// An edit is skipped if the file no longer contains `original` at that position.
function applyEdits(data, edits) {
  const sorted = edits.slice().sort((a, b) => b.start - a.start);
  let text = data, applied = 0, skipped = 0;
  for (const e of sorted) {
    if (text.slice(e.start, e.end) !== e.original) { skipped++; continue; }
    text = text.slice(0, e.start) + e.text + text.slice(e.end);
    applied++;
  }
  return { text, applied, skipped };
}

/* ---------- Modals ---------- */

class NoteModal extends FuzzySuggestModal {
  constructor(app, files, onChoose) {
    super(app);
    this.files = files;
    this.onChoose = onChoose;
    this.setPlaceholder("Select a note...");
  }
  getItems() { return this.files; }
  getItemText(f) { return f.path; }
  onChooseItem(f) { this.onChoose(f); }
}

class VersionModal extends FuzzySuggestModal {
  constructor(app, items, onChoose) {
    super(app);
    this.items = items;
    this.onChoose = onChoose;
    this.setPlaceholder("Select a version...");
  }
  getItems() { return this.items; }
  getItemText(i) { return i.label; }
  onChooseItem(i) { this.onChoose(i); }
}

class LinkModal extends FuzzySuggestModal {
  constructor(app, items, onChoose) {
    super(app);
    this.items = items;
    this.onChoose = onChoose;
    this.setPlaceholder("Select a link to pin...");
  }
  getItems() { return this.items; }
  getItemText(i) { return i.label; }
  onChooseItem(i) { this.onChoose(i); }
}

/* ---------- Plugin ---------- */

module.exports = class NoteVersionsPlugin extends Plugin {
  async onload() {
    this.addCommand({
      id: "freeze-version",
      name: "Freeze version",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        if (!checking) this.freezeActive(file);
        return true;
      },
    });

    this.addCommand({
      id: "link-to-version",
      name: "Link to a version (with confirmation)",
      editorCallback: (editor, view) => {
        if (!view.file) return;
        this.linkFlow(editor, view.file);
      },
    });

    this.addCommand({
      id: "pin-links",
      name: "Pin links in this note to versions",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        if (!checking) this.pinLinksFlow(file);
        return true;
      },
    });
  }

  async createVersion(file) {
    let created = null;
    await this.app.vault.process(file, (data) => {
      const r = appendVersion(data);
      created = r.n;
      return r.text;
    });
    return created;
  }

  async freezeActive(file) {
    try {
      const s = analyze(await this.app.vault.read(file));
      if (!s.body) {
        new Notice("Nothing to freeze: the note has no content.");
        return;
      }
      if (!s.changed) {
        new Notice("No changes: the current content is identical to v" + s.last.n + ".");
        return;
      }
      const n = await this.createVersion(file);
      new Notice(file.basename + ": created v" + n + ".");
    } catch (e) {
      console.error(e);
      new Notice("Could not freeze version: " + e.message);
    }
  }

  hasArchive(f) {
    const c = this.app.metadataCache.getFileCache(f);
    return !!c && (c.headings || []).some((h) => h.heading === "Archive" || h.heading === "Arşiv");
  }

  // Notes that already have an archive come first, then all other notes
  noteCandidates(exclude) {
    const all = this.app.vault.getMarkdownFiles().filter((f) => f.path !== exclude.path);
    const withArchive = all.filter((f) => this.hasArchive(f));
    const rest = all.filter((f) => !withArchive.includes(f));
    return withArchive.concat(rest);
  }

  // Let the user pick a version of `target`. Creates a new version or restores a
  // missing ^vN ID when needed, then calls onDone(n) with a version that is ready to link.
  async pickVersion(target, onDone) {
    try {
      const s = analyze(await this.app.vault.read(target));
      if (!s.body && !s.last) {
        new Notice("This note has no content and no archive.");
        return;
      }
      const items = [];
      if (s.changed) {
        const next = (s.last ? s.last.n : 0) + 1;
        items.push({
          kind: "new",
          label: "➕ Create new version: v" + next +
            (s.last ? " (current content differs from v" + s.last.n + ")" : " (first version)"),
        });
      }
      for (let i = s.versions.length - 1; i >= 0; i--) {
        const v = s.versions[i];
        const same = i === s.versions.length - 1 && !s.changed;
        items.push({
          kind: "existing",
          n: v.n,
          label: "v" + v.n + " (" + v.date + ")" + (same ? " · same as current content" : ""),
        });
      }
      new VersionModal(this.app, items, async (item) => {
        try {
          let n = item.n;
          if (item.kind === "new") {
            n = await this.createVersion(target);
            if (n === null) {
              new Notice("Could not create version.");
              return;
            }
          } else {
            // The link targets the ^vN block ID; restore it if it was deleted
            const check = restoreId(await this.app.vault.read(target), n);
            if (check.mismatch) {
              new Notice("Cannot link: the ID line after v" + n + " in " + target.basename +
                " is not ^v" + n + ". Please fix it manually.");
              return;
            }
            if (check.restored) {
              await this.app.vault.process(target, (data) => restoreId(data, n).text);
              new Notice("Restored missing ^v" + n + " in " + target.basename + ".");
            }
          }
          await onDone(n);
        } catch (e) {
          console.error(e);
          new Notice("Could not link: " + e.message);
        }
      }).open();
    } catch (e) {
      console.error(e);
      new Notice("Could not read note: " + e.message);
    }
  }

  linkFlow(editor, source) {
    new NoteModal(this.app, this.noteCandidates(source), (target) => {
      this.pickVersion(target, (n) => {
        const link = this.app.fileManager.generateMarkdownLink(
          target, source.path, "#^v" + n, target.basename + " v" + n
        );
        editor.replaceSelection(link);
        new Notice("Linked " + target.basename + " v" + n + ".");
      });
    }).open();
  }

  // List links in the active note that point to a versioned note without a version,
  // let the user pick one (all its identical occurrences), then pin it to a version.
  pinLinksFlow(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    const links = (cache && cache.links) || [];
    // Links inside the note's own archive are frozen history: never touch them
    const arch = ((cache && cache.headings) || []).find(
      (h) => h.level === 2 && (h.heading === "Archive" || h.heading === "Arşiv")
    );
    const limit = arch ? arch.position.start.offset : Infinity;

    const groups = new Map();
    for (const l of links) {
      if (l.position.start.offset >= limit) continue;
      if (l.link.includes("#") || l.link.includes("^")) continue; // already points at a subpath
      const target = this.app.metadataCache.getFirstLinkpathDest(l.link, file.path);
      if (!target || target.extension !== "md" || target.path === file.path) continue;
      if (!this.hasArchive(target)) continue;
      const key = target.path + "\u0000" + l.original;
      let g = groups.get(key);
      if (!g) {
        g = { target, original: l.original, occurrences: [] };
        groups.set(key, g);
      }
      g.occurrences.push(l);
    }

    const items = Array.from(groups.values()).map((g) => ({
      ...g,
      label: g.original + (g.occurrences.length > 1 ? " (×" + g.occurrences.length + ")" : "") +
        "  →  " + g.target.path + "  · line " + (g.occurrences[0].position.start.line + 1),
    }));
    if (!items.length) {
      new Notice("No unpinned links to notes with versions found.");
      return;
    }
    new LinkModal(this.app, items, (g) => {
      this.pickVersion(g.target, (n) => this.pinGroup(file, g, n));
    }).open();
  }

  async pinGroup(file, g, n) {
    const edits = g.occurrences.map((l) => {
      const o = l.original;
      // Keep a custom alias / markdown link text; otherwise use the default "<note> vN"
      const aliased = !o.startsWith("[[") || o.includes("|");
      const text = this.app.fileManager.generateMarkdownLink(
        g.target, file.path, "#^v" + n, aliased ? l.displayText : g.target.basename + " v" + n
      );
      return { start: l.position.start.offset, end: l.position.end.offset, original: o, text };
    });
    let res = { applied: 0, skipped: 0 };
    await this.app.vault.process(file, (data) => {
      res = applyEdits(data, edits);
      return res.text;
    });
    const name = g.target.basename + " v" + n;
    if (res.applied === 0) {
      new Notice("Nothing changed: the note was edited meanwhile. Please try again.");
    } else {
      new Notice("Pinned " + res.applied + " link" + (res.applied > 1 ? "s" : "") + " to " + name + "." +
        (res.skipped ? " " + res.skipped + " skipped (note changed)." : ""));
    }
  }
};
