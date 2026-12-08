import "dotenv/config";

const env = process.env;

export const config = {
  isProd: env.NODE_ENV === "production" || !!env.VERCEL,
  isVercel: !!env.VERCEL,
  port: Number(env.PORT) || 3000,
  // Integrasi Neon di Vercel otomatis mengisi DATABASE_URL / POSTGRES_URL
  databaseUrl: env.DATABASE_URL || env.POSTGRES_URL || env.POSTGRES_PRISMA_URL || "",
  jwtSecret: env.JWT_SECRET || "",
  blobToken: env.BLOB_READ_WRITE_TOKEN || "",
  uploads: {
    maxFiles: 3,
    maxFileBytes: 4 * 1024 * 1024,   // batas body Vercel Functions ±4,5 MB
    maxTotalBytes: 4 * 1024 * 1024,
    allowedTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"]
  }
};

if (!config.jwtSecret) {
  if (config.isProd) {
    console.error("[BAPFUT] JWT_SECRET belum diatur. Login admin dinonaktifkan sampai variabel ini diisi.");
  } else {
    config.jwtSecret = "dev-only-secret-ganti-di-produksi";
  }
}
