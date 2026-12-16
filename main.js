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

  // Notes that already have an archive come first, then all other notes
  noteCandidates(exclude) {
    const all = this.app.vault.getMarkdownFiles().filter((f) => f.path !== exclude.path);
    const hasArchive = (f) => {
      const c = this.app.metadataCache.getFileCache(f);
      return !!c && (c.headings || []).some((h) => h.heading === "Archive" || h.heading === "Arşiv");
    };
    const withArchive = all.filter(hasArchive);
    const rest = all.filter((f) => !withArchive.includes(f));
    return withArchive.concat(rest);
  }

  linkFlow(editor, source) {
    new NoteModal(this.app, this.noteCandidates(source), async (target) => {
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
            }
            const link = this.app.fileManager.generateMarkdownLink(
              target, source.path, "#^v" + n, target.basename + " v" + n
            );
            editor.replaceSelection(link);
            new Notice("Linked " + target.basename + " v" + n + ".");
          } catch (e) {
            console.error(e);
            new Notice("Could not link: " + e.message);
          }
        }).open();
      } catch (e) {
        console.error(e);
        new Notice("Could not read note: " + e.message);
      }
    }).open();
  }
};
