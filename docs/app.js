/* Docs shell. Alpine CSP build: no x-html, no inline expressions with calls.
   All DOM insertion goes through textContent / createElement after DOMPurify. */
(function () {
  "use strict";

  var REPO = "https://github.com/aldanedev-create/tortoise-orm-studio";
  var RAW = REPO + "/raw/main/docs/";
  var HASH_RE = /^#\/([^?]*)(?:\?h=(.+))?$/;

  function byId(id) { return document.getElementById(id); }

  function frontmatter(text) {
    var out = { body: text, attrs: {} };
    if (!/^---\s*\n/.test(text)) return out;
    var end = text.indexOf("\n---", 4);
    if (end < 0) return out;
    var head = text.slice(4, end);
    out.body = text.slice(end + 4).replace(/^\s*\n/, "");
    head.split(/\n/).forEach(function (line) {
      var i = line.indexOf(":");
      if (i < 0) return;
      var key = line.slice(0, i).trim();
      var val = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
      if (key) out.attrs[key] = val;
    });
    return out;
  }

  function slugify(text) {
    return String(text).toLowerCase().replace(/<[^>]*>/g, "")
      .replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
  }

  function navigate(to) {
    if (window.location.hash === to) return;
    window.location.hash = to;
  }

  function register() {
    Alpine.data("docs", function () {
    return {
      nav: { home: {}, sections: [] },
      currentFile: "",
      announcement: "",
      loading: true,
      error: "",
      notFound: false,
      searchOpen: false,
      searchResults: [],
      selectedResult: 0,
      searchIndex: null,
      searchDocs: [],
      headingAnchors: {},
      theme: "system",
      prevPage: null, nextPage: null, prevSection: null, nextSection: null,
      isHome: false,
      copyLabel: "Copy page as Markdown",

      get themeIcon() { return this.theme === "dark" ? "☾" : "☀"; },
      get themeLabel() { return "Theme: " + this.theme + ". Click to change."; },
      get breadcrumb() {
        var s = this._findSection(this.currentFile);
        return s ? s.title + " / " + this._findTitle(this.currentFile) : "tortoise-orm-studio";
      },
      get editUrl() { return REPO + "/edit/main/docs/" + this.currentFile; },

      init: function () {
        var self = this;
        this.theme = (function () {
          try { return localStorage.getItem("docs.theme.v1") || "system"; } catch (e) { return "system"; }
        })();
        fetch("nav.json").then(function (r) {
          if (!r.ok) throw new Error("nav.json unavailable");
          return r.json();
        }).then(function (nav) {
          self.nav = nav;
          self._route();
        }).catch(function (err) {
          self.error = String(err.message || err);
          self.loading = false;
        });
        window.addEventListener("hashchange", function () { self._route(); });
        document.addEventListener("keydown", function (ev) {
          var typing = /INPUT|TEXTAREA|SELECT/.test((ev.target && ev.target.tagName) || "");
          if ((ev.key === "/" || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k")) && !typing) {
            ev.preventDefault(); self.openSearch();
          }
          if (ev.key === "Escape" && self.searchOpen) { self.closeSearch(); }
        });
      },

      _allPages: function () {
        var out = [];
        this.nav.sections.forEach(function (s) {
          s.pages.forEach(function (p) { out.push({ section: s, page: p }); });
        });
        return out;
      },
      _findSection: function (file) {
        for (var i = 0; i < this.nav.sections.length; i++) {
          var s = this.nav.sections[i];
          if (s.pages.some(function (p) { return p.file === file; })) return s;
        }
        return null;
      },
      _findTitle: function (file) {
        if (this.nav.home && this.nav.home.file === file) return this.nav.home.title || "Overview";
        var all = this._allPages().filter(function (e) { return e.page.file === file; });
        return all.length ? all[0].page.title : file;
      },

      _route: function () {
        var self = this;
        this.loading = true; this.error = ""; this.notFound = false;
        var m = HASH_RE.exec(window.location.hash || "");
        var sectionSlug, pageSlug, heading;
        if (!m) { sectionSlug = null; pageSlug = null; }
        else { sectionSlug = m[1].split("/")[0]; pageSlug = m[1].split("/")[1]; heading = m[2]; }

        var entry = null;
        if (!sectionSlug) entry = { section: null, page: this.nav.home };
        else {
          var sec = this.nav.sections.filter(function (s) { return s.slug === sectionSlug; })[0];
          if (sec) entry = { section: sec, page: sec.pages.filter(function (p) { return p.slug === pageSlug; })[0] };
        }
        if (!entry || !entry.page) { this.notFound = true; this.loading = false; return; }

        this.currentFile = entry.page.file;
        this.isHome = !sectionSlug;
        var all = this._allPages();
        var idx = all.findIndex(function (e) { return e.page.file === entry.page.file; });
        this.prevPage = idx > 0 ? all[idx - 1].page : null;
        this.prevSection = idx > 0 ? all[idx - 1].section : null;
        this.nextPage = idx >= 0 && idx < all.length - 1 ? all[idx + 1].page : null;
        this.nextSection = idx >= 0 && idx < all.length - 1 ? all[idx + 1].section : null;

        document.title = entry.page.title + " — tortoise-orm-studio docs";
        var meta = document.querySelector('meta[name="description"]');
        if (meta) meta.setAttribute("content", "Documentation: " + entry.page.title);
        this.announcement = "Loaded " + entry.page.title;

        fetch(entry.page.file).then(function (r) {
          if (!r.ok) throw new Error("Could not load " + entry.page.file);
          return r.text();
        }).then(function (text) { self._render(text, heading); })
          .catch(function (err) { self.error = String(err.message || err); self.loading = false; });
        document.dispatchEvent(new CustomEvent("docs:route", { detail: { home: self.isHome } }));
      },

      _render: function (text, heading) {
        var self = this;
        var fm = frontmatter(text);
        var html = marked.parse(fm.body, { gfm: true, breaks: false });
        html = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });

        var host = byId("page-content");
        host.innerHTML = ""; // container only; all children built with DOM APIs
        var frag = document.createElement("div");
        frag.innerHTML = html;       // sanitised above, safe to parse
        while (frag.firstChild) host.appendChild(frag.firstChild);

        // Rewrite relative .md links to hash routes and add heading anchors.
        this.headingAnchors = {};
        Array.prototype.forEach.call(host.querySelectorAll("a[href]"), function (a) {
          var href = a.getAttribute("href");
          if (/\.md(?:#.*)?$/.test(href)) {
            a.setAttribute("href", self._mdToHash(href, self.currentFile));
          }
        });
        // Markdown image paths are written relative to their .md file (so they
        // also work on GitHub), but every page is rendered at the site root.
        // Resolve them against the current page's file so "../assets/x.png"
        // points at docs/assets/x.png instead of one level above the site.
        Array.prototype.forEach.call(host.querySelectorAll("img[src]"), function (img) {
          var src = img.getAttribute("src");
          if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src)) return;
          var pageUrl = new URL(self.currentFile, document.baseURI);
          img.setAttribute("src", new URL(src, pageUrl).href);
          img.setAttribute("loading", "lazy");
        });
        Array.prototype.forEach.call(host.querySelectorAll("h2, h3"), function (h) {
          var id = h.id || slugify(h.textContent);
          h.id = id;
          self.headingAnchors[id] = h.textContent;
          var a = document.createElement("a");
          a.className = "anchor"; a.href = "#/?"; a.textContent = "#";
          a.setAttribute("aria-label", "Link to this section");
          a.addEventListener("click", function (ev) {
            ev.preventDefault();
            var base = window.location.hash.split("?")[0];
            navigate(base + "?h=" + encodeURIComponent(id));
          });
          h.appendChild(a);
        });

        this._buildToc(host);
        this._buildCodeButtons(host);
        this.loading = false;
        this.announcement = "Loaded " + this._findTitle(this.currentFile);
        if (heading) {
          var target = byId(decodeURIComponent(heading));
          if (target) target.scrollIntoView();
        } else {
          window.scrollTo(0, 0);
          var main = byId("main-content");
          if (main) { main.focus({ preventScroll: true }); }
        }
        // restore scroll position marker for back/forward
        history.replaceState({ hash: window.location.hash }, "");
      },

      _mdToHash: function (href, fromFile) {
        var clean = href.replace(/^.*\//, "").replace(/\.md$/, "");
        var dir = fromFile.indexOf("/") >= 0 ? fromFile.slice(0, fromFile.lastIndexOf("/") + 1) : "";
        // Resolve ../ segments against the current file's directory.
        var parts = fromFile.split("/"); parts.pop();
        var rel = href.replace(/\.md(?:#.*)?$/, "").split("/");
        rel.forEach(function (seg) {
          if (seg === "..") parts.pop();
          else if (seg && seg !== ".") parts.push(seg);
        });
        var target = parts.join("/");
        var all = this._allPages();
        var found = all.filter(function (e) { return e.page.file.replace(/\.md$/, "") === target; })[0];
        if (!found && this.nav.home && this.nav.home.file.replace(/\.md$/, "") === target) {
          found = { section: null, page: this.nav.home };
        }
        if (!found) return "#/" + target;
        return found.section ? "#/" + found.section.slug + "/" + found.page.slug : "#/";
      },

      _buildToc: function (host) {
        var list = byId("toc-list");
        if (!list) return;
        list.innerHTML = "";
        Array.prototype.forEach.call(host.querySelectorAll("h2[id], h3[id]"), function (h) {
          var a = document.createElement("a");
          a.href = "#/?h=" + encodeURIComponent(h.id);
          a.textContent = h.textContent.replace("#", "").trim();
          if (h.tagName === "H3") a.className = "toc-h3";
          a.addEventListener("click", function (ev) {
            ev.preventDefault();
            var base = window.location.hash.split("?")[0];
            navigate(base + "?h=" + encodeURIComponent(h.id));
          });
          list.appendChild(a);
        });
      },

      _buildCodeButtons: function (host) {
        var self = this;
        Array.prototype.forEach.call(host.querySelectorAll("pre"), function (pre) {
          if (window.hljs) { try { window.hljs.highlightElement(pre.querySelector("code") || pre); } catch (e) {} }
          var btn = document.createElement("button");
          btn.type = "button"; btn.className = "copy-code"; btn.textContent = "Copy";
          btn.addEventListener("click", function () {
            self._copy((pre.querySelector("code") || pre).textContent, btn, "Copied");
          });
          pre.appendChild(btn);
        });
      },

      _copy: function (text, button, doneLabel) {
        var self = this;
        function fallback() {
          var ta = document.createElement("textarea");
          ta.value = text; ta.setAttribute("readonly", "");
          ta.style.position = "fixed"; ta.style.opacity = "0";
          document.body.appendChild(ta); ta.select();
          try { document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(fallback);
        } else { fallback(); }
        if (button) {
          var old = button.textContent;
          button.textContent = doneLabel || "Copied";
          setTimeout(function () { button.textContent = old; }, 1500);
        }
        this.announcement = "Copied to clipboard";
      },

      retry: function () { this._route(); },

      cycleTheme: function () {
        var order = ["system", "light", "dark"];
        var next = order[(order.indexOf(this.theme) + 1) % order.length];
        this.theme = next;
        try { localStorage.setItem("docs.theme.v1", next); } catch (e) {}
        var dark = next === "dark" || (next === "system" && window.matchMedia &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);
        if (dark) document.documentElement.setAttribute("data-theme", "dark");
        else document.documentElement.removeAttribute("data-theme");
        this.announcement = "Theme: " + next;
      },

      toggleSidebar: function () {
        var el = byId("sidebar");
        if (el) el.classList.toggle("open");
        var btn = document.querySelector(".menu-btn");
        if (btn) btn.setAttribute("aria-expanded", el && el.classList.contains("open") ? "true" : "false");
      },

      openSearch: function () {
        var self = this;
        this.searchOpen = true; this.searchResults = []; this.selectedResult = 0;
        this.$nextTick(function () {
          var input = byId("search-input");
          if (input) input.focus();
          if (!self.searchIndex && window.MiniSearch) self._buildIndex();
        });
      },
      closeSearch: function () {
        this.searchOpen = false;
        var btn = document.querySelector(".search-btn");
        if (btn) btn.focus();
      },

      _buildIndex: function () {
        var self = this;
        var docs = [];
        var pages = [{ title: (this.nav.home && this.nav.home.title) || "Overview", file: this.nav.home ? this.nav.home.file : "index.md", section: "Overview" }];
        this.nav.sections.forEach(function (s) {
          s.pages.forEach(function (p) { pages.push({ title: p.title, file: p.file, section: s.title }); });
        });
        var pending = pages.map(function (p) {
          return fetch(p.file).then(function (r) { return r.text(); }).then(function (text) {
            var fm = frontmatter(text);
            var headings = (fm.body.match(/^#{1,3}\s+.+$/gm) || []).map(function (h) { return h.replace(/^#+\s*/, ""); });
            docs.push({ id: docs.length, title: p.title, section: p.section, file: p.file,
                        description: fm.attrs.description || "", headings: headings.join(" "), body: fm.body });
          }).catch(function () {});
        });
        Promise.all(pending).then(function () {
          self.searchDocs = docs;
          self.searchIndex = new window.MiniSearch({
            fields: ["title", "description", "headings", "body"],
            storeFields: ["title", "section", "file", "headings"]
          });
          self.searchIndex.addAll(docs);
        });
      },

      doSearch: function (q) {
        var self = this;
        if (!q || !q.trim()) { this.searchResults = []; return; }
        if (!this.searchIndex) { this._buildIndex(); return; }
        var hits = this.searchIndex.search(q, { boost: { title: 4, headings: 2 }, fuzzy: 0.2, prefix: true });
        this.searchResults = hits.slice(0, 10).map(function (h) {
          var firstHead = (h.headings || "").split(" ").slice(0, 6).join(" ");
          return { title: h.title, section: h.section, heading: firstHead, file: h.file };
        });
        this.selectedResult = 0;
        var list = byId("search-results");
        if (list) {
          list.innerHTML = "";
          this.searchResults.forEach(function (r, i) {
            var li = document.createElement("li");
            var t = document.createElement("div"); t.className = "sr-title"; t.textContent = r.title;
            var s = document.createElement("div"); s.className = "sr-head"; s.textContent = r.section + (r.heading ? " — " + r.heading : "");
            li.appendChild(t); li.appendChild(s);
            li.addEventListener("click", function () { self._openResult(r); });
            list.appendChild(li);
          });
        }
      },

      _openResult: function (r) {
        var all = [{ section: null, page: this.nav.home }].concat(
          this.nav.sections.reduce(function (acc, s) {
            return acc.concat(s.pages.map(function (p) { return { section: s, page: p }; }));
          }, []));
        var found = all.filter(function (e) { return e.page.file === r.file; })[0];
        this.closeSearch();
        if (found) navigate(found.section ? "#/" + found.section.slug + "/" + found.page.slug : "#/");
      },

      copyPageMarkdown: function () {
        var self = this;
        fetch(this.currentFile).then(function (r) { return r.text(); })
          .then(function (text) { self._copy(text, null, "Copied"); self.copyLabel = "Copied!"; 
            setTimeout(function () { self.copyLabel = "Copy page as Markdown"; }, 1500); });
      },

      openIn: function (tool) {
        var url = RAW + this.currentFile;
        var prompt = "Read this documentation page and help me use tortoise-orm-studio: " + url;
        var target = tool === "claude"
          ? "https://claude.ai/new?q=" + encodeURIComponent(prompt)
          : "https://chatgpt.com/?q=" + encodeURIComponent(prompt);
        window.open(target, "_blank", "noopener");
      }
    };
  });
  }

  if (window.Alpine) register();
  else document.addEventListener("alpine:init", register);
})();
