/**
 * Runs inside the page. Returns the visible markup with every style written on the element itself,
 * so a design tool can edit it without the app's stylesheet.
 */
export function inline(selector) {
  document.activeElement?.blur();
  const VOID = new Set(["img", "input", "br", "hr"]);
  const KEEP = new Set(["href", "src", "alt", "type", "placeholder", "rows", "lang", "dir", "for", "open", "role", "datetime", "disabled", "viewBox", "d", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "points", "data-board"]);
  const root = getComputedStyle(document.documentElement);
  /** Reads a function call such as var(...) up to its closing bracket. */
  const call = (s, name) => {
    const at = s.indexOf(`${name}(`);
    if (at < 0) return null;
    let depth = 0, i = at + name.length;
    for (; i < s.length; i++) { if (s[i] === "(") depth++; if (s[i] === ")" && --depth === 0) break; }
    return { at, end: i + 1, args: split(s.slice(at + name.length + 1, i), ",") };
  };
  const split = (s, by) => {
    const out = []; let depth = 0, from = 0, quote = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (c === by && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
    }
    out.push(s.slice(from).trim());
    return out.filter(Boolean);
  };
  const resolve = (v) => {
    for (let m; (m = call(v, "var"));) v = v.slice(0, m.at) + root.getPropertyValue(m.args[0]).trim() + v.slice(m.end);
    for (let m; (m = call(v, "light-dark"));) v = v.slice(0, m.at) + m.args[0] + v.slice(m.end); // frames are the light theme
    return v.replaceAll('"Plex Arabic"', "'IBM Plex Sans Arabic'").replaceAll('"Plex"', "'IBM Plex Sans'").replaceAll('"', "'");
  };
  const weigh = (sel) => {
    let s = sel, w = [0, 0, 0];
    for (const fn of ["is", "not"]) for (let m; (m = call(s, `:${fn}`));) {
      const best = m.args.map(weigh).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
      w = w.map((n, i) => n + best[i]); s = s.slice(0, m.at) + s.slice(m.end);
    }
    s = s.replace(/\([^)]*\)/g, "");
    const count = (re) => { let n = 0; s = s.replace(re, () => (n++, " ")); return n; };
    w[2] += count(/::[\w-]+/g); w[0] += count(/#[\w-]+/g); w[1] += count(/\.[\w-]+|\[[^\]]+\]|:[\w-]+/g); w[2] += count(/[a-z][\w-]*/gi);
    return w;
  };
  const rules = [], basics = [];
  const collect = (list, need = 0) => {
    for (const r of list) {
      if (r instanceof CSSStyleRule) {
        if (/:root|^body$/.test(r.selectorText)) continue;
        const parts = split(r.selectorText, ",");
        const decls = split(r.style.cssText, ";").map((d) => { const i = d.indexOf(":"); return [d.slice(0, i).trim(), resolve(d.slice(i + 1).trim())]; });
        // Rules for bare elements stay as page basics. Everything else moves onto the elements.
        if (!need && parts.every((p) => /^(\*|[a-z][a-z0-9]*|summary::[\w-]+)$/.test(p))) { basics.push(`${r.selectorText}{${decls.map((d) => d.join(":")).join(";")}}`); continue; }
        for (const p of parts) {
          const pseudo = p.match(/::(before|after)$/)?.[1] ?? null;
          rules.push({ sel: pseudo ? p.replace(/::\w+$/, "") || "*" : p, pseudo, decls, w: weigh(p), at: rules.length, need });
        }
      } else if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText).matches) collect(r.cssRules, need); }
      else if (r instanceof CSSContainerRule) collect(r.cssRules, Number(r.conditionText.match(/min-width:\s*(\d+)/)?.[1] ?? 0));
    }
  };
  for (const s of document.styleSheets) collect(s.cssRules);
  rules.sort((a, b) => a.w[0] - b.w[0] || a.w[1] - b.w[1] || a.w[2] - b.w[2] || a.at - b.at);
  const roomy = (el, need) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.containerType !== "normal") return p.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) >= need;
    }
    return false;
  };
  const matches = (el, sel) => { try { return el.matches(sel); } catch { return false; } };
  const styleOf = (el, pseudo) => {
    const out = new Map();
    const set = ([k, v]) => {
      // A later shorthand clears what it covers, as the cascade would.
      for (const old of [...out.keys()]) if (old === k || (old.startsWith(`${k}-`) && old !== "border-radius")) out.delete(old);
      out.set(k, v);
    };
    for (const r of rules) if (r.pseudo === pseudo && matches(el, r.sel) && (!r.need || roomy(el, r.need))) r.decls.forEach(set);
    if (!pseudo) for (const d of split(el.getAttribute("style") ?? "", ";")) { const i = d.indexOf(":"); set([d.slice(0, i).trim(), resolve(d.slice(i + 1).trim())]); }
    if (out.get("position") === "fixed") out.set("position", "absolute");
    for (const k of ["cursor", "transition", "scroll-margin-top", "scroll-padding-top"]) out.delete(k);
    return out;
  };
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{/g, "{ {");
  const css = (m) => [...m].map(([k, v]) => `${k}: ${v}`).join("; ");
  const labelled = new Set([...document.querySelectorAll("label[for]")].map((l) => l.htmlFor));
  const ghost = (el, which) => {
    const m = styleOf(el, which);
    if (!m.has("content")) return "";
    const text = m.get("content").replace(/^'|'$/g, ""); m.delete("content");
    return `<span aria-hidden="true" style="${css(m)}">${esc(text)}</span>`;
  };
  const write = (n) => {
    if (n.nodeType === 3) return n.parentElement.closest("pre") ? esc(n.data) : esc(n.data.replace(/\s+/g, " "));
    if (n.nodeType !== 1 || (getComputedStyle(n).display === "none" && !n.closest("svg")?.contains(n.parentElement))) return "";
    const tag = n.tagName.toLowerCase(), m = styleOf(n, null), attrs = [];
    for (const a of n.attributes) if (KEEP.has(a.name) || a.name.startsWith("aria-")) attrs.push([a.name, a.value]);
    if (n.id && labelled.has(n.id)) attrs.push(["id", n.id]);
    if (tag === "input") attrs.push(["value", n.value]);
    if (tag === "option" && n.selected) attrs.push(["selected", ""]);
    const open = `<${tag}${attrs.map(([k, v]) => ` ${k}="${esc(v).replace(/"/g, "&quot;")}"`).join("")}${m.size ? ` style="${css(m)}"` : ""}>`;
    if (VOID.has(tag)) return open;
    const hidden = tag === "details" && !n.open;
    const kids = [...n.childNodes].filter((k) => !hidden || k.tagName === "SUMMARY").map(write).join("");
    return `${open}${ghost(n, "before")}${kids}${ghost(n, "after")}</${tag}>`;
  };
  const el = document.querySelector(selector), page = getComputedStyle(document.body);
  return {
    html: write(el), basics: basics.join("\n"), lang: document.documentElement.lang, dir: document.documentElement.dir,
    body: `background: ${page.backgroundColor}; color: ${page.color}; font-size: 16px; line-height: ${parseFloat(page.lineHeight) / 16}; font-variant-numeric: tabular-nums lining-nums`,
    height: Math.ceil(document.documentElement.scrollHeight),
  };
}
