import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";
import { HttpError } from "./http.js";

const LOCAL_DIR = path.resolve(process.cwd(), "uploads");

export function storageMode() {
  if (config.blobToken) return "blob";
  if (!config.isVercel) return "local";
  return "none";
}

function safeName(name) {
  const ext = (path.extname(name || "").toLowerCase().match(/^\.(jpe?g|png|webp|gif)$/) || [".bin"])[0];
  const base = path.basename(name || "file", path.extname(name || "")).normalize("NFKD")
    .replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "bukti";
  return `${base}-${crypto.randomBytes(4).toString("hex")}${ext}`;
}

/** Cek tanda tangan biner file agar file bukan-gambar tidak bisa menyamar. */
export function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.slice(0, 6).toString() === "GIF87a" || buf.slice(0, 6).toString() === "GIF89a") return "image/gif";
  return null;
}

/** Simpan file ke Vercel Blob (produksi) atau folder ./uploads (lokal). */
export async function saveFile({ filename, buffer, contentType, folder }) {
  const mode = storageMode();
  const name = `${folder}/${safeName(filename)}`;
  if (mode === "blob") {
    const { put } = await import("@vercel/blob");
    const blob = await put(`bapfut/${name}`, buffer, { access: "public", contentType, token: config.blobToken, addRandomSuffix: false });
    return { url: blob.url, pathname: blob.pathname };
  }
  if (mode === "local") {
    const full = path.join(LOCAL_DIR, name);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer);
    return { url: `/uploads/${name}`, pathname: name };
  }
  throw new HttpError(503, "Penyimpanan file belum dikonfigurasi (BLOB_READ_WRITE_TOKEN).");
}

export async function deleteFiles(items) {
  const mode = storageMode();
  for (const it of items) {
    try {
      if (mode === "blob" && /^https?:/.test(it.url)) {
        const { del } = await import("@vercel/blob");
        await del(it.url, { token: config.blobToken });
      } else if (mode === "local" && it.url.startsWith("/uploads/")) {
        const full = path.join(LOCAL_DIR, it.pathname);
        if (full.startsWith(LOCAL_DIR)) await fs.unlink(full);
      }
    } catch (err) {
      console.warn("[storage] gagal menghapus", it.url, err.message);
    }
  }
}

export const LOCAL_UPLOAD_DIR = LOCAL_DIR;
