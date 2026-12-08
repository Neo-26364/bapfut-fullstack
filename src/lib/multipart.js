import Busboy from "busboy";
import { config } from "./config.js";
import { HttpError } from "./http.js";
import { sniffImage } from "./storage.js";

/**
 * Parse multipart/form-data dari request Express.
 * Mengembalikan { fields, files } dengan files berisi Buffer di memori (dibatasi ukuran).
 * Jika request berupa JSON, body JSON dikembalikan apa adanya tanpa file.
 */
export function parseForm(req) {
  if (!req.is("multipart/form-data")) {
    return Promise.resolve({ fields: req.body || {}, files: [] });
  }
  const { maxFiles, maxFileBytes, maxTotalBytes, allowedTypes } = config.uploads;
  return new Promise((resolve, reject) => {
    let bb;
    try {
      bb = Busboy({ headers: req.headers, limits: { files: maxFiles, fileSize: maxFileBytes, fields: 30, fieldSize: 10_000 } });
    } catch (_) {
      return reject(new HttpError(400, "Format formulir tidak valid."));
    }
    const fields = {};
    const files = [];
    let total = 0;
    let failed = null;
    const fail = err => { if (!failed) failed = err; };

    bb.on("field", (name, value) => { fields[name] = value; });
    bb.on("file", (name, stream, info) => {
      const { filename, mimeType } = info;
      if (!filename) { stream.resume(); return; } // input file kosong
      const chunks = [];
      stream.on("data", d => {
        total += d.length;
        if (total > maxTotalBytes) { fail(new HttpError(413, "Total ukuran file maksimal 4 MB.")); stream.resume(); return; }
        chunks.push(d);
      });
      stream.on("limit", () => fail(new HttpError(413, `File "${filename}" melebihi 4 MB.`)));
      stream.on("end", () => {
        if (failed) return;
        const buffer = Buffer.concat(chunks);
        const sniffed = sniffImage(buffer);
        if (!sniffed || !allowedTypes.includes(sniffed)) {
          fail(new HttpError(415, `File "${filename}" bukan gambar JPG/PNG/WEBP/GIF.`));
          return;
        }
        files.push({ field: name, filename, buffer, contentType: sniffed || mimeType, size: buffer.length });
      });
    });
    bb.on("filesLimit", () => fail(new HttpError(413, `Maksimal ${maxFiles} file.`)));
    bb.on("error", () => reject(new HttpError(400, "Gagal membaca formulir.")));
    bb.on("close", () => (failed ? reject(failed) : resolve({ fields, files })));

    // Di Vercel, body kadang sudah dibaca menjadi Buffer
    if (req.rawBody || Buffer.isBuffer(req.body)) bb.end(req.rawBody || req.body);
    else req.pipe(bb);
  });
}
