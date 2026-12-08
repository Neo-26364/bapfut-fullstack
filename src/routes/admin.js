import { Router } from "express";
import { query, tx } from "../lib/db.js";
import { ah, notFound, pageParams, rateLimit, HttpError } from "../lib/http.js";
import { verifyLogin, setSession, clearSession, readSession, requireAdmin } from "../lib/auth.js";
import { deleteFiles } from "../lib/storage.js";
import {
  loginSchema, caseAdminSchema, casePatchSchema, publicationSchema, messagePatchSchema,
  STATUSES, CATEGORIES, PUB_TYPES, slugify
} from "../lib/schemas.js";

const r = Router();

/* =========================================================
   AUTH
   ========================================================= */
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: "Terlalu banyak percobaan login. Coba lagi 15 menit lagi." });

r.post("/auth/login", loginLimiter, ah(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body || {});
  const admin = await verifyLogin(email, password);
  if (!admin) throw new HttpError(401, "Email atau kata sandi salah.");
  setSession(res, admin);
  res.json({ admin });
}));

r.post("/auth/logout", (_req, res) => { clearSession(res); res.json({ ok: true }); });

r.get("/auth/me", (req, res) => {
  const admin = readSession(req);
  if (!admin) return res.status(401).json({ error: "Belum login." });
  res.json({ admin });
});

/* Semua rute di bawah ini wajib login */
r.use("/admin", requireAdmin);

/* =========================================================
   RINGKASAN DASHBOARD
   ========================================================= */
r.get("/admin/summary", ah(async (_req, res) => {
  const [counts, byStatus, byCat, recent, perDay] = await Promise.all([
    query(`SELECT
        (SELECT count(*) FROM cases)::int AS cases,
        (SELECT count(*) FROM cases WHERE status = 'Diterima')::int AS new_cases,
        (SELECT count(*) FROM cases WHERE is_public)::int AS public_cases,
        (SELECT count(*) FROM publications)::int AS publications,
        (SELECT count(*) FROM messages WHERE NOT is_read)::int AS unread_messages,
        (SELECT count(*) FROM attachments)::int AS attachments`),
    query("SELECT status, count(*)::int AS n FROM cases GROUP BY status"),
    query("SELECT category, count(*)::int AS n FROM cases GROUP BY category ORDER BY n DESC"),
    query("SELECT code, reporter_name, region, category, status, created_at FROM cases ORDER BY created_at DESC LIMIT 6"),
    query(`SELECT to_char(d, 'YYYY-MM-DD') AS day, coalesce(n, 0)::int AS n
           FROM generate_series((now() AT TIME ZONE 'Asia/Jakarta')::date - 13, (now() AT TIME ZONE 'Asia/Jakarta')::date, '1 day') d
           LEFT JOIN (SELECT (created_at AT TIME ZONE 'Asia/Jakarta')::date AS day, count(*) AS n FROM cases GROUP BY 1) c ON c.day = d
           ORDER BY d`)
  ]);
  res.json({ ...counts.rows[0], by_status: byStatus.rows, by_category: byCat.rows, recent: recent.rows, per_day: perDay.rows });
}));

/* =========================================================
   KASUS / LAPORAN
   ========================================================= */
const CASE_SORT = { newest: "created_at DESC", oldest: "created_at ASC", observed: "observed_date DESC", code: "code ASC" };

