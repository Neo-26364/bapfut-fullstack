// Server lokal untuk pengembangan: menyajikan folder public/ + API yang sama dengan di Vercel.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import app from "./src/app.js";
import { config } from "./src/lib/config.js";
import { LOCAL_UPLOAD_DIR } from "./src/lib/storage.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(root, "public");

const server = express();
server.disable("x-powered-by");
server.use(app); // /api/*
server.use("/uploads", express.static(LOCAL_UPLOAD_DIR, { fallthrough: false }));
server.use(express.static(pub, { extensions: ["html"] }));
server.use((_req, res) => res.status(404).sendFile(path.join(pub, "404.html")));

if (!existsSync(path.join(pub, "assets", "app.css"))) {
  console.warn("⚠  public/assets/app.css belum ada. Jalankan: npm run build:css");
}
if (!config.databaseUrl) {
  console.warn("⚠  DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi koneksi Neon/Postgres.");
}

server.listen(config.port, () => {
  console.log(`\n  BAPFUT berjalan di  http://localhost:${config.port}`);
  console.log(`  Dashboard admin     http://localhost:${config.port}/admin/\n`);
});
