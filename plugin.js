// Overview: one side tab with an overview of the chat it's opened in.
// A header button in every chat opens it. Two tabs:
// - Prompts: every prompt you sent in the chat, oldest first, with the kinds of
//   artifact the replies to each produced. Search, filter by kind, jump to any.
//   (What the Prompt outline plugin does.)
// - Artifacts: the chat's images, videos, files, documents, diagrams and long
//   code blocks in one gallery. Filter, open, jump to the source message.
//   (What the Artifacts plugin does.)
// Both tabs read the same history, which is read in full ahead of the reader.

export const inject = ["react", "panels", "relay", "conversation", "navigation"];

const PREVIEW_CHARS = 140;
const PAGE_ROWS = 200;
const CODE_MIN_LINES = 12;
const TEXT_FILE = /\.(md|markdown|mdx|txt|csv|json|ya?ml|log)$/i;
const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;
const PDF_FILE = /\.pdf$/i;
const SVG_FILE = /\.svg$/i;
const SVG_MAX_BYTES = 5 * 1024 * 1024;

// The media server doesn't serve SVG attachments as images, so an <img> pointed at
// them shows a broken icon. Fetch the file, check it is an <svg> document, and
// show it from an image/svg+xml blob URL instead (as the Inline SVG attachment
// renderer plugin does). Drawn through <img>, an SVG runs no scripts and loads
// nothing external. Cached per source for the life of the plugin.
const svgUrls = new Map();
function svgUrl(src) {
  if (!svgUrls.has(src)) {
    const p = fetch(src)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
      .then((text) => {
        if (text.length > SVG_MAX_BYTES) throw new Error("too big");
        const doc = new DOMParser().parseFromString(text, "image/svg+xml");
        if (doc.getElementsByTagName("parsererror").length || doc.documentElement.localName !== "svg") throw new Error("not svg");
        return URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
      });
    p.catch(() => svgUrls.delete(src));
    svgUrls.set(src, p);
  }
  return svgUrls.get(src);
}
const FENCE = () => /(^|\n)(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/g;

const timeOf = (row) => row.createdAtMs ?? row.createdAt * 1000;

function when(ms) {
  const d = new Date(ms);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === today.toDateString()
    ? time
    : `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}

// Icons are Tabler's, the set Buzz's own icons come from.
const OVERVIEW_ICON = [ // layout-dashboard
  "M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1",
  "M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1",
  "M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1",
  "M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1",
];

// ---------------------------------------------------------------------------
// Prompts

/** One readable line from a message's Markdown. */
function previewOf(row) {
  const raw = (row.sourceContent || row.content || "")
    .replace(/(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\1/g, " [code] ")
    .replace(/nostr:(npub|nprofile)1[0-9a-z]+/g, "@…")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (raw) return raw;
  const n = (row.attachments || []).length;
  return n ? `📎 ${n} attachment${n > 1 ? "s" : ""}` : "(empty message)";
}

function fullText(row) {
  return (row.sourceContent || row.content || "").trim();
}

// Artifact kinds shown on prompts, matching the Artifacts tab's rules. Order is display order.
const KINDS = [
  { id: "image", label: "Image", paths: ["M15 8h.01", "M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12z", "M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5", "M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"] },
  { id: "video", label: "Video", paths: ["M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4z", "M3 8a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z"] },
  { id: "doc", label: "Document", paths: ["M14 3v4a1 1 0 0 0 1 1h4", "M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z", "M9 9l1 0", "M9 13l6 0", "M9 17l6 0"] },
  { id: "diagram", label: "Diagram", paths: ["M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z", "M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z", "M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"] },
  { id: "code", label: "Code", paths: ["M7 8l-4 4l4 4", "M17 8l4 4l-4 4", "M14 4l-4 16"] },
  { id: "file", label: "File", paths: ["M15 7l-6.5 6.5a1.5 1.5 0 0 0 3 3l6.5 -6.5a3 3 0 0 0 -6 -6l-6.5 6.5a4.5 4.5 0 0 0 9 9l6.5 -6.5"] },
];

/**
 * Your prompts, oldest first, each with the artifacts the replies to it made.
 * A reply belongs to the prompt its signed `request` names; otherwise to your
 * latest earlier prompt in the same thread (or at the top level).
 */
function promptsOf(rows, viewer) {
  const sorted = rows.slice().sort((a, b) => timeOf(a) - timeOf(b));
  const prompts = [];
  const byId = new Map();
  const lastIn = new Map();
  for (const row of sorted) {
    const scope = row.threadRootId || "";
    if (row.authorId === viewer) {
      const item = {
        id: row.id,
        n: prompts.length + 1,
        at: timeOf(row),
        threadRootId: row.threadRootId,
        failed: row.delivery === "failed",
        preview: previewOf(row),
        full: fullText(row),
        artifacts: new Map(),
      };
      prompts.push(item);
      byId.set(row.id, item);
      lastIn.set(scope, item);
      // A thread opened on a prompt continues it.
      lastIn.set(row.id, lastIn.get(row.id) || item);
      continue;
    }
    const kinds = artifactsOf(row).map((a) => a.kind);
    if (!kinds.length) continue;
    const owner = (row.request && byId.get(row.request)) || lastIn.get(scope);
    if (!owner) continue;
    for (const kind of kinds) {
      const entry = owner.artifacts.get(kind);
      if (entry) entry.count++;
      else owner.artifacts.set(kind, { count: 1, messageId: row.id, threadRootId: row.threadRootId });
    }
  }
  return prompts;
}

// ---------------------------------------------------------------------------
// Artifacts

/**
 * Every artifact in one message, newest last within it. `kind` is one of the
 * KINDS ids, the one categorisation both tabs use.
 */
function artifactsOf(row) {
  const out = [];
  const base = { messageId: row.id, threadRootId: row.threadRootId, authorId: row.authorId, at: timeOf(row) };
  (row.attachments || []).forEach((a, i) => {
    if (a.voiceNote || a.kind === "audio") return;
    const key = `${row.id}:a${i}`;
    const name = a.name || fileNameOf(a.url);
    if (a.kind === "image" || a.kind === "video") {
      out.push({ ...base, key, kind: a.kind, type: a.kind, name, attachment: a });
    } else if (SVG_FILE.test(name) || a.mime === "image/svg+xml") {
      out.push({ ...base, key, kind: "image", type: "image", name, attachment: a, svg: true });
    } else if (TEXT_FILE.test(name) || (a.mime && a.mime.startsWith("text/"))) {
      out.push({ ...base, key, kind: "doc", type: "textfile", name, attachment: a,
        markdown: MARKDOWN_FILE.test(name) || a.mime === "text/markdown" });
    } else if (PDF_FILE.test(name) || a.mime === "application/pdf") {
      out.push({ ...base, key, kind: "doc", type: "file", name, attachment: a });
    } else {
      out.push({ ...base, key, kind: "file", type: "file", name, attachment: a });
    }
  });
  const text = row.sourceContent || row.content || "";
  const fence = FENCE();
  let m;
  let n = 0;
  while ((m = fence.exec(text))) {
    const lang = (m[3] || "").trim().split(/\s+/)[0].toLowerCase();
    const body = m[4];
    const key = `${row.id}:c${n++}`;
    if (lang === "mermaid") {
      out.push({ ...base, key, kind: "diagram", type: "mermaid", name: diagramTitle(body), lang, content: body });
    } else if (lang === "buzz-chart") {
      out.push({ ...base, key, kind: "diagram", type: "chart", name: chartTitle(body), lang, content: body });
    } else if (lang === "md" || lang === "markdown") {
      out.push({ ...base, key, kind: "doc", type: "mdblock", name: titleOf(body), lang, content: body });
    } else if (body.split("\n").length >= CODE_MIN_LINES) {
      out.push({ ...base, key, kind: "code", type: "code", name: `${lang || "Code"} · ${body.split("\n").length} lines`, lang, content: body });
    }
  }
  return out;
}

function fileNameOf(url) {
  try {
    const last = new URL(url).pathname.split("/").pop();
    return decodeURIComponent(last || "") || "File";
  } catch {
    return "File";
  }
}
function titleOf(text) {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) || "Document";
  const clean = line.replace(/^#+\s*/, "").replace(/[*_`]/g, "");
  return clean.length > 80 ? `${clean.slice(0, 77)}…` : clean;
}
function diagramTitle(body) {
  const first = body.split("\n").map((l) => l.trim()).find(Boolean) || "";
  const t = body.match(/^\s*title[:\s]+(.+)$/m);
  return t ? t[1].trim() : `Mermaid ${first.split(/\s/)[0] || "diagram"}`;
}
function chartTitle(body) {
  try {
    const spec = JSON.parse(body);
    const t = spec.title || spec.option?.title?.text;
    if (typeof t === "string" && t) return t;
  } catch {}
  return "Chart";
}

