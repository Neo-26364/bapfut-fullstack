import express from "express";
import cookieParser from "cookie-parser";
import publicRoutes from "./routes/public.js";
import adminRoutes from "./routes/admin.js";
import { errorHandler } from "./lib/http.js";

/** Aplikasi Express untuk semua endpoint /api/*. Dipakai oleh server lokal dan Vercel Function. */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "200kb" }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(publicRoutes);
  api.use(adminRoutes);
  api.use((_req, res) => res.status(404).json({ error: "Endpoint API tidak ditemukan." }));

  app.use("/api", api);
  app.use(errorHandler);
  return app;
}

export default createApp();
