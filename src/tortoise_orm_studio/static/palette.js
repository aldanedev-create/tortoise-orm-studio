// @ts-check
/**
 * Command palette (Ctrl/Cmd+K) — program B, v0.3.3.
 *
 * Pure command-list building lives in `commands()`; `render()` builds DOM
 * with createElement (no innerHTML, no inline styles) and wires keyboard
 * selection. The fuzzy scorer is the tested `StudioShortcuts.search`.
 */
(function (/** @type {Window & { StudioPalette?: PaletteAPI, StudioShortcuts?: any }} */ global) {
  "use strict";

  /**
   * @template {keyof HTMLElementTagNameMap} K
   * @param {K} tag
   * @param {Record<string, any>} props
   * @param {Array<Node|string>} [children]
   * @returns {HTMLElementTagNameMap[K]}
   */
  function create(tag, props, children) {
    /** @type {any} */ const el = document.createElement(tag);
    for (const k of Object.keys(props || {})) {
      const v = props[k];
      if (v === undefined) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, String(v));
    }
    for (const c of children || []) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    return el;
  }

  /**
   * Build the palette command list from the schema and current state.
   * @param {Schema | null} schema
   * @param {{ canWrite?: boolean, hasSavedViews?: boolean }} [flags]
   * @returns {PaletteCommand[]}
   */
  function commands(schema, flags) {
    const options = flags || {};
    /** @type {PaletteCommand[]} */
    const out = [];
    for (const m of (schema && schema.models) || []) {
      out.push({ id: "model:" + m.key, title: m.key, group: "Models", action: "open_model", arg: m.key });
    }
    out.push({ id: "new", title: "New row", group: "Actions", action: "new_row" });
    out.push({ id: "explore", title: "Open query playground", group: "Actions", action: "open_playground" });
    out.push({ id: "er", title: "Open ER diagram", group: "Actions", action: "open_er" });
    out.push({ id: "migrations", title: "Open migrations", group: "Actions", action: "open_migrations" });
    out.push({ id: "audit", title: "Open audit log", group: "Actions", action: "open_audit" });
    out.push({ id: "theme", title: "Toggle theme", group: "Actions", action: "toggle_theme" });
    if (options.hasSavedViews) out.push({ id: "views", title: "Saved views", group: "Actions", action: "saved_views" });
    return out;
  }

  /**
   * @param {PaletteCommand[]} commands
   * @param {string} query
   * @returns {PaletteCommand[]}
   */
  function filter(commands, query) {
    const S = global.StudioShortcuts;
    if (!query.trim()) return commands;
    return S ? S.search(commands, query, 30) : commands.filter(function (c) {
      return c.title.toLowerCase().includes(query.toLowerCase());
    });
  }

  /**
   * Render the palette. `onRun(command)` is called on Enter/click.
   * @param {PaletteCommand[]} all
   * @param {{ onRun: (c: PaletteCommand) => void, onClose?: () => void }} handlers
   * @returns {HTMLElement}
   */
  function render(all, handlers) {
    const root = create("div", { class: "palette", role: "dialog", "aria-modal": "true",
      "aria-label": "Command palette" });
    const input = create("input", { type: "text", class: "palette-input",
      placeholder: "Type a model or command…", "aria-label": "Search commands",
      autocomplete: "off", spellcheck: false });
    const list = create("ul", { class: "palette-list", role: "listbox",
      "aria-label": "Commands", tabindex: "0" });
    /** @type {PaletteCommand[]} */
    let shown = [];
    let selected = 0;

    /** @param {PaletteCommand | null} cmd */
    function highlight(cmd) {
      for (const li of Array.from(list.children)) li.classList.remove("selected");
      if (!cmd) return;
      const node = list.querySelector('[data-id="' + cmd.id.replace(/"/g, "") + '"]');
      if (node) {
        node.classList.add("selected");
        node.setAttribute("aria-selected", "true");
        node.scrollIntoView && node.scrollIntoView({ block: "nearest" });
      }
    }

    function paint() {
      list.replaceChildren();
      shown = filter(all, input.value);
      if (selected >= shown.length) selected = 0;
      shown.forEach(function (cmd, i) {
        const li = create("li", { class: "palette-item" + (i === selected ? " selected" : ""),
          role: "option", "aria-selected": i === selected ? "true" : "false",
          "data-id": cmd.id });
        li.appendChild(create("span", { class: "palette-group" }, [cmd.group]));
        li.appendChild(create("span", { class: "palette-title" }, [cmd.title]));
        li.addEventListener("click", function () { handlers.onRun(cmd); });
        list.appendChild(li);
      });
      if (!shown.length) list.appendChild(create("li", { class: "palette-empty" }, ["No matches"]));
    }

    input.addEventListener("input", function () { selected = 0; paint(); });
    input.addEventListener("keydown", function (/** @type {any} */ ev) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        selected = Math.min(shown.length - 1, selected + 1);
        paint(); highlight(shown[selected] || null);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        selected = Math.max(0, selected - 1);
        paint(); highlight(shown[selected] || null);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (shown[selected]) handlers.onRun(shown[selected]);
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        if (handlers.onClose) handlers.onClose();
      }
    });

    root.appendChild(input);
    root.appendChild(list);
    paint();
    return root;
  }

  global.StudioPalette = { commands: commands, filter: filter, render: render };
})(window);