r.get("/admin/cases", ah(async (req, res) => {
  const { limit, page, offset } = pageParams(req.query, 15, 100);
  const where = []; const params = [];
  const q = String(req.query.q || "").trim().slice(0, 80);
  if (q) { params.push(`%${q}%`); where.push(`(code ILIKE $1 OR reporter_name ILIKE $1 OR reporter_email ILIKE $1 OR region ILIKE $1 OR description ILIKE $1)`); }
  if (STATUSES.includes(req.query.status)) { params.push(req.query.status); where.push(`status = $${params.length}`); }
  if (CATEGORIES.includes(req.query.category)) { params.push(req.query.category); where.push(`category = $${params.length}`); }
  if (req.query.visibility === "public") where.push("is_public = true");
  if (req.query.visibility === "private") where.push("is_public = false");
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const order = CASE_SORT[req.query.sort] || CASE_SORT.newest;
  const total = (await query(`SELECT count(*)::int AS n FROM cases ${w}`, params)).rows[0].n;
  params.push(limit, offset);
  const { rows } = await query(
    `SELECT c.id, c.code, c.reporter_name, c.reporter_email, c.observed_date, c.region, c.category, c.status, c.is_public, c.created_at,
            (SELECT count(*)::int FROM attachments a WHERE a.case_id = c.id) AS attachments
     FROM cases c ${w} ORDER BY ${order}, id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  res.json({ items: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
}));

r.get("/admin/cases/:id", ah(async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await query("SELECT * FROM cases WHERE id = $1", [id]);
  if (!rows[0]) throw notFound("Kasus");
  const [att, ev] = await Promise.all([
    query("SELECT id, url, filename, content_type, size_bytes, created_at FROM attachments WHERE case_id = $1 ORDER BY id", [id]),
    query(`SELECT e.event, e.detail, e.created_at, a.name AS admin FROM case_events e LEFT JOIN admins a ON a.id = e.admin_id
           WHERE e.case_id = $1 ORDER BY e.created_at DESC LIMIT 30`, [id])
  ]);
  res.json({ ...rows[0], attachments: att.rows, events: ev.rows });
}));

r.post("/admin/cases", ah(async (req, res) => {
  const d = caseAdminSchema.parse(req.body || {});
  const row = await tx(async c => {
    const { rows } = await c.query(
      `INSERT INTO cases (code, reporter_name, reporter_email, reporter_phone, contact_pref, observed_date, observed_time, region, location,
                          category, duration, description, status, is_public, admin_note, public_summary)
       VALUES ('UAP-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YY') || '-' || lpad(nextval('case_code_seq')::text, 4, '0'),
               $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id, code`,
      [d.reporter_name, d.reporter_email, d.reporter_phone, d.contact_pref, d.observed_date, d.observed_time || null, d.region, d.location,
       d.category, d.duration, d.description, d.status, d.is_public, d.admin_note, d.public_summary]);
    await c.query("INSERT INTO case_events (case_id, admin_id, event, detail) VALUES ($1,$2,'dibuat','Dibuat oleh admin')", [rows[0].id, req.admin.id]);
    return rows[0];
  });
  res.status(201).json(row);
}));

const CASE_COLS = ["reporter_name", "reporter_email", "reporter_phone", "contact_pref", "observed_date", "observed_time", "region",
  "location", "category", "duration", "description", "status", "is_public", "admin_note", "public_summary"];

r.patch("/admin/cases/:id", ah(async (req, res) => {
  const id = Number(req.params.id);
  const d = casePatchSchema.parse(req.body || {});
  const keys = CASE_COLS.filter(k => d[k] !== undefined);
  if (!keys.length) throw new HttpError(400, "Tidak ada perubahan.");
  const result = await tx(async c => {
    const before = (await c.query(`SELECT ${CASE_COLS.join(", ")} FROM cases WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!before) throw notFound("Kasus");
    const norm = (k, v) => (v == null || v === "" ? null : k === "observed_time" ? String(v).slice(0, 5) : v);
    const changed = keys.filter(k => String(norm(k, before[k])) !== String(norm(k, d[k])));
    if (!changed.length) return { id, unchanged: true };
    const sets = changed.map((k, i) => `${k} = $${i + 1}`);
    const vals = changed.map(k => norm(k, d[k]));
    vals.push(id);
    const { rows } = await c.query(`UPDATE cases SET ${sets.join(", ")}, updated_at = now() WHERE id = $${vals.length} RETURNING id, code, status, is_public`, vals);
    const notes = [];
    if (changed.includes("status")) notes.push(`Status: ${before.status} → ${d.status}`);
    if (changed.includes("is_public")) notes.push(d.is_public ? "Ditampilkan ke publik" : "Disembunyikan dari publik");
    const LABEL = { reporter_name: "nama", reporter_email: "email", reporter_phone: "telepon", contact_pref: "preferensi kontak",
      observed_date: "tanggal", observed_time: "waktu", region: "wilayah", location: "lokasi", category: "kategori", duration: "durasi",
      description: "deskripsi", admin_note: "catatan internal", public_summary: "ringkasan publik" };
    const other = changed.filter(k => !["status", "is_public"].includes(k));
    if (other.length) notes.push(`Mengubah ${other.map(k => LABEL[k] || k).join(", ")}`);
    await c.query("INSERT INTO case_events (case_id, admin_id, event, detail) VALUES ($1,$2,'diubah',$3)", [id, req.admin.id, notes.join(" • ")]);
    return rows[0];
  });
  res.json(result);
}));

r.delete("/admin/cases/:id", ah(async (req, res) => {
  const id = Number(req.params.id);
  const att = (await query("SELECT url, pathname FROM attachments WHERE case_id = $1", [id])).rows;
  const { rowCount } = await query("DELETE FROM cases WHERE id = $1", [id]);
  if (!rowCount) throw notFound("Kasus");
  await deleteFiles(att);
  res.json({ ok: true });
}));

r.delete("/admin/attachments/:id", ah(async (req, res) => {
  const { rows } = await query("DELETE FROM attachments WHERE id = $1 RETURNING case_id, url, pathname, filename", [Number(req.params.id)]);
  if (!rows[0]) throw notFound("Lampiran");
  await deleteFiles(rows);
  await query("INSERT INTO case_events (case_id, admin_id, event, detail) VALUES ($1,$2,'lampiran dihapus',$3)", [rows[0].case_id, req.admin.id, rows[0].filename]);
  res.json({ ok: true });
}));

