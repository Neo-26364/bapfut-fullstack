import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { config } from "./config.js";
import { query } from "./db.js";
import { HttpError } from "./http.js";

const COOKIE = "bapfut_admin";
const MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 jam
let dummyHash = null; // dipakai saat email tidak ada, supaya waktu respons tetap sama

function secret() {
  if (!config.jwtSecret) throw new HttpError(503, "Login admin belum aktif: JWT_SECRET belum diatur di server.");
  return config.jwtSecret;
}

export const hashPassword = pw => bcrypt.hash(pw, 10);

export async function verifyLogin(email, password) {
  const { rows } = await query("SELECT id, email, name, password_hash FROM admins WHERE lower(email) = lower($1)", [email]);
  const admin = rows[0];
  // Bandingkan tetap dijalankan agar waktu respons tidak membocorkan keberadaan email
  if (!admin && !dummyHash) dummyHash = await bcrypt.hash("tidak-dipakai", 10);
  const ok = await bcrypt.compare(password, admin ? admin.password_hash : dummyHash);
  if (!admin || !ok) return null;
  await query("UPDATE admins SET last_login_at = now() WHERE id = $1", [admin.id]);
  return { id: admin.id, email: admin.email, name: admin.name };
}

export function setSession(res, admin) {
  const token = jwt.sign({ sub: admin.id, email: admin.email, name: admin.name }, secret(), { expiresIn: Math.floor(MAX_AGE_MS / 1000) });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_MS
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: "/", httpOnly: true, secure: config.isProd, sameSite: "lax" });
}

export function readSession(req) {
  const token = req.cookies && req.cookies[COOKIE];
  if (!token || !config.jwtSecret) return null;
  try {
    const p = jwt.verify(token, config.jwtSecret);
    return { id: Number(p.sub), email: p.email, name: p.name };
  } catch (_) {
    return null;
  }
}

/** Middleware: wajib login admin. Permintaan yang mengubah data wajib JSON (perlindungan CSRF dasar). */
export function requireAdmin(req, res, next) {
  const admin = readSession(req);
  if (!admin) return next(new HttpError(401, "Sesi berakhir. Silakan login kembali."));
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(req.method);
  if (mutating && req.method !== "DELETE" && !req.is("application/json")) {
    return next(new HttpError(415, "Permintaan harus berformat JSON."));
  }
  if (mutating && req.get("x-requested-with") !== "fetch") {
    return next(new HttpError(403, "Permintaan ditolak."));
  }
  req.admin = admin;
  next();
}
