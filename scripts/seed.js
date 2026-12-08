// Mengisi akun admin + data contoh (kasus & publikasi). Aman dijalankan berulang kali.
import crypto from "node:crypto";
import { query, tx, closePool } from "../src/lib/db.js";
import { config } from "../src/lib/config.js";
import { hashPassword } from "../src/lib/auth.js";

if (!config.databaseUrl) {
  console.error("✖ DATABASE_URL belum diatur. Isi file .env terlebih dahulu.");
  process.exit(1);
}

const CASES = [
  ["UAP-26-0104", "2026-11-12", "20:40", "Sulawesi Utara", "Manado", "Cahaya", "1–5 menit", "Dalam Penelaahan", true,
   "Tiga titik cahaya oranye bergerak sejajar dari utara ke selatan, lalu memudar satu per satu.",
   "Tiga titik cahaya oranye bergerak sejajar. Sedang dibandingkan dengan data peluncuran lentera dan lalu lintas udara."],
  ["UAP-26-0098", "2026-11-04", "05:55", "Jawa Barat", "Lembang, Bandung Barat", "Objek", "10–60 detik", "Selesai Ditinjau", true,
   "Objek memanjang berwarna perak terlihat diam di atas bukit lalu hilang di balik awan.",
   "Teridentifikasi sebagai balon cuaca yang memantulkan cahaya matahari pagi."],
  ["UAP-26-0081", "2026-10-28", "19:10", "Nusa Tenggara Timur", "Kupang", "Atmosfer", "Lebih dari 5 menit", "Menunggu Data", true,
   "Pola cahaya kehijauan berbentuk pita di langit barat setelah matahari terbenam.",
   "Menunggu data cuaca dan citra satelit untuk periode pengamatan."],
  ["UAP-26-0075", "2026-10-19", "22:05", "Kalimantan Timur", "Balikpapan", "Objek", "1–5 menit", "Dalam Penelaahan", true,
   "Objek gelap berbentuk segitiga dengan tiga lampu di sudut, bergerak perlahan tanpa suara.",
   "Sedang dicocokkan dengan jadwal penerbangan dan aktivitas drone setempat."],
  ["UAP-26-0062", "2026-10-02", "18:30", "Sumatera Barat", "Bukittinggi", "Cahaya", "Di bawah 10 detik", "Selesai Ditinjau", true,
   "Kilatan cahaya putih terang melintas cepat lalu pecah menjadi beberapa bagian.",
   "Konsisten dengan meteor terang (bolide) yang juga terekam pengamat lain."],
  ["UAP-26-0051", "2026-09-21", "03:15", "Bali", "Singaraja", "Jejak Visual", "1–5 menit", "Selesai Ditinjau", true,
   "Jejak spiral bercahaya di langit timur sebelum subuh.",
   "Sesuai dengan pembuangan bahan bakar tahap roket yang tercatat pada malam tersebut."],
  ["UAP-26-0044", "2026-09-08", "21:00", "DI Yogyakarta", "Sleman", "Belum Ditentukan", "Tidak diketahui", "Menunggu Data", true,
   "Suara dengung rendah disertai cahaya redup berkedip di atas persawahan.",
   "Data visual belum cukup; menunggu rekaman tambahan dari pelapor."]
];

