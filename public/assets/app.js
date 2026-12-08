/* =========================================================
   BAPFUT — Portal v6 (frontend publik)
   Router hash, pencarian, data dari API (/api/*), formulir, slideshow.
   Setiap modul dijalankan terpisah (safe) agar error di satu
   bagian tidak menghentikan bagian lain / membuat halaman stuck.
   ========================================================= */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const safe = (name, fn) => {
    try { fn(); } catch (err) { console.error(`[BAPFUT] Modul "${name}" gagal:`, err); }
  };
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Penyimpanan aman (fallback ke memori) ---------- */
  const store = (() => {
    const memory = {};
    let ok = false;
    try {
      const k = "__bapfut_test__";
      window.localStorage.setItem(k, "1");
      window.localStorage.removeItem(k);
      ok = true;
    } catch (_) { ok = false; }
    return {
      get(key, fallback) {
        try {
          const raw = ok ? window.localStorage.getItem(key) : memory[key];
          if (raw == null) return fallback;
          const parsed = JSON.parse(raw);
          return parsed == null ? fallback : parsed;
        } catch (_) { return fallback; } // data rusak -> pakai default, jangan crash
      },
      set(key, value) {
        const raw = JSON.stringify(value);
        try { ok ? window.localStorage.setItem(key, raw) : (memory[key] = raw); return true; }
        catch (_) { memory[key] = raw; return false; }
      },
      remove(key) {
        try { ok ? window.localStorage.removeItem(key) : delete memory[key]; } catch (_) { delete memory[key]; }
      },
      persistent: ok
    };
  })();

  /* ---------- Toast ---------- */
  const toastEl = $("#toast");
  let toastTimer;
  function notify(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
  }

  /* ---------- Modal ---------- */
  const modal = $("#detailModal");
  let lastFocus = null;
  function openModal(title, build) {
    if (!modal) return;
    const card = $(".modal-card", modal);
    if (card) card.classList.remove("wide");
    $("#modalTitle", modal).textContent = title;
    const body = $("#modalText", modal);
    body.replaceChildren();
    if (typeof build === "function") build(body);
    else { const p = document.createElement("p"); p.textContent = String(build || ""); body.append(p); }
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add("no-scroll");
    const closeBtn = $("[data-close]", modal);
    if (closeBtn) closeBtn.focus();
  }
  function closeModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!isMenuOpen()) document.body.classList.remove("no-scroll");
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  }
  function dl(pairs) {
    const list = document.createElement("dl");
    pairs.forEach(([k, v]) => {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v == null || v === "" ? "—" : String(v);
      list.append(dt, dd);
    });
    return list;
  }
  function para(text, cls) {
    const p = document.createElement("p");
    p.textContent = text;
    if (cls) p.className = cls;
    return p;
  }

  /* ---------- Menu mobile ---------- */
  const nav = $("#navigation");
  const menuBtn = $("#mobileMenu");
  const header = $("#header");
  function isMenuOpen() { return !!(nav && nav.classList.contains("open")); }
  function setMenu(open) {
    if (!nav || !menuBtn) return;
    if (open && header) {
      const bottom = Math.max(0, Math.round(header.getBoundingClientRect().bottom));
      nav.style.setProperty("--nav-top", bottom + "px");
    }
    nav.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Tutup navigasi" : "Buka navigasi");
    document.body.classList.toggle("no-scroll", open);
  }

  /* ---------- Search drawer ---------- */
  const drawer = $("#searchDrawer");
  const searchBtn = $("#globalSearchButton");
  function setSearch(open) {
    if (!drawer) return;
    drawer.hidden = !open;
    if (searchBtn) searchBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      setMenu(false);
      const input = $("#globalSearch");
      if (input) setTimeout(() => input.focus(), 30);
    }
  }

  /* =========================================================
     ROUTER — satu sumber kebenaran: location.hash
     ========================================================= */
  const pages = $$(".page");
  const pageNames = pages.map(p => p.id.replace("page-", ""));
  const DEFAULT_PAGE = "beranda";
  let currentPage = null;

  function parseHash() {
    let raw = "";
    try { raw = decodeURIComponent((location.hash || "").replace(/^#\/?/, "")); } catch (_) { raw = ""; }
    const name = raw.split(/[?&/]/)[0].toLowerCase();
    return pageNames.includes(name) ? name : null;
  }

  function render(name, opts = {}) {
    if (!pageNames.includes(name)) name = DEFAULT_PAGE;
    const target = document.getElementById(`page-${name}`);
    if (!target) return;

    pages.forEach(p => {
      const active = p === target;
      p.hidden = !active;
      if (!active) p.classList.remove("ready");
    });
    $$(".nav-link").forEach(link => {
      const on = link.dataset.page === name;
      link.classList.toggle("active", on);
      if (on) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
    });

    setMenu(false);
    setSearch(false);
    closeModal();
    document.title = `BAPFUT | ${target.dataset.title || "Portal"}`;

    if (opts.scroll !== false) window.scrollTo({ top: 0, behavior: "auto" });
    // Fokus ke main tanpa menggeser layar (aksesibilitas pembaca layar)
    if (currentPage !== null) {
      const main = $("#main");
      if (main) { try { main.focus({ preventScroll: true }); } catch (_) { main.focus(); } }
    }
    currentPage = name;

    requestAnimationFrame(() => {
      target.classList.add("ready");
      safe("reveal", () => observeReveal(target));
      if (typeof opts.after === "function") safe("after-render", opts.after);
    });
  }

  function go(name, after) {
    const hash = `#${name}`;
    if (location.hash === hash) render(name, { after });
    else {
      pendingAfter = after || null;
      location.hash = hash; // memicu hashchange -> render
    }
  }
  let pendingAfter = null;

  safe("router", () => {
    window.addEventListener("hashchange", () => {
      if (location.hash === "#main") { // skip-link: pindah fokus saja, jangan ganti halaman
        history.replaceState(null, "", `#${currentPage || DEFAULT_PAGE}`);
        const main = $("#main"); if (main) main.focus();
        return;
      }
      const name = parseHash();
      if (!name) {
        // Hash tidak dikenal (mis. #abc) -> kembali ke beranda tanpa menambah riwayat
        history.replaceState(null, "", `#${DEFAULT_PAGE}`);
        render(DEFAULT_PAGE);
        return;
      }
      const after = pendingAfter; pendingAfter = null;
      render(name, { after });
    });

    // Klik link internal ke halaman yang sama -> tetap render (scroll ke atas)
    document.addEventListener("click", e => {
      const a = e.target.closest('a[href^="#"]');
      if (a) {
        const name = a.getAttribute("href").slice(1).toLowerCase();
        if (name === "main") return; // skip-link
        if (pageNames.includes(name) && location.hash === `#${name}`) {
          e.preventDefault();
          render(name);
        }
        return;
      }
      const goBtn = e.target.closest("[data-go]");
      if (goBtn) go(goBtn.dataset.go);
    });

    const initial = parseHash();
    if (!initial && location.hash && location.hash !== "#main") history.replaceState(null, "", `#${DEFAULT_PAGE}`);
    render(initial || DEFAULT_PAGE, { scroll: false });
  });

  /* ---------- Header, menu, tombol ke atas ---------- */
  safe("header", () => {
    if (menuBtn) menuBtn.addEventListener("click", () => setMenu(!isMenuOpen()));
    window.addEventListener("resize", () => { if (window.innerWidth > 960 && isMenuOpen()) setMenu(false); });

    const toTop = $("#toTop");
    let ticking = false;
    const onScroll = () => {
      const y = window.scrollY || 0;
      if (header) header.classList.toggle("scrolled", y > 10);
      if (toTop) toTop.classList.toggle("show", y > 600);
      ticking = false;
    };
    window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    onScroll();
    if (toTop) toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));
  });

  /* ---------- Modal events ---------- */
  safe("modal", () => {
    if (!modal) return;
    modal.addEventListener("click", e => {
      if (e.target === modal || e.target.closest("[data-close]")) closeModal();
    });
    // Jebakan fokus sederhana di dalam modal
    modal.addEventListener("keydown", e => {
      if (e.key !== "Tab") return;
      const f = $$("button, a[href], input, select, textarea", modal).filter(el => !el.disabled);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  });

  /* ---------- Shortcut keyboard global ---------- */
  safe("keyboard", () => {
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        if (modal && !modal.hidden) return closeModal();
        if (drawer && !drawer.hidden) return setSearch(false);
        if (isMenuOpen()) return setMenu(false);
      }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "") ||
        (document.activeElement && document.activeElement.isContentEditable);
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setSearch(true);
      }
    });
  });

  /* =========================================================
     PENCARIAN GLOBAL — daftar hasil, bukan lompat buta
     ========================================================= */
  safe("search", () => {
    const form = $("#searchForm");
    const input = $("#globalSearch");
    const list = $("#searchResults");
    if (!form || !input || !list || !searchBtn) return;

    searchBtn.addEventListener("click", () => setSearch(drawer.hidden));

    // Indeks dibangun ulang setiap pencarian agar konten dari API ikut terindeks
    const norm = s => (s || "").replace(/\s+/g, " ").trim();
    let uid = 0;
    const ensureId = el => el.id || (el.id = `sr-${++uid}`);
    function buildIndex() {
    const index = [];
    pages.forEach(page => {
      const name = page.id.replace("page-", "");
      const title = page.dataset.title || name;
      $$(".page-banner, .hero-copy", page).forEach(el =>
        index.push({ page: name, pageTitle: title, label: title, text: norm(el.textContent), target: null }));
      $$("#caseTable tr", page).forEach(tr =>
        index.push({ page: name, pageTitle: title, label: `Kasus ${norm(tr.cells[0] && tr.cells[0].textContent)}`, text: norm(tr.textContent), target: ensureId(tr) }));
      $$(".pub-card:not(.skeleton), .news-card, .service-card, .principle, details, .timeline li, .aside-card, .contact-item, .prose, .info-panel", page).forEach(el => {
        const h = $("h3, b, summary, strong, h2", el);
        index.push({ page: name, pageTitle: title, label: norm(h ? h.textContent : title), text: norm(el.textContent), target: ensureId(el) });
      });
    });
    return index;
    }

    const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    function snippet(text, q) {
      const i = text.toLowerCase().indexOf(q);
      const start = Math.max(0, i - 40);
      return (start > 0 ? "…" : "") + text.slice(start, start + 130) + (start + 130 < text.length ? "…" : "");
    }
    function highlight(el, text, q) {
      const re = new RegExp(`(${escapeRe(q)})`, "ig");
      text.split(re).forEach(part => {
        if (part.toLowerCase() === q) { const m = document.createElement("mark"); m.textContent = part; el.append(m); }
        else el.append(document.createTextNode(part));
      });
    }

    function run() {
      const q = input.value.trim().toLowerCase();
      list.replaceChildren();
      if (!q) return;
      if (q.length < 2) { const li = document.createElement("li"); li.className = "sr-empty"; li.textContent = "Ketik minimal 2 huruf."; list.append(li); return; }
      const seen = new Set();
      const index = buildIndex();
      const hits = index.filter(item => {
        if (!item.text.toLowerCase().includes(q)) return false;
        const key = item.target || item.page + item.label;
        if (seen.has(key)) return false;
        seen.add(key); return true;
      }).slice(0, 8);
      if (!hits.length) {
        const li = document.createElement("li"); li.className = "sr-empty";
        li.textContent = `Tidak ada hasil untuk "${input.value.trim()}".`;
        list.append(li); return;
      }
      hits.forEach(hit => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${hit.page}`;
        a.dataset.target = hit.target || "";
        const b = document.createElement("b"); b.textContent = `${hit.pageTitle} › ${hit.label}`;
        const small = document.createElement("small"); highlight(small, snippet(hit.text, q), q);
        a.append(b, small); li.append(a); list.append(li);
      });
    }

    let debounce;
    input.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(run, 120); });
    form.addEventListener("submit", e => {
      e.preventDefault();
      run();
      const first = $("a", list);
      if (first) first.click();
      else if (!input.value.trim()) notify("Masukkan kata kunci pencarian.");
    });
    list.addEventListener("click", e => {
      const a = e.target.closest("a");
      if (!a) return;
      e.preventDefault();
      const page = a.getAttribute("href").slice(1);
      const targetId = a.dataset.target;
      go(page, () => {
        const el = targetId && document.getElementById(targetId);
        if (!el) return;
        if (el.tagName === "DETAILS") el.open = true;
        el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        el.animate && el.animate(
          [{ boxShadow: "0 0 0 0 rgba(240,185,58,.0)" }, { boxShadow: "0 0 0 4px rgba(240,185,58,.6)" }, { boxShadow: "0 0 0 0 rgba(240,185,58,0)" }],
          { duration: 1400, easing: "ease-out" });
      });
    });
  });


  /* =========================================================
     API CLIENT — timeout + pesan error yang jelas, tidak pernah "menggantung"
     ========================================================= */
  async function api(path, { method = "GET", body, timeout = 15000 } = {}) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
    const opts = { method, headers: { Accept: "application/json" }, credentials: "same-origin", signal: ctrl ? ctrl.signal : undefined };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers["Content-Type"] = "application/json"; }
    let res;
    try {
      res = await fetch(`api${path}`, opts);
    } catch (err) {
      const e = new Error(err && err.name === "AbortError" ? "Server terlalu lama merespons. Coba lagi." : "Tidak dapat terhubung ke server.");
      e.network = true; throw e;
    } finally { if (timer) clearTimeout(timer); }
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok) {
      const e = new Error((data && data.error) || `Permintaan gagal (${res.status}).`);
      e.status = res.status; e.fields = data && data.fields; throw e;
    }
    return data;
  }

  const fmtDate = iso => {
    if (!iso) return "—";
    const d = new Date(String(iso).length === 10 ? `${iso}T00:00:00` : iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });
  };
  const fmtShort = iso => {
    if (!iso) return "—";
    const [y, m, d] = String(iso).slice(0, 10).split("-");
    return d && m && y ? `${d}/${m}/${y}` : String(iso);
  };
  const STATUS_CLASS = {
    "Diterima": "received", "Menunggu Data": "waiting", "Dalam Penelaahan": "reviewing",
    "Selesai Ditinjau": "complete", "Ditolak": "rejected"
  };
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("data-")) node.setAttribute(k, v);
      else node[k] = v;
    }
    children.flat().forEach(c => { if (c != null) node.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return node;
  }
  const pill = status => el("span", { class: `pill ${STATUS_CLASS[status] || ""}`, text: status });
  const svgIcon = id => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
    u.setAttribute("href", `#${id}`); s.append(u); return s;
  };

  /* ---------- Status koneksi server ---------- */
  safe("health", () => {
    api("/health", { timeout: 10000 }).then(h => {
      if (h.db !== "ok") showBanner(h.db === "not_configured"
        ? "Database belum dikonfigurasi di server (DATABASE_URL). Data dinamis belum bisa ditampilkan."
        : "Database sedang tidak dapat dihubungi. Beberapa data mungkin tidak tampil.");
    }).catch(() => showBanner("Server API tidak terhubung. Jalankan proyek dengan `npm run dev` atau deploy ke Vercel."));
  });
  function showBanner(text) {
    if ($("#apiBanner")) return;
    const b = el("div", { class: "api-banner", id: "apiBanner", role: "status", text });
    const main = $("#main");
    if (main) main.prepend(b);
  }

  /* ---------- Statistik beranda + kategori pemantauan ---------- */
  function animateNumber(node, end) {
    if (!isFinite(end) || reduceMotion) { node.textContent = String(end); return; }
    const t0 = performance.now(), dur = 1100;
    const tick = t => {
      const p = Math.min(1, (t - t0) / dur);
      node.textContent = String(Math.round(end * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  safe("stats", () => {
    api("/stats").then(stats => {
      $$("[data-stat]").forEach(n => animateNumber(n, Number(stats[n.dataset.stat]) || 0));
      const bars = $("#categoryBars");
      if (bars) {
        bars.replaceChildren();
        const total = stats.categories.reduce((a, c) => a + c.n, 0);
        if (!total) bars.append(el("p", { class: "muted-note", text: "Belum ada kasus publik." }));
        stats.categories.forEach(c => {
          const pct = Math.round((c.n / total) * 100);
          const bar = el("div", { class: "bar" }, el("i"));
          bar.firstChild.style.setProperty("--w", `${pct}%`);
          bars.append(el("div", { class: "bar-row" }, el("span", { text: c.category }), el("b", { text: `${pct}%` })), bar);
        });
      }
    }).catch(() => {
      $$("[data-stat]").forEach(n => { n.textContent = "–"; });
      const bars = $("#categoryBars");
      if (bars) bars.replaceChildren(el("p", { class: "muted-note", text: "Data kategori belum tersedia." }));
    });
  });

  /* ---------- Berita terbaru (3 publikasi terakhir) ---------- */
  safe("news", () => {
    const grid = $("#newsGrid");
    if (!grid) return;
    const art = ["img-radar", "img-sky", "img-data"];
    const label = { Metodologi: "RADAR / DATA", Edukasi: "OBSERVASI / ILUSTRASI", Panduan: "RESEARCH / ARCHIVE" };
    api("/publications").then(({ items }) => {
      if (!items || !items.length) return; // biarkan konten statis bawaan
      grid.replaceChildren(...items.slice(0, 3).map((p, i) =>
        el("article", { class: "card news-card reveal in" },
          el("div", { class: `news-image ${art[i % 3]}` }, el("span", { text: label[p.type] || p.type.toUpperCase() })),
          el("div", { class: "news-body" },
            el("small", { text: `${p.type.toUpperCase()} • ${fmtDate(p.published_at).toUpperCase()}` }),
            el("h3", { text: p.title }),
            el("p", { text: p.summary }),
            el("button", { class: "text-link", type: "button", "data-slug": p.slug }, "Baca selengkapnya ", svgIcon("i-arrow"))))));
    }).catch(() => { /* konten statis tetap tampil */ });
  });

  /* =========================================================
     DATABASE KASUS (server-side filter + paginasi)
     ========================================================= */
  safe("cases", () => {
    const tbody = $("#caseTable");
    const q = $("#caseSearch"), status = $("#statusFilter"), type = $("#typeFilter");
    if (!tbody || !q || !status || !type) return;
    const empty = $("#emptyCases"), count = $("#caseCount"), pager = $("#casePager");
    let page = 1, reqId = 0, loadedOnce = false;

    function message(text) {
      tbody.replaceChildren(el("tr", { class: "loading-row" }, el("td", { colSpan: 6, text })));
    }
    async function load() {
      const id = ++reqId;
      const params = new URLSearchParams({ page: String(page), limit: "10" });
      if (q.value.trim()) params.set("q", q.value.trim());
      if (status.value) params.set("status", status.value);
      if (type.value) params.set("category", type.value);
      if (!loadedOnce) message("Memuat data kasus…");
      tbody.setAttribute("aria-busy", "true");
      try {
        const data = await api(`/cases?${params}`);
        if (id !== reqId) return; // respons lama diabaikan
        loadedOnce = true;
        tbody.replaceChildren(...data.items.map(c => el("tr", {},
          el("td", { class: "mono", "data-label": "ID", text: c.code }),
          el("td", { "data-label": "Tanggal", text: fmtShort(c.observed_date) }),
          el("td", { "data-label": "Wilayah", text: c.region }),
          el("td", { "data-label": "Kategori", text: c.category }),
          el("td", { "data-label": "Status" }, pill(c.status)),
          el("td", {}, el("button", { class: "btn btn-ghost btn-xs", type: "button", "data-case": c.code, text: "Lihat" })))));
        if (empty) empty.hidden = data.items.length !== 0;
        if (count) count.textContent = data.total
          ? `Menampilkan ${(data.page - 1) * data.limit + 1}–${(data.page - 1) * data.limit + data.items.length} dari ${data.total} kasus`
          : "Tidak ada kasus";
        renderPager(data.page, data.pages);
      } catch (err) {
        if (id !== reqId) return;
        message(err.message + " ");
        const retry = el("button", { class: "btn btn-ghost btn-xs", type: "button", text: "Coba lagi" });
        retry.addEventListener("click", load);
        tbody.querySelector("td").append(retry);
        if (count) count.textContent = "Gagal memuat";
        if (pager) pager.replaceChildren();
      } finally {
        if (id === reqId) tbody.removeAttribute("aria-busy");
      }
    }
    function renderPager(cur, pages) {
      if (!pager) return;
      pager.replaceChildren();
      if (pages <= 1) return;
      const mk = (label, p, opts = {}) => {
        const b = el("button", { type: "button", text: label, disabled: !!opts.disabled, class: opts.active ? "active" : "" });
        if (opts.aria) b.setAttribute("aria-label", opts.aria);
        b.addEventListener("click", () => { page = p; load(); tbody.closest(".section").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" }); });
        return b;
      };
      pager.append(mk("‹", cur - 1, { disabled: cur === 1, aria: "Halaman sebelumnya" }));
      const from = Math.max(1, Math.min(cur - 2, pages - 4)), to = Math.min(pages, from + 4);
      for (let p = from; p <= to; p++) pager.append(mk(String(p), p, { active: p === cur }));
      pager.append(mk("›", cur + 1, { disabled: cur === pages, aria: "Halaman berikutnya" }));
    }

    let debounce;
    q.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(() => { page = 1; load(); }, 280); });
    status.addEventListener("change", () => { page = 1; load(); });
    type.addEventListener("change", () => { page = 1; load(); });
    const reset = $("#resetFilters");
    if (reset) reset.addEventListener("click", () => { q.value = ""; status.value = ""; type.value = ""; page = 1; load(); q.focus(); });

    // Muat saat halaman Database pertama kali dibuka (hemat request)
    const pageEl = $("#page-database");
    const maybeLoad = () => { if (pageEl && !pageEl.hidden && !loadedOnce) load(); };
    window.addEventListener("hashchange", () => setTimeout(maybeLoad, 0));
    maybeLoad();

    tbody.addEventListener("click", async e => {
      const btn = e.target.closest("[data-case]");
      if (!btn) return;
      btn.disabled = true;
      try {
        const c = await api(`/cases/${encodeURIComponent(btn.dataset.case)}`);
        openModal(`Detail ${c.code}`, body => {
          body.append(dl([
            ["Tanggal", `${fmtDate(c.observed_date)}${c.observed_time ? " • " + c.observed_time.slice(0, 5) + " WIB" : ""}`],
            ["Wilayah", [c.region, c.location].filter(Boolean).join(" — ")],
            ["Kategori", c.category], ["Durasi", c.duration], ["Status", c.status],
            ["Diperbarui", fmtDate(c.updated_at)]
          ]));
          if (c.public_summary) body.append(para(c.public_summary));
          if (c.attachments && c.attachments.length) {
            body.append(el("div", { class: "gallery" }, c.attachments.map(a =>
              el("a", { href: a.url, target: "_blank", rel: "noopener" }, el("img", { src: a.url, alt: a.filename, loading: "lazy" })))));
          }
          body.append(para("Identitas pelapor tidak ditampilkan ke publik.", "muted"));
        });
      } catch (err) {
        notify(err.message);
      } finally { btn.disabled = false; }
    });
  });

  /* =========================================================
     PUBLIKASI (dari API) + modal artikel
     ========================================================= */
  async function openArticle(slug) {
    try {
      const p = await api(`/publications/${encodeURIComponent(slug)}`);
      openModal(p.title, body => {
        body.closest(".modal-card").classList.add("wide");
        body.append(
          el("div", { class: "article-meta" }, el("span", { class: "pub-tag " + `t-${p.type.toLowerCase()}`, text: p.type.toUpperCase() }), el("span", { text: fmtDate(p.published_at) })),
          el("p", { class: "article-body", text: p.body }));
      });
    } catch (err) { notify(err.message); }
  }
  safe("articles", () => {
    document.addEventListener("click", e => {
      const btn = e.target.closest("[data-slug], [data-article]");
      if (!btn) return;
      if (btn.dataset.slug) return openArticle(btn.dataset.slug);
      // Konten statis cadangan (bila API belum tersambung)
      openModal(btn.dataset.article, "Artikel lengkap tersedia setelah server API dan database terhubung.");
    });
  });

  safe("publications", () => {
    const q = $("#publicationSearch");
    const seg = $("#publicationType");
    const grid = $("#publicationGrid");
    const empty = $("#emptyPublications");
    if (!q || !seg || !grid) return;
    let type = "", reqId = 0;
    async function load() {
      const id = ++reqId;
      const params = new URLSearchParams();
      if (q.value.trim()) params.set("q", q.value.trim());
      if (type) params.set("type", type);
      grid.setAttribute("aria-busy", "true");
      try {
        const { items } = await api(`/publications?${params}`);
        if (id !== reqId) return;
        grid.replaceChildren(...items.map(p => el("article", { class: "card pub-card reveal in", "data-type": p.type },
          el("span", { class: `pub-tag t-${p.type.toLowerCase()}`, text: p.type.toUpperCase() }),
          el("h3", { text: p.title }),
          el("p", { text: p.summary }),
          el("button", { class: "text-link", type: "button", "data-slug": p.slug }, "Baca artikel ", svgIcon("i-arrow")))));
        if (empty) { empty.hidden = items.length !== 0; empty.textContent = "Tidak ada publikasi yang cocok."; }
      } catch (err) {
        if (id !== reqId) return;
        grid.replaceChildren();
        if (empty) { empty.hidden = false; empty.textContent = err.message; }
      } finally { grid.removeAttribute("aria-busy"); }
    }
    let debounce;
    q.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(load, 280); });
    seg.addEventListener("click", e => {
      const b = e.target.closest("button[data-value]");
      if (!b) return;
      type = b.dataset.value;
      $$("button", seg).forEach(x => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
      load();
    });
    load();
  });
  /* =========================================================
     VALIDASI FORM (pesan error per kolom)
     ========================================================= */
  function wrapperOf(field) { return field.closest("label") || field.parentElement; }
  function validateField(field) {
    let valid = field.checkValidity();
    if (valid && field.dataset.extra === "notFuture" && field.value) {
      valid = field.value <= todayISO();
    }
    const w = wrapperOf(field);
    if (w) w.classList.toggle("invalid", !valid);
    field.setAttribute("aria-invalid", String(!valid));
    return valid;
  }
  function validateForm(form) {
    const fields = $$("input, select, textarea", form).filter(f => f.type !== "file" && !f.disabled && f.name);
    let firstBad = null;
    fields.forEach(f => {
      if (f.value.trim && f.type !== "checkbox" && f.value !== f.value.trim() && f.value.trim() === "") f.value = "";
      if (!validateField(f) && !firstBad) firstBad = f;
    });
    if (firstBad) {
      firstBad.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      try { firstBad.focus({ preventScroll: true }); } catch (_) { firstBad.focus(); }
    }
    return !firstBad;
  }
  function liveValidation(form) {
    form.addEventListener("input", e => { const w = wrapperOf(e.target); if (w && w.classList.contains("invalid")) validateField(e.target); });
    form.addEventListener("change", e => { const w = wrapperOf(e.target); if (w && w.classList.contains("invalid")) validateField(e.target); });
    form.addEventListener("reset", () => setTimeout(() => {
      $$(".invalid", form).forEach(el => el.classList.remove("invalid"));
      $$("[aria-invalid]", form).forEach(el => el.removeAttribute("aria-invalid"));
    }, 0));
  }
  function todayISO() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function setMessage(el, text, kind) {
    if (!el) return;
    el.textContent = text;
    el.className = `form-message ${kind || ""}`;
  }


  /** Tampilkan pesan error dari server di kolom yang sesuai. */
  function showServerFieldErrors(form, fields) {
    if (!fields) return;
    let first = null;
    Object.entries(fields).forEach(([name, msg]) => {
      const field = form.elements[name];
      if (!field || !field.closest) return;
      const w = wrapperOf(field);
      if (!w) return;
      w.classList.add("invalid");
      const err = $(".err", w);
      if (err) err.textContent = msg;
      if (!first) first = field;
    });
    if (first) { first.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" }); first.focus({ preventScroll: true }); }
  }

  /* =========================================================
     FORM PELAPORAN → POST /api/reports (multipart + foto)
     ========================================================= */
  const MY_KEY = "bapfutMyReports";
  const getMine = () => { const d = store.get(MY_KEY, []); return Array.isArray(d) ? d.filter(x => x && x.code) : []; };

  function renderMyReports() {
    const list = $("#myReports"), clear = $("#clearReports");
    if (!list) return;
    const mine = getMine().slice().reverse();
    list.replaceChildren();
    if (!mine.length) {
      list.append(el("li", { class: "muted", text: "Belum ada laporan dari perangkat ini." }));
      if (clear) clear.hidden = true;
      return;
    }
    mine.slice(0, 10).forEach(r => list.append(el("li", {},
      el("button", { type: "button", "data-track": r.code, "data-email": r.email },
        el("b", { text: r.code }), el("span", { text: `${r.region || "—"} • dikirim ${fmtShort(r.sentAt)}` })))));
    if (clear) clear.hidden = false;
  }

  const MAX_FILES = 3, MAX_TOTAL = 4 * 1024 * 1024;
  const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif"];

  safe("report-form", () => {
    const form = $("#uapReportForm");
    if (!form) return;
    liveValidation(form);

    const date = $("#obsDate");
    if (date) { date.max = todayISO(); date.dataset.extra = "notFuture"; }

    const desc = $("textarea[name=description]", form), counter = $("#descCounter");
    const updateCounter = () => { if (desc && counter) counter.textContent = `${desc.value.length} / ${desc.maxLength > 0 ? desc.maxLength : 2000}`; };
    if (desc) desc.addEventListener("input", updateCounter);

    const steps = $$(".stepper li", form);
    const sets = $$("fieldset", form);
    form.addEventListener("focusin", e => {
      const i = sets.indexOf(e.target.closest("fieldset"));
      if (i >= 0) steps.forEach((s, n) => s.classList.toggle("on", n <= i));
    });

    // File: validasi di browser sebelum dikirim
    const fileInput = $("#evidenceInput"), fileList = $("#fileList"), box = $("#uploadBox");
    let chosen = [];
    function showFiles() {
      if (!fileList) return;
      fileList.replaceChildren();
      if (!chosen.length) { fileList.append(el("li", { class: "muted", text: "Belum ada foto dipilih." })); return; }
      chosen.forEach(f => {
        const kb = f.size / 1024;
        fileList.append(el("li", { text: `${f.name} (${kb > 1024 ? (kb / 1024).toFixed(1) + " MB" : Math.max(1, Math.round(kb)) + " KB"})` }));
      });
    }
    function pickFiles() {
      const files = Array.from((fileInput && fileInput.files) || []);
      const bad = files.filter(f => !ALLOWED.includes(f.type));
      let ok = files.filter(f => ALLOWED.includes(f.type));
      if (bad.length) notify(`${bad.length} file dilewati: hanya foto JPG, PNG, WEBP, atau GIF.`);
      if (ok.length > MAX_FILES) { notify(`Maksimal ${MAX_FILES} foto. Hanya ${MAX_FILES} pertama yang dipakai.`); ok = ok.slice(0, MAX_FILES); }
      let total = 0;
      chosen = ok.filter(f => (total += f.size) <= MAX_TOTAL);
      if (chosen.length < ok.length) notify("Total ukuran foto maksimal 4 MB. Sebagian foto dilewati.");
      showFiles();
    }
    if (fileInput) fileInput.addEventListener("change", pickFiles);
    if (box) {
      ["dragenter", "dragover"].forEach(ev => box.addEventListener(ev, () => box.classList.add("drag")));
      ["dragleave", "drop"].forEach(ev => box.addEventListener(ev, () => box.classList.remove("drag")));
    }

    form.addEventListener("reset", () => setTimeout(() => {
      chosen = []; showFiles(); updateCounter();
      steps.forEach((s, n) => s.classList.toggle("on", n === 0));
    }, 0));

    const submitBtn = $("#reportSubmit");
    let busy = false;
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (busy) return;
      const msg = $("#reportMessage");
      setMessage(msg, "", "");
      if (!validateForm(form)) { setMessage(msg, "Periksa kembali kolom yang ditandai merah.", "bad"); return; }

      const fd = new FormData();
      Array.from(form.elements).forEach(f => {
        if (!f.name || f.type === "file" || f.disabled) return;
        if (f.type === "checkbox") { if (f.checked) fd.append(f.name, "on"); return; }
        fd.append(f.name, f.value);
      });
      chosen.forEach(f => fd.append("evidence", f, f.name));

      busy = true;
      const label = submitBtn ? submitBtn.innerHTML : "";
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = chosen.length ? "Mengunggah…" : "Mengirim…"; }
      try {
        const res = await api("/reports", { method: "POST", body: fd, timeout: 45000 });
        const region = form.elements.region.value.trim();
        const email = form.elements.email.value.trim();
        const mine = getMine(); mine.push({ code: res.code, email, region, sentAt: new Date().toISOString() });
        store.set(MY_KEY, mine.slice(-20));
        form.reset();
        setTimeout(() => setMessage(msg, `${res.message} Status saat ini: ${res.status}.`, "ok"), 10);
        renderMyReports();
        notify(`Laporan ${res.code} terkirim.`);
      } catch (err) {
        setMessage(msg, err.message, "bad");
        showServerFieldErrors(form, err.fields);
      } finally {
        busy = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = label; }
      }
    });
  });

  /* ---------- Cek status laporan ---------- */
  const TRACK_ORDER = ["Diterima", "Menunggu Data", "Dalam Penelaahan", "Selesai Ditinjau"];
  async function trackReport(code, email) {
    const out = $("#trackResult");
    if (!out) return;
    out.replaceChildren(el("span", { class: "muted", text: "Memeriksa…" }));
    try {
      const r = await api("/reports/track", { method: "POST", body: { code, email } });
      const idx = TRACK_ORDER.indexOf(r.status);
      out.replaceChildren(...[
        el("div", {}, el("b", { class: "mono", text: r.code }), " ", pill(r.status)),
        r.status === "Ditolak" ? null : el("div", { class: "track-steps" }, TRACK_ORDER.map((_, i) => el("i", { class: i <= idx ? "on" : "" }))),
        el("div", { class: "muted", text: `${r.category} • ${r.region} • diamati ${fmtShort(r.observed_date)}` }),
        el("div", { class: "muted", text: `Diperbarui ${fmtDate(r.updated_at)}${r.is_public ? " • tampil di Database UAP" : ""}` }),
        r.public_summary ? el("p", { text: r.public_summary, style: "margin:8px 0 0" }) : null].filter(Boolean));
    } catch (err) {
      out.replaceChildren(el("span", { class: "bad", text: err.message }));
    }
  }
  safe("track", () => {
    const form = $("#trackForm");
    if (!form) return;
    form.addEventListener("submit", e => {
      e.preventDefault();
      const code = form.elements.code.value.trim().toUpperCase();
      const email = form.elements.email.value.trim();
      if (!/^UAP-\d{2}-\d{4,}$/.test(code)) return notify("Format kode: UAP-26-0001");
      if (!email) return notify("Masukkan email yang dipakai saat melapor.");
      trackReport(code, email);
    });
  });

  safe("my-reports", () => {
    renderMyReports();
    const list = $("#myReports");
    if (list) list.addEventListener("click", e => {
      const btn = e.target.closest("[data-track]");
      if (!btn) return;
      const form = $("#trackForm");
      if (form) { form.elements.code.value = btn.dataset.track; form.elements.email.value = btn.dataset.email || ""; }
      trackReport(btn.dataset.track, btn.dataset.email || "");
    });
    const clear = $("#clearReports");
    if (clear) clear.addEventListener("click", () => {
      if (!window.confirm("Hapus daftar kode laporan dari perangkat ini? Laporan di server tidak terhapus.")) return;
      store.remove(MY_KEY);
      renderMyReports();
    });
  });

  /* ---------- Form kontak → POST /api/contact ---------- */
  safe("contact-form", () => {
    const form = $("#contactForm");
    if (!form) return;
    liveValidation(form);
    let busy = false;
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (busy) return;
      const msg = $("#contactMessage");
      setMessage(msg, "", "");
      if (!validateForm(form)) { setMessage(msg, "Lengkapi kolom yang ditandai merah.", "bad"); return; }
      const btn = $("button[type=submit]", form);
      const label = btn ? btn.innerHTML : "";
      busy = true;
      if (btn) { btn.disabled = true; btn.textContent = "Mengirim…"; }
      try {
        const body = {};
        ["name", "email", "subject", "message", "website"].forEach(k => { if (form.elements[k]) body[k] = form.elements[k].value; });
        const res = await api("/contact", { method: "POST", body });
        form.reset();
        setTimeout(() => setMessage(msg, res.message, "ok"), 10);
      } catch (err) {
        setMessage(msg, err.message, "bad");
        showServerFieldErrors(form, err.fields);
      } finally {
        busy = false;
        if (btn) { btn.disabled = false; btn.innerHTML = label; }
      }
    });
    form.addEventListener("reset", () => setTimeout(() => setMessage($("#contactMessage"), "", ""), 0));
  });
  /* =========================================================
     SLIDESHOW HERO (jumlah slide fleksibel)
     ========================================================= */
  safe("slideshow", () => {
    const stage = $(".hero-slideshow");
    if (!stage) return;
    const frames = $$(".slide-frame", stage);
    if (!frames.length) return;
    const dotsWrap = $(".slide-dots", stage);
    const counter = $("#slideCounter"), caption = $("#slideCaption");
    const bar = $(".slide-progress i", stage);
    const DURATION = 7000;
    const total = String(frames.length).padStart(2, "0");
    let current = 0, timer = null, paused = false;

    frames.forEach(f => {
      const img = $("img", f);
      if (img) img.addEventListener("error", () => f.classList.add("broken"), { once: true });
    });

    const dots = frames.map((_, i) => {
      const d = document.createElement("button");
      d.type = "button"; d.className = "slide-dot"; d.setAttribute("role", "tab");
      d.setAttribute("aria-label", `Tampilkan gambar ${i + 1}`);
      d.addEventListener("click", () => { show(i); restart(); });
      if (dotsWrap) dotsWrap.append(d);
      return d;
    });

    function show(i) {
      current = (i + frames.length) % frames.length;
      frames.forEach((f, n) => { f.classList.toggle("active", n === current); f.setAttribute("aria-hidden", String(n !== current)); });
      dots.forEach((d, n) => { d.classList.toggle("active", n === current); d.setAttribute("aria-selected", String(n === current)); });
      if (counter) counter.textContent = `${String(current + 1).padStart(2, "0")} / ${total}`;
      if (caption) caption.textContent = frames[current].dataset.caption || "";
    }
    function animateBar() {
      if (!bar) return;
      bar.classList.remove("run"); void bar.offsetWidth; // reset animasi
      bar.style.setProperty("--dur", DURATION + "ms");
      bar.classList.add("run");
    }
    function stop() { clearInterval(timer); timer = null; }
    function restart() {
      stop();
      if (frames.length < 2 || paused || document.hidden) return;
      animateBar();
      timer = setInterval(() => { show(current + 1); animateBar(); }, DURATION);
    }
    function pause(v) { paused = v; stage.classList.toggle("paused", v); if (v) stop(); else restart(); }

    const prev = $(".slide-prev", stage), next = $(".slide-next", stage);
    if (prev) prev.addEventListener("click", () => { show(current - 1); restart(); });
    if (next) next.addEventListener("click", () => { show(current + 1); restart(); });
    stage.addEventListener("mouseenter", () => pause(true));
    stage.addEventListener("mouseleave", () => pause(false));
    stage.addEventListener("focusin", () => pause(true));
    stage.addEventListener("focusout", e => { if (!stage.contains(e.relatedTarget)) pause(false); });
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : restart()));

    // Geser (swipe) di layar sentuh
    let sx = null;
    stage.addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener("touchend", e => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 40) { show(current + (dx < 0 ? 1 : -1)); restart(); }
    }, { passive: true });

    show(0);
    if (!reduceMotion) restart();
  });

  /* =========================================================
     ANIMASI MASUK & ANGKA STATISTIK
     ========================================================= */
  let revealObserver = null;
  safe("reveal-setup", () => {
    $$(".card, .section-head, .page-banner, .stats-band, .cta-band, .timeline li").forEach(el => {
      if (!el.closest(".modal") && !el.closest(".search-drawer")) el.classList.add("reveal");
    });
    if (!("IntersectionObserver" in window) || reduceMotion) {
      $$(".reveal").forEach(el => el.classList.add("in"));
      return;
    }
    revealObserver = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        en.target.classList.add("in");
        revealObserver.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
  });
  function observeReveal(page) {
    const items = $$(".reveal:not(.in)", page);
    if (!revealObserver) { items.forEach(el => el.classList.add("in")); return; }
    items.forEach((el, i) => { el.style.transitionDelay = `${Math.min(i % 4, 3) * 60}ms`; revealObserver.observe(el); });
    // Pengaman: jangan pernah ada konten yang tertinggal tak terlihat
    setTimeout(() => $$(".reveal:not(.in)", page).forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight) el.classList.add("in");
    }), 1200);
  }
  // Render awal terjadi sebelum observer siap -> amati ulang halaman aktif
  safe("reveal-initial", () => { const active = pages.find(p => !p.hidden); if (active) observeReveal(active); });

  safe("year", () => { const y = $("#year"); if (y) y.textContent = new Date().getFullYear(); });
})();
