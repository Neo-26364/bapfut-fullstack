import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.expose = true;
    this.details = details;
  }
}

export const notFound = (what = "Data") => new HttpError(404, `${what} tidak ditemukan.`);

/** Bungkus handler async agar error diteruskan ke error handler Express. */
export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    const fields = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".") || "_";
      if (!fields[key]) fields[key] = issue.message;
    }
    return res.status(400).json({ error: "Data tidak valid. Periksa kembali isian Anda.", fields });
  }
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Ukuran data terlalu besar." });
  }
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Format JSON tidak valid." });
  }
  if (err && err.code === "23505") {
    return res.status(409).json({ error: "Data dengan nilai unik yang sama sudah ada." });
  }
  const status = err && err.status ? err.status : 500;
  if (status >= 500) console.error("[api]", req.method, req.originalUrl, err);
  res.status(status).json({
    error: err && err.expose ? err.message : "Terjadi kesalahan pada server. Silakan coba lagi.",
    ...(err && err.details ? { fields: err.details } : {})
  });
}

/** Rate limit sederhana di memori (best-effort; di serverless tiap instance punya hitungan sendiri). */
export function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").toString().split(",")[0].trim();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
    } else if (++entry.count > max) {
      res.setHeader("Retry-After", Math.ceil((entry.reset - now) / 1000));
      return res.status(429).json({ error: message || "Terlalu banyak permintaan. Coba lagi nanti." });
    }
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    next();
  };
}

export function pageParams(q, defLimit = 10, maxLimit = 50) {
  const limit = Math.min(maxLimit, Math.max(1, parseInt(q.limit, 10) || defLimit));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  return { limit, page, offset: (page - 1) * limit };
}
