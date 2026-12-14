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
  // Buzz's own controls, so the panel looks and behaves like the rest of the app.
  // `MessageListRow` marks a host with every control used here (Buzz 1.0.14+).
  const ui = ctx.reflect.get("ui");
  if (!ui || !ui.MessageListRow || !ui.SearchField || !ui.menuItemKinds)
    throw new Error("Overview needs Buzz 1.0.14 or later. Update Buzz to use it.");

  function Icon({ paths, size = 16, strokeWidth = 2 }) {
    const rem = `${size / 16}rem`;
    return h("svg", { width: rem, height: rem, viewBox: "0 0 24 24", fill: "none",
      stroke: "currentColor", strokeWidth, strokeLinecap: "round", strokeLinejoin: "round",
      "aria-hidden": "true", focusable: "false" },
      paths.map((d) => h("path", { key: d, d })));
  }
  const kindOf = (id) => KINDS.find((k) => k.id === id) || KINDS[KINDS.length - 1];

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

  function Launcher({ context, pressed, toggle }) {
    return h(ui.IconButton, {
      icon: h(Icon, { paths: OVERVIEW_ICON, size: 16 }),
      "aria-label": "Overview",
      title: "Overview",
      "aria-expanded": !!pressed,
      onClick: () => toggle(context.channelId),
    });
  }

  const muted = { color: "var(--text-secondary)", fontSize: 12, margin: 0 };
  const inset = "var(--space-panel-inset, 12px)";
  const scroller = { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden",
    display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start" };

  // An empty list: nothing yet, or nothing matching the filters (with a way out).
  function Empty({ title, description, clear }) {
    return h(ui.EmptyState, { title, description, frame: "none", level: 4,
      action: clear ? h(ui.Button, { size: "sm", onClick: clear }, "Clear filters") : undefined });
  }

  // ---- Prompts tab --------------------------------------------------------

  function PromptRow({ item, numbered, active, onJump, onArtifact }) {
    const kinds = KINDS.filter((k) => item.artifacts.has(k.id));
    const preview = item.preview.length > PREVIEW_CHARS ? `${item.preview.slice(0, PREVIEW_CHARS - 1)}…` : item.preview;
    const meta = when(item.at) + (item.threadRootId ? " · in thread" : "") + (item.failed ? " · not sent" : "");
    return h("div", { style: { display: "grid", minWidth: 0 } },
      h(ui.NavigationItem, {
        selected: active, current: "true", multiline: true, onClick: onJump,
        "aria-label": `${numbered ? `Prompt ${item.n}: ` : ""}${preview}`,
        label: h("span", { style: { display: "grid", gap: 2, minWidth: 0 } },
          h("span", { style: { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
            overflow: "hidden", wordBreak: "break-word" } },
            numbered && h("span", { style: { color: "var(--text-tertiary)", fontVariantNumeric: "tabular-nums",
              marginInlineEnd: 6 } }, item.n),
            preview),
          h("span", { style: { fontSize: 11, color: "var(--text-tertiary)" } }, meta)),
      }),
      kinds.length > 0 && h("div", { style: { display: "flex", flexWrap: "wrap", gap: 2,
        paddingInlineStart: "var(--space-2, 8px)", paddingBottom: 2 } },
        kinds.map((k) => h(ArtifactJump, { key: k.id, kind: k, entry: item.artifacts.get(k.id), onOpen: onArtifact }))),
    );
  }

  // One kind of artifact the replies to a prompt made: shows the first one.
  function ArtifactJump({ kind, entry, onOpen }) {
    const label = `${entry.count} ${kind.label.toLowerCase()}${entry.count > 1 ? "s" : ""}: show the first one`;
    return h(ui.Button, { size: "sm", variant: "ghost", title: label, "aria-label": label, onClick: () => onOpen(entry) },
      h("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, fontVariantNumeric: "tabular-nums" } },
        h(Icon, { paths: kind.paths, size: 14 }), entry.count));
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

  const FILTER_ICON = ["M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227z"];

  // The artifact-type filter as the host's menu of checkboxes, beside the search field.
  function KindMenu({ filter, counts }) {
    const n = filter.kinds.size;
    const kinds = KINDS.filter((k) => counts.has(k.id));
    const items = kinds.length
      ? [
          ...kinds.map((k) => ({ kind: "checkbox", label: k.label, description: `${counts.get(k.id)} in this chat`,
            checked: filter.kinds.has(k.id), onCheckedChange: () => filter.toggle(k.id) })),
          { kind: "separator" },
          { label: "Clear selection", onSelect: filter.clear, disabled: n === 0 },
        ]
      : [{ kind: "note", text: "No artifacts in this chat yet." }];
    return h(ui.Menu, { items, align: "end", icon: h(Icon, { paths: FILTER_ICON, size: 16 }),
      label: n ? `Type · ${n}` : "Type",
      "aria-label": n ? `Artifact type: ${n} selected` : "Artifact type" });
  }

  function PromptsTab({ items, shown, filtering, clear, history, open }) {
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

    return h("div", { ref: listRef, onScroll, style: { ...scroller, gap: 2, padding: `6px ${inset}` } },
      !items.length && history !== "reading" && h(Empty, { title: "No prompts yet",
        description: "You haven't sent a prompt in this chat yet." }),
      items.length > 0 && !shown.length && h(Empty, { title: "No matches",
        description: "No prompt matches these filters.", clear }),
      shown.map((item) => h(PromptRow, { key: item.id, item, numbered, active: item.id === activeId, onJump: () => jump(item),
        onArtifact: (entry) => { setActiveId(item.id); open(entry.messageId, entry.threadRootId); } })),
    );
  }

  // ---- Artifacts tab ------------------------------------------------------

  function typeLabel(item) {
    return { image: "IMG", video: "VID", textfile: item.markdown ? "MD" : "TXT", file: (item.name.split(".").pop() || "FILE").slice(0, 4).toUpperCase(),
      mdblock: "MD", mermaid: "MMD", chart: "CHART", code: (item.lang || "CODE").slice(0, 5).toUpperCase() }[item.type] || "•";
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

  // Media thumbnails stay custom: the host has no gallery tile.
  function Thumb({ item, session, channelId, onOpen }) {
    const a = item.attachment;
    const svgSrc = useSvgUrl(item.svg && session.media(a.url, undefined, channelId), !!item.svg);
    const src = item.svg ? svgSrc
      : session.media(a.previewUrl || a.url, "small", channelId) || session.media(a.url, undefined, channelId);
    return h("button", {
      type: "button", onClick: onOpen, title: item.name, "aria-label": item.name,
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
    return h(ui.NavigationItem, {
      icon: h(Icon, { paths: kindOf(item.kind).paths, size: 16 }),
      label: item.name,
      "aria-label": `${item.name}, ${kindOf(item.kind).label.toLowerCase()}`,
      onClick: onOpen,
      trailing: h("span", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-tertiary)" } },
        h(ui.Badge, null, typeLabel(item)),
        h(ui.RelativeTime, { time: Math.floor(item.at / 1000), format: "short" })),
    });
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
    if (state.status === "loading") return h(ui.LoadingRegion, { pending: true, label: "Loading file" });
    if (state.status === "error")
      return h(Empty, { title: "Couldn't load this file here", description: "Use Open file or Show in chat." });
    if (item.markdown) return h(conv.ui.Markdown, { content: state.text, session, scale: "document" });
    return h("pre", { style: { whiteSpace: "pre-wrap", fontSize: 12, margin: 0 } }, state.text);
  }

  const BACK_ICON = ["M5 12l14 0", "M5 12l6 6", "M5 12l6 -6"];
  const openLink = (src, name) => h("a", { href: src, target: "_blank", rel: "noreferrer", download: name,
    style: { fontSize: 13, whiteSpace: "nowrap" } }, "Open file");

  function Detail({ item, session, channelId, onBack, onJump }) {
    let body;
    if (item.type === "textfile") body = h(TextFile, { item, session, channelId });
    else if (item.type === "mdblock")
      body = h(conv.ui.Markdown, { content: item.content, session, scale: "document" });
    else if (item.type === "mermaid" || item.type === "chart" || item.type === "code")
      body = h(conv.ui.Markdown, { content: "```" + (item.lang || "") + "\n" + item.content + "\n```", session });
    else if (item.type === "file") {
      const src = session.media(item.attachment.url, undefined, channelId);
      body = h(ui.EmptyState, { title: item.name, description: item.attachment.mime || undefined, level: 4,
        icon: h(Icon, { paths: kindOf(item.kind).paths, size: 24 }), action: src ? openLink(src, item.name) : undefined });
    }
    const fileSrc = item.attachment && item.type === "textfile" && session.media(item.attachment.url, undefined, channelId);
    return h("div", { style: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 } },
      h("div", { style: { display: "flex", alignItems: "center", gap: "var(--space-2, 8px)", padding: `6px ${inset}`,
        borderBottom: "1px solid var(--border-standard)" } },
        h(ui.IconButton, { icon: h(Icon, { paths: BACK_ICON, size: 16 }), "aria-label": "Back to all artifacts",
          title: "Back to all artifacts", onClick: onBack }),
        h("span", { style: { flex: 1, minWidth: 0, fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.name),
        fileSrc && openLink(fileSrc, item.name),
        h(ui.Button, { size: "sm", variant: "ghost", onClick: onJump }, "Show in chat")),
      h("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: inset } }, body));
  }

  function MediaViewer({ item, session, channelId, onClose }) {
    const svgSrc = useSvgUrl(item.svg && session.media(item.attachment.url, undefined, channelId), !!item.svg);
    if (item.svg && !svgSrc) return null;
    return h(conv.ui.ImageViewer, { src: item.svg ? svgSrc : item.attachment.url, name: item.name, onClose });
  }

  function ArtifactsTab({ items, shown, clear, history, session, channelId, panelContext, open }) {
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

    return h("div", { style: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 } },
      // One column no wider than the panel, so wide images can't push the grid
      // past it: never scroll sideways.
      h("div", { style: { ...scroller, gap: 12, padding: inset } },
        !items.length && history !== "reading" && h(Empty, { title: "No artifacts yet",
          description: "No images, files, documents or diagrams in this chat yet." }),
        items.length > 0 && !shown.length && h(Empty, { title: "No matches",
          description: "No artifact matches these filters.", clear }),
        media.length > 0 && h("div", { style: { display: "grid", minWidth: 0, gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))", gap: 6 } },
          media.map((item) => h(Thumb, { key: item.key, item, session, channelId, onOpen: () => openItem(item) }))),
        rest.length > 0 && h("div", { style: { display: "grid", minWidth: 0, gridTemplateColumns: "minmax(0, 1fr)", gap: 2 } },
          rest.map((item) => h(ArtifactRow, { key: item.key, item, onOpen: () => openItem(item) }))),
      ),
      viewing && h(MediaViewer, { item: viewing, session, channelId, onClose: () => setViewing(null) }),
    );
  }

  // ---- Overview: the tabs and the shared history ---------------------------

  // How much of the chat the overview covers, at the top of each tab's content.
  // Only while it applies, so the tabs sit right under the search row.
  function HistoryStatus({ history }) {
    if (history === "reading")
      return h("div", { style: { padding: `6px ${inset} 0` } },
        h(ui.LoadingRegion, { pending: true, label: "Reading the whole chat…" }));
    if (history === "partial")
      return h("p", { role: "status", style: { ...muted, padding: `6px ${inset} 0` } },
        "Showing the most recent part of this chat. It's too long for Buzz to hold in full, so older messages are left out.");
    return null;
  }

  const TABS = [
    { id: "prompts", label: "Prompts" },
    { id: "artifacts", label: "Artifacts" },
  ];

  // ---- Tabs from other plugins ---------------------------------------------
  // A shared registry on window, so another plugin (e.g. Deploy preview) can
  // add a tab here. Whichever plugin starts first creates it. A tab is
  // { id, title, component, order? }; the component gets { channelId,
  // viewer, scope, origin, active }. register() returns an unregister function.
  const REGISTRY_KEY = "__raunaqOverviewTabs";
  function tabRegistry() {
    let r = window[REGISTRY_KEY];
    if (!r || r.version !== 1) {
      const tabs = new Map();
      const listeners = new Set();
      let list = [];
      const emit = () => {
        list = [...tabs.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.key.localeCompare(b.key));
        listeners.forEach((l) => { try { l(); } catch (e) { console.warn(e); } });
      };
      r = {
        version: 1,
        register(tab) {
          if (!tab || typeof tab.id !== "string" || typeof tab.title !== "string" || typeof tab.component !== "function")
            throw new Error("An Overview tab needs an id, title and component");
          const key = tab.id;
          const entry = Object.freeze({ ...tab, key });
          tabs.set(key, entry);
          emit();
          return () => { if (tabs.get(key) === entry) { tabs.delete(key); emit(); } };
        },
        list: () => list,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      };
      window[REGISTRY_KEY] = r;
    }
    return r;
  }
  // Create it now, so a plugin that starts later finds it.
  tabRegistry();

  function useExtensionTabs() {
    const r = tabRegistry();
    const [, force] = React.useReducer((n) => n + 1, 0);
    React.useEffect(() => r.subscribe(force), [r]);
    return r.list();
  }

  function Overview({ state, channelId, panelContext }) {
    const session = state.session;
    const viewer = state.viewer || "";
    const win = useWindow(session, channelId);
    const history = useWholeHistory(session, channelId, win);
    const [tab, setTab] = React.useState("prompts");
    const extraTabs = useExtensionTabs();
    const shownTab = tab === "prompts" || tab === "artifacts" || extraTabs.some((t) => t.key === tab) ? tab : "prompts";
    const builtIn = shownTab === "prompts" || shownTab === "artifacts";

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
    const clear = () => { setQuery(""); filter.clear(); };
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

    // Enter in the search field opens the first matching prompt.
    const onSearchKey = (e) => {
      if (e.key !== "Enter" || tab !== "prompts" || !(e.target instanceof HTMLInputElement)) return;
      const first = shownPrompts[0];
      if (first) open(first.id, first.threadRootId);
    };
    const countOf = (shown, all) => (filtering ? `${shown.length}/${all.length}` : String(all.length));

    // Both tabs stay mounted, so each keeps its scroll and open item.
    const pane = (id, child, status = true) => h("div", {
      key: id,
      hidden: shownTab !== id,
      style: { flex: 1, minHeight: 0, display: shownTab === id ? "flex" : "none", flexDirection: "column" },
    }, status ? h(HistoryStatus, { history }) : null, child);

    return h("div", { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } },
      // Search and the type filter apply to Prompts and Artifacts only.
      h("div", { hidden: !builtIn, style: { display: builtIn ? "flex" : "none", alignItems: "center", gap: 6, padding: `8px ${inset} 2px` } },
        h("div", { style: { flex: 1, minWidth: 0 }, onKeyDown: onSearchKey },
          h(ui.SearchField, { value: query, onValueChange: setQuery, variant: "compact",
            label: "Search prompts and artifacts", placeholder: "Search prompts and artifacts…" })),
        h(KindMenu, { filter, counts: kindCounts })),
      // The same inset as the search row and the lists, so the tabs line up with them.
      h("div", { style: { padding: `${builtIn ? 0 : 8}px ${inset} 0` } },
        h(ui.Tabs, {
          label: "Overview", variant: "panel", value: shownTab, onValueChange: setTab,
          items: [
            ...TABS.map((t) => ({ value: t.id, label: t.label,
              trailing: h(ui.Badge, null, t.id === "prompts" ? countOf(shownPrompts, prompts) : countOf(shownArtifacts, artifacts)) })),
            ...extraTabs.map((t) => ({ value: t.key, label: t.title })),
          ],
        })),
      pane("prompts", h(PromptsTab, { items: prompts, shown: shownPrompts, filtering, clear, history, open })),
      pane("artifacts", h(ArtifactsTab, { items: artifacts, shown: shownArtifacts, clear, history, session, channelId, panelContext, open })),
      ...extraTabs.map((t) => pane(t.key, h(ExtensionTab, { tab: t, channelId, viewer, scope: state.scope, origin: state.origin || "", active: shownTab === t.key }), false)),
    );
  }

  // Another plugin's tab, kept from breaking the rest of the panel.
  class ExtensionBoundary extends React.Component {
    constructor(props) { super(props); this.state = { failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error) { console.warn("[overview] tab failed", error); }
    render() {
      return this.state.failed
        ? h("div", { style: { padding: inset } }, h(Empty, { title: "This tab couldn't load", description: "The plugin that adds it hit an error." }))
        : this.props.children;
    }
  }
  function ExtensionTab({ tab, ...props }) {
    return h("div", { style: { flex: 1, minHeight: 0, overflow: "auto" } },
      h(ExtensionBoundary, { key: tab.key }, h(tab.component, props)));
  }

  function Panel({ channelContext, context }) {
    const state = useRelay();
    const channelId = channelContext?.channelId || context?.channelId;
    const ready = !!channelId && state.status === "ready" && state.session &&
      (!channelContext || state.scope === channelContext.scope);
    if (ctx.panels.useTabTitle) ctx.panels.useTabTitle("Overview");
    if (!ready)
      return h("div", { role: "status", style: { padding: inset } },
        h(Empty, { title: "Overview unavailable", description: "It comes back once the connection recovers." }));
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
