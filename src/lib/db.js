import pg from "pg";
import { config } from "./config.js";

// DATE dikembalikan sebagai string "YYYY-MM-DD" (bukan objek Date) agar tidak bergeser zona waktu.
pg.types.setTypeParser(1082, v => v);

let pool = null;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("Database belum dikonfigurasi. Isi DATABASE_URL (Neon Postgres).");
    this.status = 503;
    this.expose = true;
  }
}

export function getPool() {
  if (!config.databaseUrl) throw new DatabaseNotConfiguredError();
  if (!pool) {
    const url = config.databaseUrl;
    const local = /localhost|127\.0\.0\.1|@\/|host=\/tmp/.test(url);
    pool = new pg.Pool({
      connectionString: url,
      ssl: local ? false : { rejectUnauthorized: false },
      // Serverless: koneksi sedikit, cepat dilepas
      max: config.isVercel ? 3 : 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000
    });
    pool.on("error", err => console.error("[db] pool error:", err.message));
  }
  return pool;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

/** Jalankan fn di dalam transaksi; otomatis ROLLBACK bila error. */
export async function tx(fn) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) { /* abaikan */ }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) { await pool.end(); pool = null; }
}
