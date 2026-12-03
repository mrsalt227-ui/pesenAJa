// PesenAja standalone — handler HTTP bersama (Node.js murni, tanpa framework).
// Dipakai oleh DUA pintu:
// - server/index.mjs  → server Node biasa (lokal / VPS / Docker)
// - api/index.js      → Serverless Function Vercel (lihat PANDUAN-VERCEL.md)
// Perilaku:
// - POST /api/<action>  → menjalankan action di server/actions.mjs (body JSON)
// - GET  /api/health    → cek server hidup
// - Selain itu          → menyajikan build frontend dari client/dist
//   (SPA fallback ke index.html supaya /#/pesan/<token> & refresh aman;
//   di Vercel bagian statis ini dilayani platform, handler hanya menangani /api)
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Actions } from "./actions.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, "..", "client", "dist");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".webp": "image/webp", ".ico": "image/x-icon",
};

function sendJson(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(raw);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error("Body JSON tidak valid.")); }
    });
    req.on("error", reject);
  });
}

export async function handleRequest(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, app: "PesenAja", mode: process.env.PAYMENT_MODE || "sandbox" });
    }
    if (req.method === "POST" && url.pathname.startsWith("/api/")) {
      const name = url.pathname.slice("/api/".length);
      const fn = Actions[name];
      if (!fn) return sendJson(res, 404, { error: `Action tidak dikenal: ${name}` });
      const args = await readBody(req);
      const result = await fn(args);
      return sendJson(res, 200, result ?? { ok: true });
    }
    // Static frontend
    if (!existsSync(DIST)) {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      return res.end("Frontend belum di-build. Jalankan: npm install && npm run build — atau npm run dev untuk mode pengembangan.");
    }
    let filePath = normalize(join(DIST, url.pathname));
    if (!filePath.startsWith(DIST) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
      filePath = join(DIST, "index.html"); // SPA fallback
    }
    res.writeHead(200, { "content-type": MIME[extname(filePath)] || "application/octet-stream" });
    return res.end(readFileSync(filePath));
  } catch (err) {
    return sendJson(res, 400, { error: err instanceof Error ? err.message : "Terjadi kesalahan." });
  }
}