/* =========================================================
   PUBLIKASI
   ========================================================= */
r.get("/admin/publications", ah(async (req, res) => {
  const params = []; const where = [];
  const q = String(req.query.q || "").trim().slice(0, 80);
  if (q) { params.push(`%${q}%`); where.push("(title ILIKE $1 OR summary ILIKE $1)"); }
  if (PUB_TYPES.includes(req.query.type)) { params.push(req.query.type); where.push(`type = $${params.length}`); }
  const { rows } = await query(
    `SELECT id, slug, title, type, summary, published, published_at, updated_at FROM publications
     ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY published_at DESC, id DESC LIMIT 200`, params);
  res.json({ items: rows });
}));

r.get("/admin/publications/:id", ah(async (req, res) => {
  const { rows } = await query("SELECT * FROM publications WHERE id = $1", [Number(req.params.id)]);
  if (!rows[0]) throw notFound("Publikasi");
  res.json(rows[0]);
}));

async function uniqueSlug(base, excludeId = 0) {
  let slug = base; let n = 2;
  while ((await query("SELECT 1 FROM publications WHERE slug = $1 AND id <> $2", [slug, excludeId])).rowCount) slug = `${base}-${n++}`;
  return slug;
}

r.post("/admin/publications", ah(async (req, res) => {
  const d = publicationSchema.parse(req.body || {});
  const slug = await uniqueSlug(d.slug || slugify(d.title));
  const { rows } = await query(
    `INSERT INTO publications (slug, title, type, summary, body, published, published_at)
     VALUES ($1,$2,$3,$4,$5,$6, coalesce($7::date, CURRENT_DATE)) RETURNING id, slug`,
    [slug, d.title, d.type, d.summary, d.body, d.published, d.published_at || null]);
  res.status(201).json(rows[0]);
}));

r.put("/admin/publications/:id", ah(async (req, res) => {
  const id = Number(req.params.id);
  const d = publicationSchema.parse(req.body || {});
  const slug = await uniqueSlug(d.slug || slugify(d.title), id);
  const { rows } = await query(
    `UPDATE publications SET slug=$1, title=$2, type=$3, summary=$4, body=$5, published=$6,
       published_at = coalesce($7::date, published_at), updated_at = now() WHERE id = $8 RETURNING id, slug`,
    [slug, d.title, d.type, d.summary, d.body, d.published, d.published_at || null, id]);
  if (!rows[0]) throw notFound("Publikasi");
  res.json(rows[0]);
}));

r.delete("/admin/publications/:id", ah(async (req, res) => {
  const { rowCount } = await query("DELETE FROM publications WHERE id = $1", [Number(req.params.id)]);
  if (!rowCount) throw notFound("Publikasi");
  res.json({ ok: true });
}));

/* =========================================================
   PESAN KONTAK
   ========================================================= */
r.get("/admin/messages", ah(async (req, res) => {
  const { limit, page, offset } = pageParams(req.query, 20, 100);
  const where = req.query.filter === "unread" ? "WHERE NOT is_read" : "";
  const total = (await query(`SELECT count(*)::int AS n FROM messages ${where}`)).rows[0].n;
  const { rows } = await query(`SELECT * FROM messages ${where} ORDER BY created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]);
  res.json({ items: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
}));

r.patch("/admin/messages/:id", ah(async (req, res) => {
  const { is_read } = messagePatchSchema.parse(req.body || {});
  const { rows } = await query("UPDATE messages SET is_read = $1 WHERE id = $2 RETURNING id, is_read", [is_read, Number(req.params.id)]);
  if (!rows[0]) throw notFound("Pesan");
  res.json(rows[0]);
}));

r.delete("/admin/messages/:id", ah(async (req, res) => {
  const { rowCount } = await query("DELETE FROM messages WHERE id = $1", [Number(req.params.id)]);
  if (!rowCount) throw notFound("Pesan");
  res.json({ ok: true });
}));

/* Ekspor CSV kasus */
r.get("/admin/export/cases.csv", ah(async (_req, res) => {
  const { rows } = await query(
    `SELECT code, created_at, reporter_name, reporter_email, observed_date, observed_time, region, location, category, duration, status, is_public, description
     FROM cases ORDER BY created_at DESC`);
  const cols = Object.keys(rows[0] || { code: "" });
  const esc = v => {
    const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; // cegah formula injection di Excel
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [cols.join(","), ...rows.map(r => cols.map(c => esc(r[c])).join(","))].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="bapfut-kasus-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send("﻿" + csv);
}));

export default r;
