import { Router } from "express";
import { query, tx } from "../lib/db.js";
import { ah, notFound, pageParams, rateLimit, HttpError } from "../lib/http.js";
import { parseForm } from "../lib/multipart.js";
import { saveFile, storageMode, deleteFiles } from "../lib/storage.js";
import { reportSchema, contactSchema, trackSchema, CATEGORIES, PUBLIC_STATUSES, PUB_TYPES } from "../lib/schemas.js";
import { config } from "../lib/config.js";

const r = Router();

/* ---------- Kesehatan sistem ---------- */
r.get("/health", ah(async (_req, res) => {
  let db = "not_configured";
  if (config.databaseUrl) {
    try { await query("SELECT 1"); db = "ok"; } catch (e) { db = "error"; }
  }
  res.json({ ok: db === "ok", db, storage: storageMode(), time: new Date().toISOString() });
}));

/* ---------- Statistik beranda ---------- */
r.get("/stats", ah(async (_req, res) => {
  const { rows } = await query(`
    SELECT
      (SELECT count(*) FROM cases)::int                                        AS total_reports,
      (SELECT count(*) FROM cases WHERE status = 'Dalam Penelaahan')::int      AS reviewing,
      (SELECT count(*) FROM cases WHERE status = 'Selesai Ditinjau')::int      AS completed,
      (SELECT count(*) FROM publications WHERE published)::int                 AS publications`);
  const cat = await query(`
    SELECT category, count(*)::int AS n FROM cases WHERE is_public GROUP BY category ORDER BY n DESC`);
  res.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  res.json({ ...rows[0], categories: cat.rows });
}));

