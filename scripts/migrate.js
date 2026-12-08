// Membuat/memperbarui tabel di database. Aman dijalankan berulang kali.
import { readFile } from "node:fs/promises";
import { query, closePool } from "../src/lib/db.js";
import { config } from "../src/lib/config.js";

if (!config.databaseUrl) {
  console.error("✖ DATABASE_URL belum diatur. Isi file .env terlebih dahulu.");
  process.exit(1);
}

try {
  const sql = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  await query(sql);
  console.log("✔ Migrasi selesai: tabel admins, cases, attachments, publications, messages, case_events siap.");
} catch (err) {
  console.error("✖ Migrasi gagal:", err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
