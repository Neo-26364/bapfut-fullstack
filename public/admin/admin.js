/* =========================================================
   BAPFUT — Dashboard Admin
   Login (cookie httpOnly), ringkasan, CRUD kasus/publikasi, pesan.
   ========================================================= */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- API ---------- */
  async function api(path, { method = "GET", body, timeout = 20000 } = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    const headers = { Accept: "application/json", "X-Requested-With": "fetch" };
    const opts = { method, headers, credentials: "same-origin", signal: ctrl.signal };
    if (body !== undefined) { headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(`/api${path}`, opts); }
    catch (e) { throw new Error(e.name === "AbortError" ? "Server terlalu lama merespons." : "Tidak dapat terhubung ke server."); }
    finally { clearTimeout(t); }
    let data = null;
    try { data = await res.json(); } catch (_) { /* bukan JSON */ }
    if (res.status === 401 && !path.startsWith("/auth/")) { showLogin("Sesi Anda berakhir. Silakan login kembali."); throw new Error("Sesi berakhir."); }
    if (!res.ok) { const e = new Error((data && data.error) || `Gagal (${res.status})`); e.fields = data && data.fields; throw e; }
    return data;
  }

  /* ---------- Util ---------- */
  function h(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("data-") || k.startsWith("aria-")) n.setAttribute(k, v);
      else n[k] = v;
    }
    kids.flat().forEach(c => c != null && n.append(c.nodeType ? c : document.createTextNode(String(c))));
    return n;
  }
  const toastEl = $("#toast"); let toastT;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("show"), 3200);
  }
  const fmtDate = iso => {
    if (!iso) return "—";
    const d = new Date(String(iso).length === 10 ? `${iso}T00:00:00` : iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  };
  const fmtDateTime = iso => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };
  const STATUS_CLASS = { "Diterima": "received", "Menunggu Data": "waiting", "Dalam Penelaahan": "reviewing", "Selesai Ditinjau": "complete", "Ditolak": "rejected" };
  const STATUS_COLOR = { "Diterima": "#c7a2ff", "Menunggu Data": "#f5a524", "Dalam Penelaahan": "#7cc4ff", "Selesai Ditinjau": "#3ecf8e", "Ditolak": "#ff6b72" };
  const pill = s => h("span", { class: `pill ${STATUS_CLASS[s] || ""}`, text: s });
  const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  function emptyRow(tbody, cols, text) { tbody.replaceChildren(h("tr", {}, h("td", { class: "adm-td py-10 text-center text-mist", colSpan: cols, text }))); }
  function renderPager(box, cur, pages, onGo) {
    box.replaceChildren();
    if (pages <= 1) return;
    const mk = (label, p, dis, act) => { const b = h("button", { type: "button", text: label, disabled: dis, class: act ? "active" : "" }); b.onclick = () => onGo(p); return b; };
    box.append(mk("‹", cur - 1, cur === 1));
    const from = Math.max(1, Math.min(cur - 2, pages - 4)), to = Math.min(pages, from + 4);
    for (let p = from; p <= to; p++) box.append(mk(String(p), p, false, p === cur));
    box.append(mk("›", cur + 1, cur === pages));
  }
  function setBusy(btn, busy, text) {
    if (!btn) return;
    if (busy) { btn.dataset.label = btn.textContent; btn.textContent = text || "Menyimpan…"; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }
  function formError(el, err) {
    el.textContent = err.fields ? `${err.message} ${Object.values(err.fields).join(" ")}` : err.message;
  }

  /* =========================================================
     AUTH
     ========================================================= */
  const loginView = $("#loginView"), appView = $("#appView");
  function showLogin(msg) {
    appView.hidden = true; loginView.hidden = false;
    $("#loginError").textContent = msg || "";
    closeDrawer(); closePub();
    setTimeout(() => $("#loginForm").elements.email.focus(), 30);
  }
  function showApp(admin) {
    loginView.hidden = true; appView.hidden = false;
    $("#adminName").textContent = `${admin.name} (${admin.email})`;
    go(location.hash.replace("#", "") || "summary");
  }
  $("#togglePw").addEventListener("click", e => {
    const pw = $("#loginForm").elements.password;
    pw.type = pw.type === "password" ? "text" : "password";
    e.currentTarget.textContent = pw.type === "password" ? "Lihat" : "Sembunyi";
  });
  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.currentTarget, btn = $("button[type=submit]", f);
    const email = f.elements.email.value.trim(), password = f.elements.password.value;
    if (!email || !password) { $("#loginError").textContent = "Isi email dan kata sandi."; return; }
    setBusy(btn, true, "Memeriksa…");
    try {
      const { admin } = await api("/auth/login", { method: "POST", body: { email, password } });
      f.reset(); showApp(admin);
    } catch (err) { $("#loginError").textContent = err.message; }
    finally { setBusy(btn, false); }
  });
  $("#logoutBtn").addEventListener("click", async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch (_) {}
    showLogin("Anda telah keluar.");
  });

  /* =========================================================
     NAVIGASI PANEL
     ========================================================= */
  const VIEWS = {
    summary: { title: "Ringkasan", kicker: "DASHBOARD", load: loadSummary },
    cases: { title: "Laporan & Kasus", kicker: "MANAJEMEN DATA", load: () => loadCases() },
    publications: { title: "Publikasi", kicker: "KONTEN", load: loadPubs },
    messages: { title: "Pesan Masuk", kicker: "KOMUNIKASI", load: () => loadMsgs() }
  };
  let current = "summary";
  function go(view) {
    if (!VIEWS[view]) view = "summary";
    current = view;
    history.replaceState(null, "", `#${view}`);
    $$("[data-panel]").forEach(p => { p.hidden = p.dataset.panel !== view; });
    $$(".adm-nav").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    $("#viewTitle").textContent = VIEWS[view].title;
    $("#viewKicker").textContent = VIEWS[view].kicker;
    document.title = `${VIEWS[view].title} | Admin BAPFUT`;
    setSidebar(false);
    VIEWS[view].load();
  }
  $$(".adm-nav").forEach(b => b.addEventListener("click", () => go(b.dataset.view)));
  document.addEventListener("click", e => { const g = e.target.closest("[data-goto]"); if (g) go(g.dataset.goto); });
  $("#refreshBtn").addEventListener("click", () => VIEWS[current].load());

  const sidebar = $("#sidebar"), backdrop = $("#sidebarBackdrop");
  function setSidebar(open) { sidebar.classList.toggle("-translate-x-full", !open); backdrop.hidden = !open; }
  $("#sidebarToggle").addEventListener("click", () => setSidebar(true));
  backdrop.addEventListener("click", () => setSidebar(false));

  function setBadge(id, n) { const b = $(id); b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n); }

  /* =========================================================
     RINGKASAN
     ========================================================= */
  async function loadSummary() {
    const cards = $("#sumCards");
    if (!cards.children.length) cards.append(...Array.from({ length: 4 }, () => h("div", { class: "adm-card skeleton !min-h-28" })));
    try {
      const s = await api("/admin/summary");
      setBadge("#badgeNew", s.new_cases); setBadge("#badgeMsg", s.unread_messages);
      const card = (label, value, note, accent, goto) => h("button", { type: "button", class: "adm-card p-5 text-left transition hover:border-gold/50", "data-goto": goto },
        h("p", { class: "font-mono text-[11px] tracking-widest text-mist-2", text: label }),
        h("p", { class: `mt-1 font-display text-4xl font-semibold ${accent}`, text: value }),
        h("p", { class: "mt-1 text-xs text-mist", text: note }));
      cards.replaceChildren(
        card("TOTAL KASUS", s.cases, `${s.public_cases} tampil publik`, "", "cases"),
        card("LAPORAN BARU", s.new_cases, "Status: Diterima", s.new_cases ? "text-gold" : "", "cases"),
        card("PUBLIKASI", s.publications, "Artikel di database", "", "publications"),
        card("PESAN BELUM DIBACA", s.unread_messages, `${s.attachments} foto bukti tersimpan`, s.unread_messages ? "text-signal-2" : "", "messages"));

      const max = Math.max(1, ...s.per_day.map(d => d.n));
      $("#chart").replaceChildren(...s.per_day.map(d => {
        const bar = h("div", { class: "group relative flex-1 rounded-t-md bg-gradient-to-t from-gold/40 to-gold transition hover:to-gold-2", title: `${fmtDate(d.day)}: ${d.n} laporan` });
        bar.style.height = `${Math.max(3, (d.n / max) * 100)}%`;
        if (!d.n) bar.className = "flex-1 rounded-t-md bg-white/10";
        bar.append(h("span", { class: "absolute -top-5 left-1/2 hidden -translate-x-1/2 font-mono text-[10px] text-gold-2 group-hover:block", text: d.n }));
        return bar;
      }));
      $("#chartLabels").replaceChildren(...s.per_day.map((d, i) => h("span", { class: "flex-1 text-center", text: i % 2 ? "" : d.day.slice(8) })));
      $("#chartTotal").textContent = `${s.per_day.reduce((a, d) => a + d.n, 0)} laporan`;

      const total = Math.max(1, s.cases);
      const order = ["Diterima", "Menunggu Data", "Dalam Penelaahan", "Selesai Ditinjau", "Ditolak"];
      const map = Object.fromEntries(s.by_status.map(x => [x.status, x.n]));
      $("#statusList").replaceChildren(...order.map(st => {
        const n = map[st] || 0;
        const fill = h("i", { class: "block h-full rounded-full" });
        fill.style.width = `${(n / total) * 100}%`; fill.style.background = STATUS_COLOR[st];
        return h("div", {},
          h("div", { class: "mb-1 flex justify-between text-sm" }, h("span", { class: "text-mist", text: st }), h("b", { class: "font-mono", text: n })),
          h("div", { class: "h-2 overflow-hidden rounded-full bg-white/10" }, fill));
      }));

      const rb = $("#recentBody");
      if (!s.recent.length) emptyRow(rb, 5, "Belum ada laporan.");
      else rb.replaceChildren(...s.recent.map(c => {
        const tr = h("tr", { class: "cursor-pointer hover:bg-white/[0.03]" },
          h("td", { class: "adm-td whitespace-nowrap font-mono text-xs", text: c.code }),
          h("td", { class: "adm-td", text: c.reporter_name }),
          h("td", { class: "adm-td text-mist", text: `${c.region} • ${c.category}` }),
          h("td", { class: "adm-td" }, pill(c.status)),
          h("td", { class: "adm-td text-right font-mono text-xs text-mist-2", text: fmtDateTime(c.created_at) }));
        tr.onclick = () => openCaseByCode(c.code);
        return tr;
      }));
    } catch (err) { if (err.message !== "Sesi berakhir.") toast(err.message); }
  }

  /* =========================================================
     KASUS
     ========================================================= */
  const cs = { page: 1 };
  async function loadCases(page = cs.page) {
    cs.page = page;
    const body = $("#caseBody");
    const p = new URLSearchParams({ page: String(page), limit: "15", sort: $("#cSort").value });
    if ($("#cq").value.trim()) p.set("q", $("#cq").value.trim());
    if ($("#cStatus").value) p.set("status", $("#cStatus").value);
    if ($("#cCat").value) p.set("category", $("#cCat").value);
    if ($("#cVis").value) p.set("visibility", $("#cVis").value);
    if (!body.children.length) emptyRow(body, 8, "Memuat…");
    try {
      const d = await api(`/admin/cases?${p}`);
      if (!d.items.length) emptyRow(body, 8, "Tidak ada kasus yang cocok.");
      else body.replaceChildren(...d.items.map(c => {
        const pub = h("input", { type: "checkbox", checked: c.is_public, class: "h-4 w-4 cursor-pointer accent-[#f0b93a]", "aria-label": `Tampilkan ${c.code} ke publik` });
        pub.addEventListener("click", e => e.stopPropagation());
        pub.addEventListener("change", async () => {
          try { await api(`/admin/cases/${c.id}`, { method: "PATCH", body: { is_public: pub.checked } }); toast(pub.checked ? `${c.code} tampil di publik.` : `${c.code} disembunyikan.`); }
          catch (err) { pub.checked = !pub.checked; toast(err.message); }
        });
        const tr = h("tr", { class: "cursor-pointer transition hover:bg-white/[0.03]" },
          h("td", { class: "adm-td whitespace-nowrap font-mono text-xs" }, c.code, c.status === "Diterima" ? h("span", { class: "ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] text-gold", text: "BARU" }) : null),
          h("td", { class: "adm-td" }, h("div", { class: "font-medium", text: c.reporter_name }), h("div", { class: "text-xs text-mist-2", text: c.reporter_email })),
          h("td", { class: "adm-td" }, h("div", { text: fmtDate(c.observed_date) }), h("div", { class: "text-xs text-mist-2", text: c.region })),
          h("td", { class: "adm-td text-mist", text: c.category }),
          h("td", { class: "adm-td" }, pill(c.status)),
          h("td", { class: "adm-td" }, pub),
          h("td", { class: "adm-td font-mono text-xs text-mist", text: c.attachments || "—" }),
          h("td", { class: "adm-td text-right" }, h("span", { class: "text-gold text-xs font-semibold", text: "Kelola →" })));
        tr.onclick = () => openCase(c.id);
        return tr;
      }));
      $("#caseInfo").textContent = `${d.total} kasus • halaman ${d.page}/${d.pages}`;
      renderPager($("#casePager"), d.page, d.pages, loadCases);
    } catch (err) { if (err.message !== "Sesi berakhir.") emptyRow(body, 8, err.message); }
  }
  $("#cq").addEventListener("input", debounce(() => loadCases(1)));
  ["#cStatus", "#cCat", "#cVis", "#cSort"].forEach(s => $(s).addEventListener("change", () => loadCases(1)));

  /* ---------- Drawer kasus ---------- */
  const drawer = $("#caseDrawer"), caseForm = $("#caseForm");
  let editingId = null;
  function openDrawer() { drawer.hidden = false; document.body.style.overflow = "hidden"; }
  function closeDrawer() { drawer.hidden = true; document.body.style.overflow = ""; editingId = null; }
  drawer.addEventListener("click", e => { if (e.target.closest("[data-close-drawer]")) closeDrawer(); });

  async function openCaseByCode(code) {
    try {
      const d = await api(`/admin/cases?q=${encodeURIComponent(code)}&limit=1`);
      if (d.items[0]) openCase(d.items[0].id);
    } catch (err) { toast(err.message); }
  }
  async function openCase(id) {
    $("#caseFormError").textContent = "";
    try {
      const c = await api(`/admin/cases/${id}`);
      editingId = c.id;
      $("#drawerKicker").textContent = `DIBUAT ${fmtDateTime(c.created_at).toUpperCase()}`;
      $("#drawerTitle").textContent = c.code;
      fillForm(caseForm, c);
      $("#deleteCase").hidden = false;
      $("#attachBlock").hidden = false; $("#eventBlock").hidden = false;
      renderAttachments(c.attachments);
      $("#eventList").replaceChildren(...(c.events.length ? c.events : [{ event: "—", detail: "Belum ada riwayat", created_at: null }]).map(ev =>
        h("li", { class: "relative" },
          h("span", { class: "absolute top-1.5 -left-[21px] h-2 w-2 rounded-full bg-gold" }),
          h("p", {}, h("b", { class: "capitalize", text: ev.event }), ev.admin ? ` oleh ${ev.admin}` : ""),
          ev.detail ? h("p", { class: "text-mist", text: ev.detail }) : null,
          ev.created_at ? h("p", { class: "font-mono text-[11px] text-mist-2", text: fmtDateTime(ev.created_at) }) : null)));
      openDrawer();
    } catch (err) { toast(err.message); }
  }
  function renderAttachments(list) {
    const box = $("#attachList");
    if (!list.length) { box.replaceChildren(h("p", { class: "col-span-full text-sm text-mist", text: "Tidak ada foto." })); return; }
    box.replaceChildren(...list.map(a => {
      const del = h("button", { type: "button", class: "absolute top-1.5 right-1.5 rounded-md bg-black/70 px-1.5 text-xs text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100", text: "Hapus", "aria-label": `Hapus ${a.filename}` });
      del.onclick = async () => {
        if (!confirm(`Hapus foto "${a.filename}"?`)) return;
        try { await api(`/admin/attachments/${a.id}`, { method: "DELETE" }); toast("Foto dihapus."); openCase(editingId); }
        catch (err) { toast(err.message); }
      };
      return h("div", { class: "group relative aspect-square overflow-hidden rounded-xl border border-line" },
        h("a", { href: a.url, target: "_blank", rel: "noopener" }, h("img", { src: a.url, alt: a.filename, class: "h-full w-full object-cover", loading: "lazy" })), del);
    }));
  }
  function fillForm(form, data) {
    Array.from(form.elements).forEach(el => {
      if (!el.name || !(el.name in data)) return;
      const v = data[el.name];
      if (el.type === "checkbox") el.checked = !!v;
      else if (el.type === "time") el.value = v ? String(v).slice(0, 5) : "";
      else el.value = v == null ? "" : v;
    });
  }
  function readForm(form) {
    const out = {};
    Array.from(form.elements).forEach(el => {
      if (!el.name) return;
      out[el.name] = el.type === "checkbox" ? el.checked : el.value.trim();
    });
    return out;
  }
  $("#newCase").addEventListener("click", () => {
    editingId = null;
    caseForm.reset();
    $("#caseFormError").textContent = "";
    $("#drawerKicker").textContent = "INPUT MANUAL";
    $("#drawerTitle").textContent = "Kasus baru";
    caseForm.elements.status.value = "Dalam Penelaahan";
    caseForm.elements.observed_date.value = new Date().toISOString().slice(0, 10);
    $("#deleteCase").hidden = true; $("#attachBlock").hidden = true; $("#eventBlock").hidden = true;
    openDrawer();
    caseForm.elements.reporter_name.focus();
  });
  caseForm.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = $("#saveCase");
    if (!caseForm.checkValidity()) { $("#caseFormError").textContent = "Lengkapi kolom bertanda *."; caseForm.reportValidity(); return; }
    const data = readForm(caseForm);
    setBusy(btn, true);
    try {
      if (editingId) { const r = await api(`/admin/cases/${editingId}`, { method: "PATCH", body: data }); toast(r.unchanged ? "Tidak ada perubahan." : "Perubahan disimpan."); openCase(editingId); }
      else { const r = await api("/admin/cases", { method: "POST", body: data }); toast(`Kasus ${r.code} dibuat.`); openCase(r.id); }
      loadCases();
    } catch (err) { formError($("#caseFormError"), err); }
    finally { setBusy(btn, false); }
  });
  $("#deleteCase").addEventListener("click", async () => {
    if (!editingId) return;
    if (!confirm(`Hapus kasus ${$("#drawerTitle").textContent} beserta semua fotonya? Tindakan ini tidak bisa dibatalkan.`)) return;
    try { await api(`/admin/cases/${editingId}`, { method: "DELETE" }); toast("Kasus dihapus."); closeDrawer(); loadCases(); }
    catch (err) { toast(err.message); }
  });

  /* =========================================================
     PUBLIKASI
     ========================================================= */
  const pubModal = $("#pubModal"), pubForm = $("#pubForm");
  let pubEditing = null;
  function closePub() { pubModal.hidden = true; pubEditing = null; }
  pubModal.addEventListener("click", e => { if (e.target.closest("[data-close-pub]")) closePub(); });

  async function loadPubs() {
    const body = $("#pubBody");
    const p = new URLSearchParams();
    if ($("#pq").value.trim()) p.set("q", $("#pq").value.trim());
    if ($("#pType").value) p.set("type", $("#pType").value);
    if (!body.children.length) emptyRow(body, 5, "Memuat…");
    try {
      const { items } = await api(`/admin/publications?${p}`);
      if (!items.length) return emptyRow(body, 5, "Belum ada publikasi.");
      body.replaceChildren(...items.map(x => {
        const edit = h("button", { type: "button", class: "text-gold text-xs font-semibold", text: "Ubah" });
        const del = h("button", { type: "button", class: "ml-4 text-xs font-semibold text-signal-2", text: "Hapus" });
        edit.onclick = () => openPub(x.id);
        del.onclick = async () => {
          if (!confirm(`Hapus publikasi "${x.title}"?`)) return;
          try { await api(`/admin/publications/${x.id}`, { method: "DELETE" }); toast("Publikasi dihapus."); loadPubs(); }
          catch (err) { toast(err.message); }
        };
        return h("tr", { class: "hover:bg-white/[0.03]" },
          h("td", { class: "adm-td" }, h("div", { class: "font-medium", text: x.title }), h("div", { class: "font-mono text-[11px] text-mist-2", text: `/${x.slug}` })),
          h("td", { class: "adm-td text-mist", text: x.type }),
          h("td", { class: "adm-td text-mist", text: fmtDate(x.published_at) }),
          h("td", { class: "adm-td" }, h("span", { class: `pill ${x.published ? "complete" : "waiting"}`, text: x.published ? "Terbit" : "Draf" })),
          h("td", { class: "adm-td whitespace-nowrap text-right" }, edit, del));
      }));
    } catch (err) { if (err.message !== "Sesi berakhir.") emptyRow(body, 5, err.message); }
  }
  $("#pq").addEventListener("input", debounce(loadPubs));
  $("#pType").addEventListener("change", loadPubs);

  async function openPub(id) {
    $("#pubError").textContent = "";
    pubForm.reset();
    pubEditing = id || null;
    $("#pubTitle").textContent = id ? "Ubah publikasi" : "Publikasi baru";
    if (id) {
      try { const p = await api(`/admin/publications/${id}`); fillForm(pubForm, p); }
      catch (err) { toast(err.message); return; }
    } else {
      pubForm.elements.published_at.value = new Date().toISOString().slice(0, 10);
      pubForm.elements.published.checked = true;
    }
    pubModal.hidden = false;
    pubForm.elements.title.focus();
  }
  $("#newPub").addEventListener("click", () => openPub(null));
  pubForm.addEventListener("submit", async e => {
    e.preventDefault();
    if (!pubForm.checkValidity()) { pubForm.reportValidity(); return; }
    const data = readForm(pubForm);
    if (!data.published_at) delete data.published_at;
    const btn = $("button[type=submit]", pubForm);
    setBusy(btn, true);
    try {
      if (pubEditing) await api(`/admin/publications/${pubEditing}`, { method: "PUT", body: data });
      else await api("/admin/publications", { method: "POST", body: data });
      toast("Publikasi disimpan."); closePub(); loadPubs();
    } catch (err) { formError($("#pubError"), err); }
    finally { setBusy(btn, false); }
  });

  /* =========================================================
     PESAN
     ========================================================= */
  const ms = { page: 1, filter: "" };
  async function loadMsgs(page = ms.page) {
    ms.page = page;
    const list = $("#msgList");
    try {
      const d = await api(`/admin/messages?page=${page}&filter=${ms.filter}`);
      if (!d.items.length) list.replaceChildren(h("div", { class: "adm-card p-10 text-center text-mist", text: "Tidak ada pesan." }));
      else list.replaceChildren(...d.items.map(m => {
        const toggle = h("button", { type: "button", class: "btn btn-ghost btn-xs", text: m.is_read ? "Tandai belum dibaca" : "Tandai dibaca" });
        const del = h("button", { type: "button", class: "btn btn-ghost btn-xs text-signal-2", text: "Hapus" });
        toggle.onclick = async () => {
          try { await api(`/admin/messages/${m.id}`, { method: "PATCH", body: { is_read: !m.is_read } }); loadMsgs(); refreshBadges(); }
          catch (err) { toast(err.message); }
        };
        del.onclick = async () => {
          if (!confirm("Hapus pesan ini?")) return;
          try { await api(`/admin/messages/${m.id}`, { method: "DELETE" }); toast("Pesan dihapus."); loadMsgs(); refreshBadges(); }
          catch (err) { toast(err.message); }
        };
        const reply = h("a", { class: "btn btn-ghost btn-xs", href: `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Re: " + m.subject)}`, text: "Balas email" });
        return h("article", { class: `adm-card p-5 ${m.is_read ? "opacity-75" : "!border-gold/40"}` },
          h("div", { class: "flex flex-wrap items-center gap-x-3 gap-y-1" },
            m.is_read ? null : h("span", { class: "h-2 w-2 rounded-full bg-gold" }),
            h("b", { text: m.name }), h("span", { class: "text-sm text-mist", text: m.email }),
            h("span", { class: "ml-auto font-mono text-[11px] text-mist-2", text: fmtDateTime(m.created_at) })),
          h("p", { class: "mt-1 text-xs font-semibold tracking-wide text-gold", text: m.subject.toUpperCase() }),
          h("p", { class: "mt-2 whitespace-pre-line text-sm leading-relaxed", text: m.message }),
          h("div", { class: "mt-4 flex flex-wrap gap-2" }, reply, toggle, del));
      }));
      renderPager($("#msgPager"), d.page, d.pages, loadMsgs);
    } catch (err) { if (err.message !== "Sesi berakhir.") list.replaceChildren(h("div", { class: "adm-card p-6 text-signal-2", text: err.message })); }
  }
  $("#msgFilter").addEventListener("click", e => {
    const b = e.target.closest("button[data-value]"); if (!b) return;
    ms.filter = b.dataset.value;
    $$("#msgFilter button").forEach(x => x.classList.toggle("active", x === b));
    loadMsgs(1);
  });
  async function refreshBadges() {
    try { const s = await api("/admin/summary"); setBadge("#badgeNew", s.new_cases); setBadge("#badgeMsg", s.unread_messages); } catch (_) {}
  }

  /* ---------- Keyboard ---------- */
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (!pubModal.hidden) closePub();
    else if (!drawer.hidden) closeDrawer();
    else setSidebar(false);
  });

  /* ---------- Mulai ---------- */
  api("/auth/me").then(({ admin }) => showApp(admin)).catch(() => showLogin());
})();