/* ---------- Database kasus publik ---------- */
r.get("/cases", ah(async (req, res) => {
  const { limit, page, offset } = pageParams(req.query, 10, 50);
  const where = ["is_public = true"];
  const params = [];
  const q = String(req.query.q || "").trim().slice(0, 80);
  if (q) { params.push(`%${q}%`); where.push(`(code ILIKE $${params.length} OR region ILIKE $${params.length} OR category ILIKE $${params.length} OR coalesce(location,'') ILIKE $${params.length})`); }
  if (PUBLIC_STATUSES.includes(req.query.status)) { params.push(req.query.status); where.push(`status = $${params.length}`); }
  if (CATEGORIES.includes(req.query.category)) { params.push(req.query.category); where.push(`category = $${params.length}`); }
  const w = where.join(" AND ");
  const total = (await query(`SELECT count(*)::int AS n FROM cases WHERE ${w}`, params)).rows[0].n;
  params.push(limit, offset);
  const { rows } = await query(
    `SELECT code, observed_date, region, category, status FROM cases WHERE ${w}
     ORDER BY observed_date DESC, id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  res.json({ items: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
}));

r.get("/cases/:code", ah(async (req, res) => {
  const { rows } = await query(
    `SELECT id, code, observed_date, observed_time, region, location, category, duration, status, public_summary, updated_at
     FROM cases WHERE is_public = true AND code = $1`, [String(req.params.code).toUpperCase()]);
  if (!rows[0]) throw notFound("Kasus");
  const c = rows[0];
  const att = await query("SELECT url, filename FROM attachments WHERE case_id = $1 ORDER BY id", [c.id]);
  delete c.id;
  res.json({ ...c, attachments: att.rows });
}));

/* ---------- Publikasi ---------- */
r.get("/publications", ah(async (req, res) => {
  const where = ["published = true"];
  const params = [];
  const q = String(req.query.q || "").trim().slice(0, 80);
  if (q) { params.push(`%${q}%`); where.push(`(title ILIKE $1 OR summary ILIKE $1)`); }
  if (PUB_TYPES.includes(req.query.type)) { params.push(req.query.type); where.push(`type = $${params.length}`); }
  const { rows } = await query(
    `SELECT slug, title, type, summary, published_at FROM publications WHERE ${where.join(" AND ")}
     ORDER BY published_at DESC, id DESC LIMIT 60`, params);
  res.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  res.json({ items: rows });
}));

r.get("/publications/:slug", ah(async (req, res) => {
  const { rows } = await query(
    "SELECT slug, title, type, summary, body, published_at FROM publications WHERE published = true AND slug = $1", [req.params.slug]);
  if (!rows[0]) throw notFound("Publikasi");
  res.json(rows[0]);
}));

/* ---------- Kirim laporan UAP (multipart + foto) ---------- */
const reportLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, message: "Terlalu banyak laporan dari perangkat ini. Coba lagi 10 menit lagi." });

r.post("/reports", reportLimiter, ah(async (req, res) => {
  const { fields, files } = await parseForm(req);
  const data = reportSchema.parse(fields);
  if (files.length && storageMode() === "none") {
    throw new HttpError(503, "Upload foto belum aktif di server ini. Kirim laporan tanpa foto atau hubungi admin.");
  }

  // Upload dulu (di luar transaksi), lalu simpan ke DB; jika DB gagal, file dibersihkan.
  const stamp = new Date().toISOString().slice(0, 10);
  const saved = [];
  try {
    for (const f of files) {
      const s = await saveFile({ filename: f.filename, buffer: f.buffer, contentType: f.contentType, folder: `laporan/${stamp}` });
      saved.push({ ...s, filename: f.filename.slice(0, 120), contentType: f.contentType, size: f.size });
    }
    const created = await tx(async c => {
      const { rows } = await c.query(
        `INSERT INTO cases (code, reporter_name, reporter_email, reporter_phone, contact_pref, observed_date, observed_time,
                            region, location, category, duration, description)
         VALUES ('UAP-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YY') || '-' || lpad(nextval('case_code_seq')::text, 4, '0'),
                 $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id, code, status, created_at`,
        [data.reporter, data.email, data.phone, data.contact, data.date, data.time, data.region, data.location,
         data.category, data.duration, data.description]);
      const row = rows[0];
      for (const s of saved) {
        await c.query(
          `INSERT INTO attachments (case_id, url, pathname, filename, content_type, size_bytes) VALUES ($1,$2,$3,$4,$5,$6)`,
          [row.id, s.url, s.pathname, s.filename, s.contentType, s.size]);
      }
      await c.query("INSERT INTO case_events (case_id, event, detail) VALUES ($1, 'dibuat', 'Laporan dikirim oleh publik')", [row.id]);
      return row;
    });
    res.status(201).json({ code: created.code, status: created.status, attachments: saved.length,
      message: `Laporan diterima dengan kode ${created.code}. Simpan kode ini untuk mengecek status.` });
  } catch (err) {
    if (saved.length) await deleteFiles(saved);
    throw err;
  }
}));

/* ---------- Cek status laporan (kode + email pelapor) ---------- */
const trackLimiter = rateLimit({ windowMs: 60 * 1000, max: 20 });
r.post("/reports/track", trackLimiter, ah(async (req, res) => {
  const { code, email } = trackSchema.parse(req.body || {});
  const { rows } = await query(
    `SELECT c.code, c.status, c.category, c.region, c.observed_date, c.created_at, c.updated_at, c.is_public, c.public_summary,
            (SELECT count(*)::int FROM attachments a WHERE a.case_id = c.id) AS attachments
     FROM cases c WHERE c.code = $1 AND lower(c.reporter_email) = lower($2)`, [code, email]);
  if (!rows[0]) throw new HttpError(404, "Laporan tidak ditemukan. Periksa kode dan email yang digunakan saat melapor.");
  res.json(rows[0]);
}));

/* ---------- Pesan kontak ---------- */
const contactLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, message: "Terlalu banyak pesan. Coba lagi nanti." });
r.post("/contact", contactLimiter, ah(async (req, res) => {
  const d = contactSchema.parse(req.body || {});
  await query("INSERT INTO messages (name, email, subject, message) VALUES ($1,$2,$3,$4)", [d.name, d.email, d.subject, d.message]);
  res.status(201).json({ message: `Terima kasih, ${d.name}. Pesan Anda sudah kami terima.` });
}));

export default r;
