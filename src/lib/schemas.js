import { z } from "zod";

export const CATEGORIES = ["Cahaya", "Objek", "Atmosfer", "Jejak Visual", "Belum Ditentukan"];
export const STATUSES = ["Diterima", "Menunggu Data", "Dalam Penelaahan", "Selesai Ditinjau", "Ditolak"];
export const PUBLIC_STATUSES = ["Menunggu Data", "Dalam Penelaahan", "Selesai Ditinjau"];
export const PUB_TYPES = ["Panduan", "Metodologi", "Edukasi"];
export const DURATIONS = ["Tidak diketahui", "Di bawah 10 detik", "10–60 detik", "1–5 menit", "Lebih dari 5 menit"];
export const CONTACT_PREFS = ["Email", "Telepon", "Tidak perlu dihubungi"];
export const SUBJECTS = ["Pertanyaan umum", "Informasi penelitian", "Masalah website", "Lainnya"];

const txt = (min, max, label) => z.string({ required_error: `${label} wajib diisi.` })
  .trim().min(min, min <= 1 ? `${label} wajib diisi.` : `${label} minimal ${min} karakter.`)
  .max(max, `${label} maksimal ${max} karakter.`);
const optTxt = max => z.string().trim().max(max).optional().transform(v => (v ? v : null));
const email = z.string({ required_error: "Email wajib diisi." }).trim().toLowerCase().email("Format email tidak valid.").max(160);

const todayJakarta = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid.")
  .refine(v => !Number.isNaN(Date.parse(v)), "Tanggal tidak valid.");

export const reportSchema = z.object({
  reporter: txt(2, 100, "Nama"),
  email,
  phone: z.string().trim().max(20).regex(/^[0-9+\-\s]*$/, "Nomor telepon hanya boleh angka.").optional()
    .transform(v => (v ? v : null)),
  contact: z.enum(CONTACT_PREFS).default("Email"),
  date: isoDate.refine(v => v <= todayJakarta(), "Tanggal pengamatan tidak boleh di masa depan.")
    .refine(v => v >= "1900-01-01", "Tanggal terlalu lama."),
  time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Waktu tidak valid."),
  region: txt(2, 80, "Wilayah"),
  location: optTxt(120),
  category: z.enum(CATEGORIES, { errorMap: () => ({ message: "Pilih kategori yang tersedia." }) }),
  duration: z.enum(DURATIONS).default("Tidak diketahui"),
  description: txt(20, 2000, "Deskripsi"),
  consent: z.union([z.literal("on"), z.literal("true"), z.literal(true)], { errorMap: () => ({ message: "Persetujuan wajib dicentang." }) }),
  website: z.string().max(0, "Spam terdeteksi.").optional() // honeypot: harus kosong
});

export const contactSchema = z.object({
  name: txt(2, 100, "Nama"),
  email,
  subject: z.enum(SUBJECTS).default("Pertanyaan umum"),
  message: txt(5, 2000, "Pesan"),
  website: z.string().max(0, "Spam terdeteksi.").optional()
});

export const trackSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^UAP-\d{2}-\d{4,}$/, "Format kode: UAP-26-0001."),
  email
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Kata sandi wajib diisi.").max(200)
});

export const caseAdminSchema = z.object({
  reporter_name: txt(2, 100, "Nama pelapor"),
  reporter_email: email,
  reporter_phone: optTxt(20),
  contact_pref: z.enum(CONTACT_PREFS).default("Email"),
  observed_date: isoDate,
  observed_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Waktu tidak valid.").nullable().optional()
    .or(z.literal("").transform(() => null)),
  region: txt(2, 80, "Wilayah"),
  location: optTxt(120),
  category: z.enum(CATEGORIES),
  duration: z.enum(DURATIONS).default("Tidak diketahui"),
  description: txt(5, 4000, "Deskripsi"),
  status: z.enum(STATUSES),
  is_public: z.boolean(),
  admin_note: optTxt(2000),
  public_summary: optTxt(600)
});
export const casePatchSchema = caseAdminSchema.partial();

export const publicationSchema = z.object({
  title: txt(4, 160, "Judul"),
  slug: z.string().trim().toLowerCase().max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug hanya huruf kecil, angka, dan tanda hubung.")
    .optional().or(z.literal("").transform(() => undefined)),
  type: z.enum(PUB_TYPES),
  summary: txt(10, 400, "Ringkasan"),
  body: txt(20, 20000, "Isi artikel"),
  published: z.boolean().default(true),
  published_at: isoDate.optional()
});

export const messagePatchSchema = z.object({ is_read: z.boolean() });

export function slugify(s) {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "artikel";
}
