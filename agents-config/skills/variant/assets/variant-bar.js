/*
 * The variant bar: flips between variants and, when the config lists controls,
 * edits their CSS values live. One file, no dependency, everything in a shadow
 * root. Look and behaviour follow the AI Feedback toolbar.
 *
 * Config: window.__VARIANT_CONFIG__ or <script type="application/json" id="variant-config">.
 */
(() => {
  if (window.__variantBar) return;
  const node = document.getElementById("variant-config");
  const config = window.__VARIANT_CONFIG__ ?? (node ? JSON.parse(node.textContent) : null);
  if (!config) return console.warn("[variant] no config found");

  const FR = (config.lang ?? document.documentElement.lang ?? "").startsWith("fr");
  const T = FR
    ? {
        bar: "Variantes", move: "Glisse pour déplacer, clique pour changer de bord", edit: "Réglages (E)",
        before: "Voir la version d'origine (O)", choose: "Choisir", chosen: "Choisi", sending: "Envoi…", chooseTitle: "Envoyer ce choix à l'agent",
        hide: "Masquer la barre (⌥⇧V)", show: "Afficher la barre (⌥⇧V)", panel: "Réglages", close: "Fermer",
        reset: "Tout remettre à zéro", copy: "Copier les valeurs", changed: (n) => (n ? `${n} modifié${n > 1 ? "s" : ""}` : "Rien de modifié"),
        resetOne: (l) => `Remettre « ${l} » à sa valeur de départ`, hint: "Clique un élément du composant pour ouvrir ses réglages.",
        sent: (n, c) => `« ${n} » est choisie${c ? `, avec ${c} réglage${c > 1 ? "s" : ""}` : ""}. Dis « c'est bon » dans le chat.`, copied: "Choix copié, colle-le dans le chat.",
        failed: "Envoi et copie impossibles. Réessaie.",
      }
    : {
        bar: "Variants", move: "Drag to move, click to dock to the next edge", edit: "Settings (E)",
        before: "Show the original (O)", choose: "Choose", chosen: "Chosen", sending: "Sending…", chooseTitle: "Send this choice to the agent",
        hide: "Hide the bar (⌥⇧V)", show: "Show the bar (⌥⇧V)", panel: "Settings", close: "Close",
        reset: "Reset everything", copy: "Copy the values", changed: (n) => (n ? `${n} changed` : "Nothing changed"),
        resetOne: (l) => `Reset “${l}” to its starting value`, hint: "Click a part of the component to open its settings.",
        sent: (n, c) => `“${n}” is chosen${c ? `, with ${c} setting${c > 1 ? "s" : ""}` : ""}. Say “done” in the chat.`, copied: "Choice copied, paste it in the chat.",
        failed: "Could not send or copy. Try again.",
      };

  /* ---------------------------------------------------------------- state */

  const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const variants = (config.variants?.length ? config.variants : [{ name: "Base" }]).map((v) => ({ ...v, id: v.id ?? slug(v.name) }));
  const groups = (config.groups ?? []).map((g, i) => ({
    ...g,
    id: `g${i}`,
    selector: scope(g.selector ?? ""),
    controls: g.controls.map((c) => ({ ...c, id: c.id ?? slug(`${g.label}-${c.label}`), props: [c.prop].flat(), unit: c.unit ?? "" })),
  }));
  const KEY = `variant-bar:${slug(config.title ?? location.pathname)}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${KEY}:${k}`)) ?? fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${KEY}:${k}`, JSON.stringify(v)); } catch { /* private mode */ } };

  const known = (id) => variants.find((v) => v.id === id);
  let active = known(new URLSearchParams(location.search).get("variant") ?? "") ?? variants[0];
  /** { [variantId]: { [controlId]: value } }, only what the user changed. */
  const edits = read("edits", {});
  let position = read("position", { edge: "bottom", offset: 0.5 });
  let collapsed = false;
  let panelOpen = groups.length > 0 && read("panel", true) && innerWidth >= 900;
  let original = false;
  let openGroup = groups[0]?.id ?? null;
  let panelAt = null;

  /** `&` is the component; a bare selector is looked up inside it. */
  function scope(selector) {
    const root = config.root ?? ":root";
    if (!selector || selector === "&") return root;
    return selector.split(",").map((s) => (s.includes("&") ? s.replaceAll("&", root) : `${root} ${s.trim()}`)).join(", ");
  }

  /* ----------------------------------------------------------- page styles */

  // Adopted sheets live outside the DOM, so a framework cannot drop them.
  const showSheet = new CSSStyleSheet();
  const variantSheet = new CSSStyleSheet();
  const editSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, showSheet, variantSheet, editSheet];

  const format = (c, v) => (typeof v === "number" ? `${+v.toFixed(3)}${c.unit}` : v);
  const rule = (g, c, v) => `${g.selector} { ${c.props.map((p) => `${p}: ${format(c, v)} !important;`).join(" ")} }`;
  const each = (fn) => groups.forEach((g) => g.controls.forEach((c) => fn(g, c)));

  function editCss() {
    const lines = [];
    const mine = edits[active.id] ?? {};
    each((g, c) => { if (c.id in mine) lines.push(rule(g, c, mine[c.id])); });
    return lines.join("\n");
  }
  const variantCss = () => (active.css ?? "").replaceAll("&", config.root ?? ":root");

  function paint() {
    showSheet.replaceSync(`[data-variant-panel]:not([data-variant-panel="${active.id}"]) { display: none !important; }`);
    variantSheet.replaceSync(original ? "" : variantCss());
    editSheet.replaceSync(original ? "" : editCss());
  }

  const toHex = (value) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  };

  /** What the control reads on the page before the user touches it. */
  const starts = new Map();
  function measure() {
    editSheet.replaceSync("");
    each((g, c) => {
      const el = document.querySelector(g.selector);
      if (!el) return starts.set(c.id, null);
      if (c.value !== undefined) return starts.set(c.id, c.value);
      const style = getComputedStyle(el);
      const raw = style.getPropertyValue(c.props[0]).trim();
      if (c.type === "color") return starts.set(c.id, toHex(raw));
      if (c.options) return starts.set(c.id, raw);
      let n = parseFloat(raw) || 0;
      const perEm = c.unit === "em" || (c.props[0] === "line-height" && c.unit === "");
      if (perEm) n = raw === "normal" ? (c.props[0] === "line-height" ? 1.2 : 0) : raw.endsWith("px") ? n / parseFloat(style.fontSize) : n;
      starts.set(c.id, +n.toFixed(3));
    });
    paint();
    const missing = groups.filter((g) => !document.querySelector(g.selector)).map((g) => g.label);
    if (missing.length) console.warn("[variant] nothing on the page matches:", missing.join(", "));
    return missing;
  }
  const valueOf = (c) => edits[active.id]?.[c.id] ?? starts.get(c.id);
  const isChanged = (c) => edits[active.id] !== undefined && c.id in edits[active.id];
  const changedCount = () => Object.keys(edits[active.id] ?? {}).length;

  /* -------------------------------------------------------------------- ui */

  const icon = (d, extra = "") => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
  const ICONS = {
    grip: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">${[6, 12, 18].map((y) => `<circle cx="9" cy="${y}" r="1.5"/><circle cx="15" cy="${y}" r="1.5"/>`).join("")}</svg>`,
    sliders: icon('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
    before: icon('<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M12 3v18"/><path d="M4 12h8" opacity=".5"/>'),
    check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    x: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
    reset: icon('<path d="M4 9h10a5.5 5.5 0 1 1 0 11H9"/><path d="M8 5 4 9l4 4"/>'),
    copy: icon('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9"/>'),
    chevron: icon('<path d="m9 6 6 6-6 6"/>'),
    layers: icon('<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 13 8.5 4.5 8.5-4.5"/>'),
  };

  const CSS_TEXT = `
    :host { all: initial; }
    *, ::before, ::after { box-sizing: border-box; margin: 0; padding: 0; border: 0 solid; }
    .ui { font: 13px/1.5 Inter, ui-sans-serif, system-ui, sans-serif; color: #fff; -webkit-font-smoothing: antialiased; }
    button, input, select { font: inherit; color: inherit; background: none; appearance: none; -webkit-appearance: none; }
    button { cursor: pointer; }
    svg { display: block; flex-shrink: 0; }
    :focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }
    [hidden] { display: none !important; }

    .surface { background: rgb(24 24 27 / .9); backdrop-filter: blur(40px) saturate(1.5); -webkit-backdrop-filter: blur(40px) saturate(1.5);
      border: 1px solid transparent;
      box-shadow: 0 0 0 1px rgb(255 255 255 / .09), inset 0 1px 0 0 rgb(255 255 255 / .07), 0 16px 40px -12px rgb(0 0 0 / .55), 0 4px 12px -4px rgb(0 0 0 / .35); }
    @media (prefers-reduced-transparency: reduce) { .surface { background: #18181b; backdrop-filter: none; } }

    .bar { position: fixed; z-index: 2147483647; border-radius: 999px; overflow: hidden; visibility: hidden; }
    .bar.ready { visibility: visible; }
    .bar.moves { transition: left .4s cubic-bezier(.2,0,0,1), top .4s cubic-bezier(.2,0,0,1), width .4s cubic-bezier(.2,0,0,1), height .4s cubic-bezier(.2,0,0,1), scale .2s; }
    .bar.dragging { transition: width .3s cubic-bezier(.2,0,0,1), height .3s cubic-bezier(.2,0,0,1), scale .2s; scale: 1.04; }
    .tools { position: absolute; top: 50%; left: 50%; translate: -50% -50%; display: flex; align-items: center; gap: 2px; width: max-content; padding: 4px; user-select: none; -webkit-user-select: none; transition: opacity .2s, scale .28s cubic-bezier(.2,0,0,1), filter .2s; }
    .vertical .tools { flex-direction: column; }
    .collapsed .tools { opacity: 0; scale: .9; filter: blur(4px); }
    .mini { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 999px; color: #d4d4d8; opacity: 0; scale: .6; pointer-events: none; transition: opacity .2s, scale .24s cubic-bezier(.2,0,0,1); }
    .mini:hover { color: #fff; }
    .mini:focus-visible { outline-offset: -3px; }
    .collapsed .mini { opacity: 1; scale: 1; pointer-events: auto; }

    .btn { position: relative; display: flex; align-items: center; justify-content: center; gap: 6px; height: 36px; min-width: 36px; flex-shrink: 0; border-radius: 999px; font-weight: 500; color: #d4d4d8; white-space: nowrap;
      transition: scale .15s cubic-bezier(.2,0,0,1), background-color .15s, color .15s; }
    .btn:active { scale: .96; }
    .btn:hover { background: rgb(255 255 255 / .1); color: #fff; }
    .btn.quiet { color: #a1a1aa; }
    .btn[aria-pressed="true"], .btn[aria-expanded="true"] { background: #fff; color: #09090b; }
    .btn.main { background: #7c3aed; color: #fff; }
    .btn.main:hover { background: #6d28d9; }
    .btn.main.done, .btn.main.done:hover { background: #15803d; }
    .bar :focus-visible { outline-offset: 1px; }
    .bar:not(.vertical) .btn.main { padding: 0 14px 0 11px; margin-left: 2px; }
    .vertical .btn.main span { display: none; }
    .grip { display: grid; place-items: center; width: 24px; height: 36px; border-radius: 999px; color: #a1a1aa; cursor: grab; touch-action: none; }
    .grip:hover { background: rgb(255 255 255 / .1); color: #e4e4e7; }
    .vertical .grip { width: 36px; height: 24px; }
    .vertical .grip svg { rotate: 90deg; }
    .dragging .grip { cursor: grabbing; }
    .sep { width: 1px; height: 20px; margin: 0 4px; background: rgb(255 255 255 / .1); flex-shrink: 0; }
    .vertical .sep { width: 20px; height: 1px; margin: 4px 0; }
    .badge { position: absolute; top: -1px; right: -1px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: #7c3aed; color: #fff; font-size: 10px; line-height: 16px; font-weight: 600; text-align: center; font-variant-numeric: tabular-nums; box-shadow: 0 0 0 2px #18181b; }

    .set { position: relative; display: flex; gap: 2px; }
    .vertical .set { flex-direction: column; }
    .pill { position: absolute; border-radius: 999px; background: #fff; transition: left .3s cubic-bezier(.2,0,0,1), top .3s cubic-bezier(.2,0,0,1), width .3s cubic-bezier(.2,0,0,1); }
    .variant { padding: 0 12px; }
    .variant[aria-current="true"], .variant[aria-current="true"]:hover { color: #09090b; background: none; }
    .variant .num { display: none; font-variant-numeric: tabular-nums; }
    .short .variant { padding: 0; }
    .short .variant .num { display: inline; }
    .short .variant .name, .short .btn.main span { display: none; }
    .bar.short:not(.vertical) .btn.main { padding: 0; }
    .tiny .btn { height: 32px; min-width: 32px; }
    .tiny .tools > .sep, .tiny [data-do="before"] { display: none; }

    .guide { position: fixed; z-index: 2147483640; background: rgb(139 92 246 / .7); pointer-events: none; }
    .outline { position: fixed; z-index: 2147483639; pointer-events: none; border-radius: 6px; outline: 2px solid #8b5cf6; background: rgb(139 92 246 / .08); }

    .panel { position: fixed; z-index: 2147483646; display: flex; flex-direction: column; width: min(320px, calc(100vw - 32px)); border-radius: 22px; overflow: hidden; transition: opacity .2s, scale .3s cubic-bezier(.2,0,0,1), filter .2s; }
    .panel[inert] { opacity: 0; scale: .96; filter: blur(4px); pointer-events: none; transition-duration: .15s; }
    .panel header { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 14px 10px 10px 16px; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
    .panel h2 { font-size: 15px; line-height: 1.25; font-weight: 600; letter-spacing: -.01em; }
    .sub { margin-top: 2px; font-size: 12px; color: #a1a1aa; font-variant-numeric: tabular-nums; }
    .actions { display: flex; }
    .small { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 999px; color: #a1a1aa; transition: scale .15s, background-color .15s, color .15s; }
    .small:hover:enabled { background: rgb(255 255 255 / .1); color: #fff; }
    .small:active:enabled { scale: .96; }
    .small:disabled { opacity: .4; cursor: default; }
    .scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 6px 10px; scrollbar-width: thin; scrollbar-color: rgb(255 255 255 / .2) transparent; }
    .hint { padding: 0 10px 8px; font-size: 12px; line-height: 1.45; color: #a1a1aa; }
    .head { display: flex; align-items: center; gap: 6px; width: 100%; padding: 8px 10px; border-radius: 12px; font-weight: 500; text-align: left; color: #e4e4e7; }
    .head:hover { background: rgb(255 255 255 / .06); }
    .head:focus-visible, .small:focus-visible { outline-offset: -2px; }
    .head svg { width: 14px; height: 14px; color: #a1a1aa; transition: rotate .2s cubic-bezier(.2,0,0,1); }
    .head[aria-expanded="true"] svg { rotate: 90deg; }
    .head .n { margin-left: auto; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: #7c3aed; color: #fff; font-size: 11px; line-height: 18px; font-weight: 600; text-align: center; }
    .rows { padding: 2px 4px 8px 10px; }
    .row { display: grid; grid-template-columns: 92px minmax(0, 1fr) 76px 20px; align-items: center; gap: 6px; min-height: 34px; }
    .row > label, .row > .lab { font-size: 12px; line-height: 1.3; color: #d4d4d8; }
    .row.wide { grid-template-columns: 92px minmax(0, 1fr) 20px; }
    .undo { display: grid; place-items: center; width: 20px; height: 24px; border-radius: 999px; visibility: hidden; }
    .undo::before { content: ""; width: 7px; height: 7px; border-radius: 999px; background: #8b5cf6; }
    .undo:hover { background: rgb(255 255 255 / .1); }
    .changed .undo { visibility: visible; }

    input[type="range"] { --at: 50%; width: 100%; height: 24px; cursor: pointer; border-radius: 999px; }
    input[type="range"]::-webkit-slider-runnable-track { height: 4px; border-radius: 999px; background: linear-gradient(to right, #8b5cf6 var(--at), rgb(255 255 255 / .16) var(--at)); }
    input[type="range"]::-moz-range-track { height: 4px; border-radius: 999px; background: linear-gradient(to right, #8b5cf6 var(--at), rgb(255 255 255 / .16) var(--at)); }
    input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / .5); }
    input[type="range"]::-moz-range-thumb { width: 14px; height: 14px; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / .5); }
    .field { display: flex; align-items: center; height: 26px; padding: 0 6px; border-radius: 8px; background: #09090b; box-shadow: 0 0 0 1px rgb(255 255 255 / .1); font-size: 12px; font-variant-numeric: tabular-nums; }
    .field:focus-within { box-shadow: 0 0 0 2px #8b5cf6; }
    .field input { width: 100%; min-width: 0; outline: none; text-align: right; -moz-appearance: textfield; }
    .field input::-webkit-inner-spin-button { display: none; }
    .field span { margin-left: 2px; color: #a1a1aa; }
    .color { display: flex; align-items: center; gap: 8px; }
    .color input[type="color"] { width: 26px; height: 26px; flex-shrink: 0; border-radius: 8px; cursor: pointer; box-shadow: 0 0 0 1px rgb(255 255 255 / .2); overflow: hidden; }
    .color input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
    .color input[type="color"]::-webkit-color-swatch { border: 0; }
    .color .field { flex: 1; }
    .color .field input { text-align: left; }
    .seg { display: flex; padding: 2px; border-radius: 9px; background: #09090b; box-shadow: 0 0 0 1px rgb(255 255 255 / .1); }
    .seg button { flex: 1; min-height: 24px; padding: 0 6px; border-radius: 7px; font-size: 12px; color: #a1a1aa; }
    .seg button:hover { color: #fff; }
    .seg button[aria-pressed="true"] { background: rgb(255 255 255 / .14); color: #fff; }

    .toast { position: fixed; z-index: 2147483647; width: max-content; max-width: min(340px, calc(100vw - 32px)); padding: 9px 14px; border-radius: 18px; line-height: 1.4; font-weight: 500; transition: opacity .2s, translate .3s cubic-bezier(.2,0,0,1); }
    .toast:not(.on) { opacity: 0; translate: 0 6px; pointer-events: none; }
    @media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition: none !important; } }
  `;

  const host = document.createElement("variant-bar");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${CSS_TEXT}</style>
  <div class="ui">
    <div class="outline" hidden></div>
    <div class="guide" hidden></div>
    <section class="panel surface" aria-label="${T.panel}" inert>
      <header><div><h2></h2><p class="sub" aria-live="polite"></p></div>
        <div class="actions">
          <button type="button" class="small" data-do="reset" title="${T.reset}" aria-label="${T.reset}">${ICONS.reset}</button>
          <button type="button" class="small" data-do="copy" title="${T.copy}" aria-label="${T.copy}">${ICONS.copy}</button>
          <button type="button" class="small" data-do="edit" title="${T.close}" aria-label="${T.close}">${ICONS.x}</button>
        </div></header>
      <div class="scroll"><p class="hint">${T.hint}</p><div class="groups"></div></div>
    </section>
    <div class="bar surface">
      <div class="tools" role="toolbar" aria-label="${T.bar}">
        <button type="button" class="grip" title="${T.move}" aria-label="${T.move}">${ICONS.grip}</button>
        <div class="set" role="group" aria-label="${T.bar}"><span class="pill"></span></div>
        <span class="sep"></span>
        <button type="button" class="btn" data-do="edit" title="${T.edit}" aria-label="${T.edit}">${ICONS.sliders}<span class="badge" hidden></span></button>
        <button type="button" class="btn" data-do="before" title="${T.before}" aria-label="${T.before}">${ICONS.before}</button>
        <button type="button" class="btn main" data-do="choose" title="${T.chooseTitle}" aria-label="${T.chooseTitle}">${ICONS.check}<span>${T.choose}</span></button>
        <button type="button" class="btn quiet" data-do="hide" title="${T.hide}" aria-label="${T.hide}">${ICONS.x}</button>
      </div>
      <button type="button" class="mini" data-do="show" title="${T.show}" aria-label="${T.show}">${ICONS.layers}</button>
    </div>
    <p class="toast surface" role="status"></p>
  </div>`;
  const $ = (s) => shadow.querySelector(s);
  const bar = $(".bar"), tools = $(".tools"), panel = $(".panel"), set = $(".set"), pill = $(".pill"), outline = $(".outline"), guide = $(".guide");
  const editButton = $('.bar [data-do="edit"]'), beforeButton = $('[data-do="before"]');

  const el = (tag, props = {}, ...children) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in e && k !== "list" ? (e[k] = v) : e.setAttribute(k, v);
    e.append(...children);
    return e;
  };

  variants.forEach((v, i) => {
    const b = el("button", { type: "button", className: "btn variant", title: `${v.name} (${i + 1})`, "aria-label": v.name },
      el("span", { className: "num", textContent: i + 1 }), el("span", { className: "name", textContent: v.name }));
    b.dataset.id = v.id;
    b.addEventListener("click", () => select(v.id));
    set.append(b);
  });
  if (variants.length < 2) { set.hidden = true; $(".sep").hidden = true; }
  if (!groups.length) editButton.hidden = true;
  if (!groups.length && !variants.some((v) => v.css)) beforeButton.hidden = true;

  /* ---------------------------------------------------------------- layout */

  const MARGIN = 16;
  const clamp = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));
  const vertical = (edge) => edge === "left" || edge === "right";
  let drag = null;
  const viewWidth = () => document.documentElement.clientWidth || innerWidth;

  function layout(animate = true) {
    const vw = viewWidth();
    const at = drag?.preview ?? position;
    const v = vertical(at.edge);
    bar.classList.toggle("vertical", v);
    bar.classList.toggle("collapsed", collapsed);
    bar.classList.remove("short");
    bar.classList.remove("tiny");
    if (v || tools.offsetWidth > vw - MARGIN * 2) bar.classList.add("short");
    if (!v && tools.offsetWidth > vw - MARGIN * 2) bar.classList.add("tiny");
    tools.setAttribute("aria-orientation", v ? "vertical" : "horizontal");
    tools.inert = collapsed;
    $(".mini").inert = !collapsed;
    const w = collapsed ? 44 : tools.offsetWidth, h = collapsed ? 44 : tools.offsetHeight;
    let left = v ? (at.edge === "left" ? MARGIN : vw - MARGIN - w) : at.offset * vw - w / 2;
    let top = v ? at.offset * innerHeight - h / 2 : at.edge === "top" ? MARGIN : innerHeight - MARGIN - h;
    if (drag?.moved) { left = drag.x - drag.grab.x * w; top = drag.y - drag.grab.y * h; }
    left = clamp(left, MARGIN, vw - MARGIN - w);
    top = clamp(top, MARGIN, innerHeight - MARGIN - h);
    bar.classList.toggle("moves", animate && !drag);
    bar.classList.toggle("dragging", Boolean(drag?.moved));
    Object.assign(bar.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
    bar.classList.add("ready");

    const current = set.querySelector('[aria-current="true"]');
    if (current) Object.assign(pill.style, { left: `${current.offsetLeft}px`, top: `${current.offsetTop}px`, width: `${current.offsetWidth}px`, height: `${current.offsetHeight}px` });

    guide.hidden = !drag?.preview;
    if (drag?.preview) guide.style.cssText = `${at.edge}:0;${v ? "top:0;bottom:0;width:3px" : "left:0;right:0;height:3px"}`;

    // Next to a bar docked on a side, else on the right, unless it was dragged away.
    const pw = panel.offsetWidth, gap = 10;
    let px, py, max;
    if (panelAt) {
      px = clamp(panelAt.x, MARGIN, vw - MARGIN - pw);
      py = clamp(panelAt.y, MARGIN, innerHeight - 200);
      max = innerHeight - py - MARGIN;
    } else if (v) {
      px = at.edge === "left" ? left + w + gap : left - gap - pw;
      py = clamp(innerHeight / 2 - 320, MARGIN, innerHeight);
      max = Math.min(640, innerHeight - py - MARGIN);
    } else if (vw >= 900) {
      // Room enough: beside the component rather than over it.
      px = vw - MARGIN - pw;
      py = clamp(innerHeight / 2 - 320, MARGIN, innerHeight);
      max = Math.min(640, innerHeight - py - MARGIN);
    } else {
      px = clamp(left + w / 2 - pw / 2, MARGIN, vw - MARGIN - pw);
      max = Math.min(vw < 640 ? innerHeight * 0.45 : 520, innerHeight - h - gap - MARGIN * 2);
      py = at.edge === "top" ? top + h + gap : null;
    }
    Object.assign(panel.style, {
      left: `${clamp(px, 8, vw - 8 - pw)}px`, top: py === null ? "auto" : `${py}px`,
      bottom: py === null ? `${innerHeight - top + gap}px` : "auto", maxHeight: `${max}px`,
    });
    panel.inert = !panelOpen || collapsed || !groups.length;
  }

  function refresh() {
    const n = changedCount();
    set.querySelectorAll(".variant").forEach((b) => (b.dataset.id === active.id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    editButton.setAttribute("aria-expanded", String(panelOpen));
    beforeButton.setAttribute("aria-pressed", String(original));
    const badge = editButton.querySelector(".badge");
    badge.hidden = !n;
    badge.textContent = n;
    $("h2").textContent = config.title ?? T.panel;
    $(".sub").textContent = [variants.length > 1 ? active.name : null, T.changed(n)].filter(Boolean).join(" · ");
    $('.panel [data-do="reset"]').disabled = !n;
    groups.forEach((g) => {
      const count = g.controls.filter(isChanged).length;
      const mark = g.head?.querySelector(".n");
      if (mark) { mark.hidden = !count; mark.textContent = count; }
    });
    layout();
  }

  /* ---------------------------------------------------------------- panel */

  function change(c, value) {
    const mine = (edits[active.id] ??= {});
    if (value === null || value === starts.get(c.id)) delete mine[c.id];
    else mine[c.id] = value;
    original = false;
    highlight(null);
    setChoose("choose");
    write("edits", edits);
    paint();
    refresh();
  }

  function controlRow(c) {
    const id = `c-${c.id}`;
    const row = el("div", { className: "row" });
    const undo = el("button", { type: "button", className: "undo", title: T.resetOne(c.label), "aria-label": T.resetOne(c.label) });
    let sync;
    if (c.type === "color") {
      row.classList.add("wide");
      const swatch = el("input", { type: "color", "aria-label": c.label });
      const hex = el("input", { type: "text", id, spellcheck: false, maxLength: 7 });
      swatch.addEventListener("input", () => { change(c, swatch.value); sync(); });
      hex.addEventListener("change", () => { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) change(c, hex.value.trim().toLowerCase()); sync(); });
      row.append(el("label", { htmlFor: id, textContent: c.label }), el("div", { className: "color" }, swatch, el("div", { className: "field" }, hex)));
      sync = () => { swatch.value = hex.value = valueOf(c); };
    } else if (c.options) {
      row.classList.add("wide");
      const buttons = c.options.map((o) => (typeof o === "object" ? o : { label: String(o), value: String(o) })).map((o) => {
        const b = el("button", { type: "button", textContent: o.label });
        b.addEventListener("click", () => { change(c, o.value); sync(); });
        return [b, o];
      });
      row.append(el("span", { className: "lab", textContent: c.label }), el("div", { className: "seg", role: "group", "aria-label": c.label }, ...buttons.map(([b]) => b)));
      sync = () => buttons.forEach(([b, o]) => b.setAttribute("aria-pressed", String(String(valueOf(c)) === String(o.value))));
    } else {
      const start = starts.get(c.id);
      const min = Math.min(c.min ?? 0, start), max = Math.max(c.max ?? 100, start), step = c.step ?? 1;
      const range = el("input", { type: "range", min, max, step: "any", "aria-label": c.label });
      const number = el("input", { type: "number", id, step, inputMode: "decimal" });
      const snap = (v) => +(Math.round(v / step) * step).toFixed(3);
      range.addEventListener("input", () => { change(c, snap(+range.value)); sync(range); });
      range.addEventListener("change", () => sync());
      range.addEventListener("keydown", (e) => {
        const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!dir) return;
        e.preventDefault();
        change(c, clamp(snap(valueOf(c) + dir * step * (e.shiftKey ? 10 : 1)), min, max));
        sync();
      });
      range.addEventListener("dblclick", () => { change(c, null); sync(); });
      number.addEventListener("input", () => { if (number.value !== "" && Number.isFinite(+number.value)) { change(c, +number.value); sync(number); } });
      number.addEventListener("change", () => sync());
      const field = el("div", { className: "field" }, number);
      if (c.unit) field.append(el("span", { textContent: c.unit }));
      row.append(el("label", { htmlFor: id, textContent: c.label }), range, field);
      sync = (from) => {
        const v = valueOf(c);
        if (from !== range) range.value = v;
        if (from !== number) number.value = v;
        range.style.setProperty("--at", `${clamp(((v - min) / (max - min || 1)) * 100, 0, 100)}%`);
        range.setAttribute("aria-valuetext", format(c, v));
      };
    }
    const base = sync;
    sync = (from) => { base(from); row.classList.toggle("changed", isChanged(c)); };
    undo.addEventListener("click", () => { change(c, null); sync(); });
    row.append(undo);
    sync();
    return row;
  }

  function renderPanel() {
    const list = $(".groups");
    list.replaceChildren();
    groups.forEach((g) => {
      const controls = g.controls.filter((c) => starts.get(c.id) !== null);
      if (!controls.length) return;
      const expanded = openGroup === g.id;
      const head = el("button", { type: "button", className: "head" });
      head.innerHTML = ICONS.chevron;
      head.append(g.label, el("span", { className: "n", hidden: true }));
      head.setAttribute("aria-expanded", String(expanded));
      head.addEventListener("click", () => openOnly(openGroup === g.id ? null : g.id));
      head.addEventListener("pointerenter", () => highlight(g));
      head.addEventListener("pointerleave", () => highlight(null));
      const rows = el("div", { className: "rows", hidden: !expanded }, ...controls.map(controlRow));
      const block = el("div", {}, head, rows);
      Object.assign(g, { head, rows, block });
      list.append(block);
    });
  }
  function openOnly(id) {
    openGroup = id;
    groups.forEach((g) => { if (g.head) { g.rows.hidden = g.id !== id; g.head.setAttribute("aria-expanded", String(g.id === id)); } });
    groups.find((g) => g.id === id)?.block?.scrollIntoView({ block: "nearest" });
  }
  function highlight(g) {
    const target = g && document.querySelector(g.selector);
    outline.hidden = !target;
    if (!target) return;
    const r = target.getBoundingClientRect();
    Object.assign(outline.style, { left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
  }

  /** While the panel is open, the component itself is the index of its settings. */
  const groupAt = (event) => {
    if (!panelOpen || collapsed || !groups.length || event.composedPath().includes(host)) return null;
    const hits = groups.filter((g) => g.block).flatMap((g) => {
      const m = event.target.closest?.(g.selector);
      return m ? [{ g, m }] : [];
    });
    // The deepest match is the most specific part.
    return hits.reduce((best, h) => (!best || best.m.contains(h.m) && best.m !== h.m ? h : best), null)?.g ?? null;
  };
  addEventListener("pointermove", (e) => { if (!e.composedPath().includes(host)) highlight(groupAt(e)); }, { passive: true });
  addEventListener("scroll", () => highlight(null), { passive: true, capture: true });
  addEventListener("click", (e) => {
    const g = groupAt(e);
    if (!g) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openOnly(g.id);
  }, true);

  /* --------------------------------------------------------------- actions */

  function select(id) {
    active = known(id) ?? active;
    setChoose("choose");
    original = false;
    const url = new URL(location.href);
    url.searchParams.set("variant", active.id);
    history.replaceState(history.state, "", url);
    document.documentElement.dataset.variant = active.id;
    paint();
    measure();
    renderPanel();
    refresh();
    dispatchEvent(new CustomEvent("variantchange", { detail: { id: active.id, name: active.name } }));
  }

  function choice() {
    const changes = [];
    each((g, c) => { if (isChanged(c)) changes.push({ part: g.label, setting: c.label, selector: g.selector, prop: c.props.join(", "), from: format(c, starts.get(c.id)), to: format(c, valueOf(c)) }); });
    return { title: config.title ?? null, variant: active.name, variantId: active.id, page: location.pathname, viewport: innerWidth, changes, css: [variantCss().trim(), editCss()].filter(Boolean).join("\n") };
  }
  const asText = (c) => [`${c.title ?? "Variant"}: ${c.variant} (${c.viewport}px)`, ...c.changes.map((x) => `- ${x.part} / ${x.setting}: ${x.from} → ${x.to}  [${x.selector} { ${x.prop} }]`)].join("\n");

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  }
  /** The button itself says what happened, until the next change. */
  const chooseButton = $('.bar [data-do="choose"]');
  function setChoose(state) {
    chooseButton.classList.toggle("done", state === "chosen");
    chooseButton.querySelector("span").textContent = T[state];
    chooseButton.setAttribute("aria-label", state === "choose" ? T.chooseTitle : T[state]);
    layout();
  }

  let toastTimer;
  function toast(text) {
    const box = $(".toast"), b = bar.getBoundingClientRect(), gap = 10;
    box.textContent = text;
    // Next to the bar, where the eyes are after the click.
    const v = bar.classList.contains("vertical"), w = box.offsetWidth, h = box.offsetHeight, near = chooseButton.getBoundingClientRect();
    const x = v ? (position.edge === "left" ? b.right + gap : b.left - gap - w) : near.left + near.width / 2 - w / 2;
    const y = v ? near.top + near.height / 2 - h / 2 : position.edge === "top" ? b.bottom + gap : b.top - gap - h;
    Object.assign(box.style, { left: `${clamp(x, MARGIN, viewWidth() - MARGIN - w)}px`, top: `${clamp(y, MARGIN, innerHeight - MARGIN - h)}px` });
    box.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $(".toast").classList.remove("on"), 7000);
  }
  const setPanel = (open) => { panelOpen = open; write("panel", open); if (!open) highlight(null); refresh(); };
  const setCollapsed = (value) => { collapsed = value; highlight(null); refresh(); (value ? $(".mini") : $('[data-do="hide"]')).focus({ preventScroll: true }); };
  const ACTIONS = {
    edit: () => setPanel(!panelOpen),
    before: () => { original = !original; paint(); refresh(); },
    hide: () => setCollapsed(true),
    show: () => setCollapsed(false),
    reset: () => { delete edits[active.id]; setChoose("choose"); write("edits", edits); paint(); renderPanel(); refresh(); },
    copy: async () => toast((await copy(asText(choice()))) ? T.copied : T.failed),
    choose: async () => {
      const picked = choice();
      setChoose("sending");
      if (config.saveUrl) {
        try {
          const res = await fetch(config.saveUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(picked) });
          // A login page answers 200 too: only the server's own reply counts.
          if (res.ok && (await res.json()).ok) {
            setChoose("chosen");
            return toast(T.sent(picked.variant, picked.changes.length));
          }
        } catch { /* fall back to the clipboard */ }
      }
      const copied = await copy(asText(picked));
      setChoose(copied ? "chosen" : "choose");
      toast(copied ? T.copied : T.failed);
    },
  };
  shadow.addEventListener("click", (e) => { const b = e.target.closest?.("[data-do]"); if (b) ACTIONS[b.dataset.do](); });

  addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && e.code === "KeyV") { e.preventDefault(); return setCollapsed(!collapsed); }
    if (e.metaKey || e.ctrlKey || e.altKey || collapsed || e.defaultPrevented) return;
    const from = e.composedPath()[0];
    if (from.closest?.("input, textarea, select, [contenteditable], .grip")) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const index = variants.indexOf(active);
    if (step && variants.length > 1) { e.preventDefault(); select(variants[(index + step + variants.length) % variants.length].id); }
    else if (variants.length > 1 && variants[+e.key - 1]) select(variants[+e.key - 1].id);
    else if (e.key.toLowerCase() === "e" && groups.length) ACTIONS.edit();
    else if (e.key.toLowerCase() === "o" && !beforeButton.hidden) ACTIONS.before();
    else if (e.key === "Escape" && panelOpen && groups.length) setPanel(false);
  });

  /* ------------------------------------------------------------- dragging */

  const grip = $(".grip");
  const dock = (edge, offset = 0.5) => { position = { edge, offset }; panelAt = null; write("position", position); layout(); };
  const nearest = (x, y) => {
    const edge = [["top", y], ["bottom", innerHeight - y], ["left", x], ["right", innerWidth - x]].sort((a, b) => a[1] - b[1])[0][0];
    return { edge, offset: clamp(vertical(edge) ? y / innerHeight : x / innerWidth, 0, 1) };
  };
  grip.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    grip.setPointerCapture(e.pointerId);
    const r = bar.getBoundingClientRect();
    const g = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    drag = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, start: g, grab: g, vertical: vertical(position.edge), moved: false, preview: null };
  });
  grip.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
    const preview = nearest(e.clientX, e.clientY);
    // The bar turns with the edge, so the grab point turns with it.
    const turned = vertical(preview.edge) !== drag.vertical;
    Object.assign(drag, { x: e.clientX, y: e.clientY, moved: true, preview, grab: turned ? { x: drag.start.y, y: drag.start.x } : drag.start });
    layout();
  });
  const drop = (commit) => {
    if (!drag) return;
    const { moved, preview } = drag;
    drag = null;
    if (moved && preview) dock(preview.edge, preview.offset);
    else if (commit) dock({ bottom: "left", left: "top", top: "right", right: "bottom" }[position.edge]);
    else layout();
  };
  grip.addEventListener("pointerup", () => drop(true));
  grip.addEventListener("pointercancel", () => drop(false));
  grip.addEventListener("lostpointercapture", () => drop(false));
  // Enter and Space reach the button as a click without a pointer.
  grip.addEventListener("click", (e) => { if (e.detail === 0) { drag = { moved: false }; drop(true); } });
  grip.addEventListener("keydown", (e) => {
    const edge = { ArrowUp: "top", ArrowDown: "bottom", ArrowLeft: "left", ArrowRight: "right" }[e.key];
    if (edge) { e.preventDefault(); e.stopPropagation(); dock(edge); }
  });

  const header = $(".panel header");
  let hold = null;
  header.addEventListener("pointerdown", (e) => {
    if (e.button || e.target.closest("button")) return;
    header.setPointerCapture(e.pointerId);
    const r = panel.getBoundingClientRect();
    hold = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  header.addEventListener("pointermove", (e) => { if (hold) { panelAt = { x: e.clientX - hold.x, y: e.clientY - hold.y }; layout(); } });
  header.addEventListener("lostpointercapture", () => { hold = null; });

  /* ---------------------------------------------------------------- start */

  addEventListener("resize", () => layout(false));
  const mount = () => { if (!host.isConnected) document.documentElement.append(host); };
  function start() {
    mount();
    // A framework that takes over the document can drop the bar once: put it back.
    new MutationObserver(mount).observe(document.documentElement, { childList: true });
    document.documentElement.dataset.variant = active.id;
    paint();
    measure();
    renderPanel();
    refresh();
    layout(false);
    document.fonts?.ready.then(() => layout(false));
  }
  window.__variantBar = { choice, select, measure, variants, groups };
  // Wait for hydration: the component may not be there before it.
  const boot = () => {
    const until = performance.now() + 8000;
    const tick = () => (!config.root || document.querySelector(config.root) || performance.now() > until ? start() : setTimeout(tick, 100));
    setTimeout(tick, 150);
  };
  document.readyState === "complete" ? boot() : addEventListener("load", boot, { once: true });
})();