// ---------------------------------------------------------------------------

export function apply(ctx) {
  const React = ctx.react;
  const h = React.createElement;
  const conv = ctx.conversation;

  function Icon({ paths, size = 16, strokeWidth = 2 }) {
    const rem = `${size / 16}rem`;
    return h("svg", { width: rem, height: rem, viewBox: "0 0 24 24", fill: "none",
      stroke: "currentColor", strokeWidth, strokeLinecap: "round", strokeLinejoin: "round",
      "aria-hidden": "true", focusable: "false" },
      paths.map((d) => h("path", { key: d, d })));
  }

  function useRelay() {
    return React.useSyncExternalStore(ctx.relay.subscribe, ctx.relay.snapshot);
  }

  function useWindow(session, channelId) {
    const channels = session.channels;
    const subscribe = React.useCallback(
      (listener) => channels.subscribeWindow(channelId, listener),
      [channels, channelId],
    );
    const read = React.useCallback(() => channels.window(channelId), [channels, channelId]);
    React.useEffect(() => {
      try { channels.ensure(channelId); } catch {}
    }, [channels, channelId]);
    return React.useSyncExternalStore(subscribe, read);
  }

  // Reads the chat's whole history ahead of the reader, so the overview covers
  // the entire session. Ahead reads never move the chat view. Buzz holds about
  // 8 MB of history per chat; past that, reads stop and the overview is partial.
  // Returns "reading", "complete" or "partial".
  function useWholeHistory(session, channelId, win) {
    const asked = React.useRef(-1);
    const [stalled, setStalled] = React.useState(false);
    const complete = !win.hasMore;
    const blocked = stalled || win.historyLimited || win.hasNewer || !!session.channels.cachedOnly;
    React.useEffect(() => {
      if (complete || blocked || win.loadingOlder || win.status === "loading") return;
      if (asked.current === win.rows.length) { setStalled(true); return; }
      asked.current = win.rows.length;
      try { session.channels.loadOlder(channelId, PAGE_ROWS, true); } catch { setStalled(true); return; }
      // A read the store declines changes nothing, so check back.
      const t = setTimeout(() => {
        const now = session.channels.window(channelId);
        if (!now.loadingOlder && now.hasMore && now.rows.length === asked.current) setStalled(true);
      }, 4000);
      return () => clearTimeout(t);
    }, [complete, blocked, win.loadingOlder, win.status, win.rows.length]);
    return complete ? "complete" : blocked ? "partial" : "reading";
  }

  // The host's toolbar IconButton markup, matching Terminal and the actions menu.
  function Launcher({ context, pressed, toggle }) {
    return h("button", {
      type: "button",
      "data-buzz-ui": "",
      className: "buzz-button",
      "data-variant": "ghost",
      "data-size": "sm",
      "data-icon-variant": "ghost",
      "data-icon-size": "toolbar",
      "data-icon-shape": "control",
      "aria-label": "Overview",
      title: "Overview",
      "aria-expanded": pressed,
      onClick: (e) => { e.currentTarget.focus(); toggle(context.channelId); },
    }, h("span", { className: "buzz-button-label" }, h(Icon, { paths: OVERVIEW_ICON, size: 16 })));
  }

  const muted = { color: "var(--text-secondary)", fontSize: 12, margin: 0 };
  const header = { display: "grid", gap: 6, padding: "8px var(--space-panel-inset, 12px)",
    borderBottom: "1px solid var(--border-standard)" };

  // ---- Prompts tab --------------------------------------------------------

  function PromptRow({ item, numbered, active, onJump, onArtifact }) {
    const [hover, setHover] = React.useState(false);
    return h("button", {
      type: "button",
      onClick: onJump,
      title: item.full.length > PREVIEW_CHARS ? item.full.slice(0, 1200) : undefined,
      "aria-current": active ? "true" : undefined,
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
      style: {
        display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 10, rowGap: 2,
        width: "100%", textAlign: "left", padding: "8px 10px", border: "none",
        borderLeft: `2px solid ${active ? "var(--text-link)" : "transparent"}`,
        borderRadius: 6, cursor: "pointer", color: "var(--text-primary)",
        background: active || hover ? "var(--affordance-subtle-hover)" : "transparent",
      },
    },
      h("span", { style: { gridRow: "1 / span 2", minWidth: numbered ? 22 : 10, fontSize: numbered ? 11 : 13,
        fontWeight: 600, color: "var(--text-tertiary)", fontVariantNumeric: "tabular-nums",
        paddingTop: numbered ? 2 : 0, lineHeight: numbered ? undefined : 1.4 } }, numbered ? item.n : "•"),
      h("span", { style: { fontSize: 13, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2,
        WebkitBoxOrient: "vertical", overflow: "hidden", wordBreak: "break-word" } },
        item.preview.length > PREVIEW_CHARS ? `${item.preview.slice(0, PREVIEW_CHARS - 1)}…` : item.preview),
      h("span", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 11, color: "var(--text-tertiary)" } },
        h("span", null, when(item.at) + (item.threadRootId ? " · in thread" : "") + (item.failed ? " · not sent" : "")),
        KINDS.filter((k) => item.artifacts.has(k.id)).map((k) =>
          h(ArtifactBadge, { key: k.id, kind: k, entry: item.artifacts.get(k.id), onOpen: onArtifact }))),
    );
  }

  function ArtifactBadge({ kind, entry, onOpen }) {
    const label = `${entry.count} ${kind.label.toLowerCase()}${entry.count > 1 ? "s" : ""}`;
    return h("span", {
      role: "button", tabIndex: 0, title: `${label}: show the first one`, "aria-label": `${label}: show the first one`,
      onClick: (e) => { e.stopPropagation(); onOpen(entry); },
      onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onOpen(entry); } },
      style: { display: "inline-flex", alignItems: "center", gap: 2, padding: "1px 4px", borderRadius: 4,
        color: "var(--text-secondary)", background: "var(--surface-inset)", cursor: "pointer" },
    },
      h(Icon, { paths: kind.paths, size: 12 }),
      entry.count > 1 && h("span", { style: { fontSize: 10, fontVariantNumeric: "tabular-nums" } }, entry.count));
  }

  // The artifact-type filter: any number of types on at once (an item matches
  // if it has any selected type), and Clear.
  function useKindFilter() {
    const [kinds, setKinds] = React.useState(() => new Set());
    const toggle = (id) => setKinds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    return { kinds, toggle, clear: () => setKinds(new Set()) };
  }

  const CHEVRON_ICON = ["M6 9l6 6l6 -6"];

  // The artifact-type filter as a dropdown of checkboxes, beside the search field.
  function KindDropdown({ filter, counts, label, emptyText }) {
    const [open, setOpen] = React.useState(false);
    const rootRef = React.useRef(null);
    const buttonRef = React.useRef(null);
    React.useEffect(() => {
      if (!open) return;
      const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
      const onKey = (e) => { if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); } };
      document.addEventListener("pointerdown", onDown, true);
      document.addEventListener("keydown", onKey, true);
      return () => {
        document.removeEventListener("pointerdown", onDown, true);
        document.removeEventListener("keydown", onKey, true);
      };
    }, [open]);
    const n = filter.kinds.size;
    const active = n > 0;
    const kinds = KINDS.filter((k) => counts.has(k.id));
    return h("div", { ref: rootRef, style: { position: "relative", flex: "0 0 auto" } },
      h("button", {
        ref: buttonRef, type: "button", "aria-haspopup": "true", "aria-expanded": open,
        "aria-label": active ? `${label}: ${n} selected` : label, title: label,
        onClick: () => setOpen(!open),
        style: { display: "inline-flex", alignItems: "center", gap: 4, height: "100%", fontSize: 13,
          padding: "5px 8px", borderRadius: 6, cursor: "pointer", whiteSpace: "nowrap",
          border: `1px solid ${active ? "var(--affordance-accent-prominent)" : "var(--border-standard)"}`,
          background: "transparent", color: active ? "var(--text-primary)" : "var(--text-secondary)" },
      },
        "Artifact type",
        active && h("span", { style: { fontSize: 11, fontWeight: 600, minWidth: 16, padding: "0 4px", borderRadius: 999,
          color: "var(--text-on-accent)", background: "var(--affordance-accent-prominent)", fontVariantNumeric: "tabular-nums" } }, n),
        h(Icon, { paths: CHEVRON_ICON, size: 12 })),
      open && h("div", {
        role: "group", "aria-label": label,
        style: { position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 20, minWidth: 200,
          display: "grid", gap: 2, padding: 6, borderRadius: 8, border: "1px solid var(--border-standard)",
          background: "var(--bg-float)", boxShadow: "var(--shadow-popover)" },
      },
        !kinds.length && h("p", { style: { ...muted, padding: "4px 6px" } }, emptyText),
        kinds.map((k) => h("label", { key: k.id,
          style: { display: "flex", alignItems: "center", gap: 8, padding: "5px 6px", borderRadius: 6, cursor: "pointer",
            fontSize: 13, color: "var(--text-primary)" },
          onMouseEnter: (e) => (e.currentTarget.style.background = "var(--affordance-subtle-hover)"),
          onMouseLeave: (e) => (e.currentTarget.style.background = "transparent") },
          h("input", { type: "checkbox", checked: filter.kinds.has(k.id), onChange: () => filter.toggle(k.id),
            style: { margin: 0, accentColor: "var(--affordance-accent-prominent)" } }),
          h("span", { style: { display: "inline-flex", color: "var(--text-secondary)" } }, h(Icon, { paths: k.paths, size: 14 })),
          h("span", { style: { flex: 1 } }, k.label),
          h("span", { style: { fontSize: 11, color: "var(--text-tertiary)", fontVariantNumeric: "tabular-nums" } }, counts.get(k.id)))),
        kinds.length > 0 && h("div", { style: { borderTop: "1px solid var(--border-standard)", marginTop: 2, paddingTop: 4 } },
          h("button", { type: "button", onClick: filter.clear, disabled: !active,
            style: { border: "none", background: "transparent", padding: "4px 6px", fontSize: 12,
              cursor: active ? "pointer" : "default", color: active ? "var(--text-link)" : "var(--text-tertiary)" } },
            "Clear selection"))));
  }

  function PromptsTab({ items, shown, filtering, history, open }) {
    const numbered = history === "complete";
    const [activeId, setActiveId] = React.useState(null);
    const listRef = React.useRef(null);

    // Open at the newest prompt; keep following new ones while you're at the bottom.
    const pinned = React.useRef(true);
    React.useLayoutEffect(() => {
      const el = listRef.current;
      if (el && pinned.current && !filtering) el.scrollTop = el.scrollHeight;
    }, [items.length, filtering]);
    const onScroll = (e) => {
      const el = e.currentTarget;
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    };

    const jump = (item) => { setActiveId(item.id); open(item.id, item.threadRootId); };

    return h("div", { ref: listRef, onScroll,
      style: { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", padding: "6px var(--space-panel-inset, 12px)",
        display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2, alignContent: "start" } },
      !items.length && history !== "reading" && h("p", { style: { ...muted, fontSize: 13 } },
        "You haven't sent a prompt in this chat yet."),
      items.length > 0 && !shown.length && h("p", { style: { ...muted, fontSize: 13 } },
        "No prompt matches these filters."),
      shown.map((item) => h(PromptRow, { key: item.id, item, numbered, active: item.id === activeId, onJump: () => jump(item),
        onArtifact: (entry) => { setActiveId(item.id); open(entry.messageId, entry.threadRootId); } })),
    );
  }

  // ---- Artifacts tab ------------------------------------------------------

  function TypeBadge({ item }) {
    const label = { image: "IMG", video: "VID", textfile: item.markdown ? "MD" : "TXT", file: (item.name.split(".").pop() || "FILE").slice(0, 4).toUpperCase(),
      mdblock: "MD", mermaid: "MMD", chart: "CHART", code: (item.lang || "CODE").slice(0, 5).toUpperCase() }[item.type] || "•";
    return h("span", {
      style: { flex: "0 0 auto", minWidth: 44, textAlign: "center", fontSize: 10, fontWeight: 600, letterSpacing: "0.04em",
        padding: "4px 4px", borderRadius: 4, color: "var(--text-secondary)", background: "var(--surface-inset)" },
    }, label);
  }

  function useSvgUrl(src, enabled) {
    const [url, setUrl] = React.useState(null);
    React.useEffect(() => {
      if (!enabled || !src) return;
      let live = true;
      svgUrl(src).then((u) => live && setUrl(u), () => live && setUrl(null));
      return () => { live = false; };
    }, [src, enabled]);
    return enabled ? url : null;
  }

  function Thumb({ item, session, channelId, onOpen }) {
    const a = item.attachment;
    const svgSrc = useSvgUrl(item.svg && session.media(a.url, undefined, channelId), !!item.svg);
    const src = item.svg ? svgSrc
      : session.media(a.previewUrl || a.url, "small", channelId) || session.media(a.url, undefined, channelId);
    return h("button", {
      type: "button", onClick: onOpen, title: item.name,
      style: { position: "relative", minWidth: 0, width: "100%", padding: 0, border: "1px solid var(--border-image)", borderRadius: 6, overflow: "hidden",
        aspectRatio: "1 / 1", background: item.svg ? "#ffffff" : "var(--bg-media-canvas)", cursor: "zoom-in" },
    },
      src && (item.kind === "image" || a.previewUrl)
        ? h("img", { src, alt: item.name, loading: "lazy", style: { width: "100%", height: "100%", objectFit: item.svg ? "contain" : "cover", display: "block" } })
        : h("span", { style: { fontSize: 11, color: item.svg ? "var(--text-tertiary)" : "var(--text-on-media)" } }, item.svg ? "SVG" : "▶ Video"),
      a.kind === "video" && h("span", { style: { position: "absolute", right: 4, bottom: 4, fontSize: 10, padding: "1px 4px",
        borderRadius: 3, color: "var(--text-on-media)", background: "var(--bg-media-glass)" } }, "▶"),
    );
  }

  function ArtifactRow({ item, onOpen }) {
    return h("button", {
      type: "button", onClick: onOpen,
      style: { display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "6px 8px",
        border: "none", borderRadius: 6, background: "transparent", cursor: "pointer", color: "var(--text-primary)" },
      onMouseEnter: (e) => (e.currentTarget.style.background = "var(--affordance-subtle-hover)"),
      onMouseLeave: (e) => (e.currentTarget.style.background = "transparent"),
    },
      h(TypeBadge, { item }),
      h("span", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13 } }, item.name),
      h("span", { style: { flex: "0 0 auto", fontSize: 11, color: "var(--text-tertiary)" } }, when(item.at)),
    );
  }

  function TextFile({ item, session, channelId }) {
    const [state, setState] = React.useState({ status: "loading" });
    React.useEffect(() => {
      const ac = new AbortController();
      const src = session.media(item.attachment.url, undefined, channelId);
      if (!src) { setState({ status: "error" }); return; }
      fetch(src, { signal: ac.signal })
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((text) => setState({ status: "ready", text }))
        .catch(() => !ac.signal.aborted && setState({ status: "error" }));
      return () => ac.abort();
    }, [item.key]);
    if (state.status === "loading") return h("p", { style: { color: "var(--text-secondary)" } }, "Loading…");
    if (state.status === "error")
      return h("p", { style: { color: "var(--text-secondary)" } }, "Couldn't load this file here. Use Open file or Show in chat.");
    if (item.markdown) return h(conv.ui.Markdown, { content: state.text, session, scale: "document" });
    return h("pre", { style: { whiteSpace: "pre-wrap", fontSize: 12, margin: 0 } }, state.text);
  }

  function Detail({ item, session, channelId, onBack, onJump }) {
    let body;
    if (item.type === "textfile") body = h(TextFile, { item, session, channelId });
    else if (item.type === "mdblock")
      body = h(conv.ui.Markdown, { content: item.content, session, scale: "document" });
    else if (item.type === "mermaid" || item.type === "chart" || item.type === "code")
      body = h(conv.ui.Markdown, { content: "```" + (item.lang || "") + "\n" + item.content + "\n```", session });
    else if (item.type === "file") {
      const src = session.media(item.attachment.url, undefined, channelId);
      body = h("div", { style: { display: "grid", gap: 8 } },
        h("p", null, item.name),
        item.attachment.mime && h("p", { style: { color: "var(--text-secondary)", fontSize: 12 } }, item.attachment.mime),
        src && h("a", { href: src, target: "_blank", rel: "noreferrer", download: item.name }, "Open file"));
    }
    const fileSrc = item.attachment && item.type === "textfile" && session.media(item.attachment.url, undefined, channelId);
    return h("div", { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } },
      h("div", { style: { display: "flex", alignItems: "center", gap: 8, padding: "8px var(--space-panel-inset, 12px)",
        borderBottom: "1px solid var(--border-standard)" } },
        h("button", { type: "button", onClick: onBack, "aria-label": "Back to all artifacts",
          style: { border: "none", background: "transparent", cursor: "pointer", color: "var(--text-secondary)", fontSize: 13, padding: "2px 4px" } }, "← All"),
        h("span", { style: { flex: 1, minWidth: 0, fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.name),
        fileSrc && h("a", { href: fileSrc, target: "_blank", rel: "noreferrer", style: { fontSize: 12 } }, "Open file"),
        h("button", { type: "button", onClick: onJump,
          style: { border: "none", background: "transparent", cursor: "pointer", color: "var(--text-link)", fontSize: 12 } }, "Show in chat")),
      h("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-panel-inset, 12px)" } }, body));
  }

  function MediaViewer({ item, session, channelId, onClose }) {
    const svgSrc = useSvgUrl(item.svg && session.media(item.attachment.url, undefined, channelId), !!item.svg);
    if (item.svg && !svgSrc) return null;
    return h(conv.ui.ImageViewer, { src: item.svg ? svgSrc : item.attachment.url, name: item.name, onClose });
  }

  function ArtifactsTab({ items, shown, history, session, channelId, panelContext, open }) {
    const [selected, setSelected] = React.useState(null);
    const [viewing, setViewing] = React.useState(null);

    const isMedia = (i) => i.kind === "image" || i.kind === "video";
    const media = shown.filter(isMedia);
    const rest = shown.filter((i) => !isMedia(i));

    const jump = (item) => open(item.messageId, item.threadRootId);
    const openItem = (item) => {
      if (isMedia(item)) {
        if (!item.svg && panelContext?.openMedia && panelContext.openMedia(item.messageId, item.attachment)) return;
        setViewing(item);
        return;
      }
      setSelected(item);
    };

    if (selected) {
      return h(Detail, { item: selected, session, channelId, onBack: () => setSelected(null), onJump: () => jump(selected) });
    }

    return h("div", { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } },
      // One column no wider than the panel, so wide images can't push the grid
      // past it: never scroll sideways.
      h("div", { style: { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", padding: "var(--space-panel-inset, 12px)",
        display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, alignContent: "start" } },
        !items.length && history !== "reading" && h("p", { style: { ...muted, fontSize: 13 } },
          "No images, files, documents or diagrams in this chat yet."),
        items.length > 0 && !shown.length && h("p", { style: { ...muted, fontSize: 13 } },
          "No artifact matches these filters."),
        media.length > 0 && h("div", { style: { display: "grid", minWidth: 0, gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))", gap: 6 } },
          media.map((item) => h(Thumb, { key: item.key, item, session, channelId, onOpen: () => openItem(item) }))),
        rest.length > 0 && h("div", { style: { display: "grid", minWidth: 0, gridTemplateColumns: "minmax(0, 1fr)", gap: 2 } },
          rest.map((item) => h(ArtifactRow, { key: item.key, item, onOpen: () => openItem(item) }))),
      ),
      viewing && h(MediaViewer, { item: viewing, session, channelId, onClose: () => setViewing(null) }),
    );
  }

  // ---- Overview: the tab bar and the shared history ------------------------

  const TABS = [
    { id: "prompts", label: "Prompts" },
    { id: "artifacts", label: "Artifacts" },
  ];

  function TabBar({ tab, setTab, counts }) {
    const refs = React.useRef({});
    const onKeyDown = (e) => {
      const i = TABS.findIndex((t) => t.id === tab);
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = TABS[(i + step + TABS.length) % TABS.length].id;
      setTab(next);
      refs.current[next]?.focus();
    };
    // Drawn like the host's `panel` tabs: text tabs with an underline bar, no fill.
    return h("div", { role: "tablist", "aria-label": "Overview", onKeyDown,
      style: { display: "flex", alignItems: "center", gap: "var(--space-5, 20px)",
        padding: "0 var(--space-panel-inset, 12px)", borderBottom: "1px solid var(--border-standard)" } },
      TABS.map((t) => h(Tab, { key: t.id, t, selected: t.id === tab, count: counts[t.id],
        setRef: (el) => { refs.current[t.id] = el; }, onSelect: () => setTab(t.id) })));
  }

  function Tab({ t, selected, count, setRef, onSelect }) {
    const [hover, setHover] = React.useState(false);
    return h("button", {
      ref: setRef, type: "button", role: "tab", id: `overview-tab-${t.id}`, "aria-selected": selected,
      "aria-controls": `overview-panel-${t.id}`, tabIndex: selected ? 0 : -1,
      onClick: onSelect,
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
      style: { position: "relative", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 6,
        height: "2.25rem", padding: 0, margin: 0, border: 0, borderRadius: 0, boxShadow: "none",
        appearance: "none", background: "transparent", font: "inherit", fontSize: 13, cursor: "pointer",
        color: selected ? "var(--text-accent)" : hover ? "var(--text-standard)" : "var(--text-metadata)" },
    },
      t.label,
      h("span", { style: { fontSize: 11, fontVariantNumeric: "tabular-nums", opacity: 0.8 } }, count),
      selected && h("span", { "aria-hidden": "true", style: { position: "absolute", left: 0, right: 0, bottom: -1,
        height: 2, borderRadius: 999, background: "var(--affordance-prominent-mark)" } }));
  }

  function Overview({ state, channelId, panelContext }) {
    const session = state.session;
    const viewer = state.viewer || "";
    const win = useWindow(session, channelId);
    const history = useWholeHistory(session, channelId, win);
    const [tab, setTab] = React.useState("prompts");

    const rows = React.useMemo(
      () => win.rows.filter((row) => !row.channelId || row.channelId === channelId),
      [win.rows, channelId],
    );
    const prompts = React.useMemo(() => promptsOf(rows, viewer), [rows, viewer]);
    const artifacts = React.useMemo(() => {
      const all = [];
      for (const row of rows) for (const a of artifactsOf(row)) all.push(a);
      return all.sort((a, b) => b.at - a.at);
    }, [rows]);

    // One search and one artifact-type filter, applied to both tabs.
    const [query, setQuery] = React.useState("");
    const filter = useKindFilter();
    const q = query.trim().toLowerCase();
    const kinds = filter.kinds;
    const filtering = !!q || kinds.size > 0;
    const shownPrompts = React.useMemo(() => !filtering ? prompts : prompts.filter((i) =>
      (!q || i.full.toLowerCase().includes(q)) && (!kinds.size || [...kinds].some((k) => i.artifacts.has(k)))),
    [prompts, filtering, q, kinds]);
    const shownArtifacts = React.useMemo(() => !filtering ? artifacts : artifacts.filter((a) =>
      (!q || `${a.name}\n${a.content || ""}`.toLowerCase().includes(q)) && (!kinds.size || kinds.has(a.kind))),
    [artifacts, filtering, q, kinds]);
    const kindCounts = React.useMemo(() => {
      const c = new Map();
      for (const a of artifacts) c.set(a.kind, (c.get(a.kind) || 0) + 1);
      return c;
    }, [artifacts]);

    const open = (messageId, threadRootId) => ctx.navigation.open({
      version: 1, kind: "conversation",
      scope: { viewer, communityOrigin: state.origin || "" },
      channelId, messageId,
      ...(threadRootId ? { threadRootId } : {}),
    });

    const jumpFirst = () => {
      const first = tab === "prompts" ? shownPrompts[0] : null;
      if (first) open(first.id, first.threadRootId);
    };
    const status = history === "reading"
      ? "Reading the whole chat…"
      : history === "partial"
        ? "Showing the most recent part of this chat. It's too long for Buzz to hold in full, so older messages are left out."
        : null;
    const countOf = (shown, all) => (filtering ? `${shown.length}/${all.length}` : all.length);

    // Both tabs stay mounted, so each keeps its scroll and open item.
    const pane = (id, child) => h("div", {
      role: "tabpanel", id: `overview-panel-${id}`, "aria-labelledby": `overview-tab-${id}`, hidden: tab !== id,
      style: { flex: 1, minHeight: 0, display: tab === id ? "flex" : "none", flexDirection: "column" },
    }, child);

    return h("div", { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } },
      h("div", { style: { ...header, borderBottom: "none", paddingBottom: 2 } },
        h("div", { style: { display: "flex", alignItems: "stretch", gap: 6 } },
          h("input", {
            type: "search", value: query, placeholder: "Search prompts and artifacts…",
            "aria-label": "Search prompts and artifacts", onChange: (e) => setQuery(e.target.value),
            onKeyDown: (e) => { if (e.key === "Enter") jumpFirst(); },
            style: { flex: 1, minWidth: 0, fontSize: 13, padding: "5px 8px", borderRadius: 6,
              border: "1px solid var(--border-standard)", background: "transparent", color: "var(--text-primary)" },
          }),
          h(KindDropdown, { filter, counts: kindCounts, label: "Artifact type",
            emptyText: "No artifacts in this chat yet." })),
        status && h("p", { role: "status", style: muted }, status)),
      h(TabBar, { tab, setTab, counts: {
        prompts: countOf(shownPrompts, prompts), artifacts: countOf(shownArtifacts, artifacts) } }),
      pane("prompts", h(PromptsTab, { items: prompts, shown: shownPrompts, filtering, history, open })),
      pane("artifacts", h(ArtifactsTab, { items: artifacts, shown: shownArtifacts, history, session, channelId, panelContext, open })),
    );
  }

  function Panel({ channelContext, context }) {
    const state = useRelay();
    const channelId = channelContext?.channelId || context?.channelId;
    const ready = !!channelId && state.status === "ready" && state.session &&
      (!channelContext || state.scope === channelContext.scope);
    if (ctx.panels.useTabTitle) ctx.panels.useTabTitle("Overview");
    if (!ready)
      return h("p", { role: "status", style: { padding: "var(--space-panel-inset, 12px)", color: "var(--text-secondary)" } },
        "The overview is unavailable while the connection recovers.");
    return h(Overview, { key: `${state.scope}:${state.generation}:${channelId}`, state, channelId, panelContext: context });
  }

  ctx.panels.register({
    id: "overview",
    title: "Overview",
    matches: () => false,
    channelLauncher: Launcher,
    channelPlacement: "tab",
    tabIcon: () => h(Icon, { paths: OVERVIEW_ICON, size: 14 }),
    channelMenu: { label: "View overview", eligible: () => true },
    component: Panel,
  });
}
