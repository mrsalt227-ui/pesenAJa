// PesenAja standalone — server Node biasa (lokal / VPS / Docker).
// Semua logika HTTP ada di server/handler.mjs (dipakai juga oleh
// Serverless Function Vercel di api/index.js).
import { createServer } from "node:http";
import { handleRequest } from "./handler.mjs";
import { STORAGE_MODE } from "./db.mjs";

const PORT = Number(process.env.PORT || 8787);

const server = createServer((req, res) => {
  handleRequest(req, res);
});

server.listen(PORT, () => {
  console.log(`PesenAja server jalan di http://localhost:${PORT} (payment: ${process.env.PAYMENT_MODE || "sandbox"}, penyimpanan: ${STORAGE_MODE === "supabase" ? "Supabase (permanen)" : "file data/db.json"})`);
});