const PUBS = [
  ["bagaimana-laporan-uap-ditelaah", "Bagaimana sebuah laporan UAP ditelaah?", "Metodologi", "2026-11-12",
   "Penelaahan dimulai dari validasi waktu, lokasi, kondisi cuaca, dan kualitas bukti.",
   "Setiap laporan yang masuk melewati empat tahap.\n\n1. Penerimaan — laporan dicatat dan diberi kode unik.\n2. Validasi awal — kelengkapan waktu, lokasi, arah pandang, dan bukti diperiksa.\n3. Analisis — pengamatan dibandingkan dengan data cuaca, jadwal penerbangan, orbit satelit, dan fenomena atmosfer.\n4. Kesimpulan sementara — status ditetapkan sesuai bukti dan tingkat kepastian.\n\nStatus dapat berubah bila ada data baru."],
  ["mengenali-objek-langit", "Mengenali objek langit dan fenomena atmosfer", "Edukasi", "2026-11-08",
   "Sejumlah objek umum dapat terlihat tidak biasa bergantung pada kondisi pengamatan.",
   "Planet terang seperti Venus dan Jupiter, satelit, balon cuaca, lentera, drone, dan pantulan cahaya pada awan sering dilaporkan sebagai objek tak dikenal.\n\nMengenali ciri-ciri umum ini membantu menyaring laporan sejak awal sehingga peneliti dapat fokus pada pengamatan yang benar-benar belum terjelaskan."],
  ["informasi-penting-dokumentasi-uap", "Informasi penting dalam dokumentasi UAP", "Panduan", "2026-11-02",
   "Catatan yang lengkap membantu peneliti mengevaluasi sebuah laporan.",
   "Catat hal-hal berikut:\n\n• Waktu mulai dan selesai pengamatan.\n• Lokasi pengamat dan arah kompas.\n• Perkiraan ketinggian sudut objek.\n• Kondisi cuaca dan pencahayaan.\n• Perangkat perekam yang digunakan.\n\nSimpan file asli tanpa penyuntingan."],
  ["catatan-pengamatan-fenomena-udara", "Catatan pengamatan fenomena udara", "Panduan", "2026-10-25",
   "Elemen informasi yang sebaiknya dicatat saat melakukan observasi dari lokasi aman.",
   "Gunakan daftar periksa sederhana: waktu, lokasi, arah, durasi, warna, bentuk, pola gerak, suara, dan kondisi sekitar. Selalu amati dari lokasi aman dan jangan memasuki area terlarang."],
  ["menilai-kualitas-bukti-visual", "Menilai kualitas bukti visual", "Metodologi", "2026-10-18",
   "Memahami resolusi, metadata, perspektif, kompresi, dan keterbatasan rekaman.",
   "Resolusi rendah, kompresi, zoom digital, dan lensa kotor dapat menciptakan artefak visual. Metadata dan rekaman asli membantu peneliti menilai seberapa andal sebuah bukti.\n\nSebisa mungkin rekam objek bersama latar referensi seperti pohon, bangunan, atau garis cakrawala."],
  ["apa-yang-dimaksud-uap", "Apa yang dimaksud dengan UAP?", "Edukasi", "2026-10-10",
   "Penjelasan istilah UAP dan alasan sebuah pengamatan bisa belum teridentifikasi.",
   "UAP (Unidentified Anomalous Phenomena) adalah istilah deskriptif untuk pengamatan yang belum dapat diidentifikasi dengan informasi yang tersedia. Istilah ini tidak menyiratkan asal tertentu."],
  ["menguji-penjelasan-umum", "Menguji kemungkinan penjelasan umum", "Metodologi", "2026-10-01",
   "Langkah awal membandingkan laporan dengan pesawat, satelit, balon, dan fenomena atmosfer.",
   "Langkah awal penelaahan adalah menyingkirkan penjelasan umum: pesawat, drone, satelit, balon, burung, dan fenomena optik. Penjelasan yang tidak dapat disingkirkan dicatat beserta tingkat ketidakpastiannya."],
  ["keselamatan-saat-observasi", "Keselamatan saat melakukan observasi", "Panduan", "2026-09-22",
   "Praktik aman ketika mendokumentasikan objek di langit dan lingkungan sekitar.",
   "Jangan memasuki area terlarang, jangan mengarahkan laser ke langit atau pesawat, dan jangan merekam sambil berkendara. Keselamatan pengamat lebih penting daripada dokumentasi."],
  ["uap-bukan-sinonim-pesawat-luar-angkasa", "UAP bukan sinonim pesawat luar angkasa", "Edukasi", "2026-09-15",
   "Membedakan istilah deskriptif dengan kesimpulan mengenai asal suatu objek.",
   "Menyebut sesuatu sebagai UAP hanya berarti belum teridentifikasi. Kesimpulan mengenai asal objek membutuhkan bukti tambahan dan analisis lintas disiplin."]
];

try {
  // ---- Admin ----
  const email = (process.env.ADMIN_EMAIL || "admin@bapfut.local").toLowerCase();
  let password = process.env.ADMIN_PASSWORD;
  const exists = (await query("SELECT 1 FROM admins WHERE lower(email) = $1", [email])).rowCount > 0;
  if (!exists) {
    let generated = false;
    if (!password) { password = crypto.randomBytes(9).toString("base64url"); generated = true; }
    if (password.length < 8) throw new Error("ADMIN_PASSWORD minimal 8 karakter.");
    await query("INSERT INTO admins (email, name, password_hash) VALUES ($1,$2,$3)",
      [email, process.env.ADMIN_NAME || "Administrator BAPFUT", await hashPassword(password)]);
    console.log(`✔ Admin dibuat: ${email}` + (generated ? `  |  kata sandi sementara: ${password}  (simpan & segera ganti!)` : ""));
  } else if (password && process.env.ADMIN_RESET === "1") {
    await query("UPDATE admins SET password_hash = $1 WHERE lower(email) = $2", [await hashPassword(password), email]);
    console.log(`✔ Kata sandi admin ${email} diperbarui.`);
  } else {
    console.log(`• Admin ${email} sudah ada (lewati).`);
  }

  // ---- Data contoh ----
  await tx(async c => {
    let added = 0;
    for (const [code, date, time, region, location, category, duration, status, pub, desc, summary] of CASES) {
      const r = await c.query(
        `INSERT INTO cases (code, reporter_name, reporter_email, observed_date, observed_time, region, location, category, duration,
                            description, status, is_public, public_summary, created_at)
         VALUES ($1,'Pelapor Contoh','contoh@bapfut.example',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, $2::date + time '09:00')
         ON CONFLICT (code) DO NOTHING`,
        [code, date, time, region, location, category, duration, desc, status, pub, summary]);
      added += r.rowCount;
    }
    // Lanjutkan nomor urut setelah kode contoh tertinggi
    await c.query(`SELECT setval('case_code_seq', GREATEST((SELECT coalesce(max(split_part(code,'-',3)::int),0) FROM cases), (SELECT last_value FROM case_code_seq)))`);
    let pubs = 0;
    for (const [slug, title, type, date, summary, body] of PUBS) {
      const r = await c.query(
        `INSERT INTO publications (slug, title, type, summary, body, published_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (slug) DO NOTHING`,
        [slug, title, type, summary, body, date]);
      pubs += r.rowCount;
    }
    console.log(`✔ Data contoh: ${added} kasus & ${pubs} publikasi baru ditambahkan.`);
  });
} catch (err) {
  console.error("✖ Seed gagal:", err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
