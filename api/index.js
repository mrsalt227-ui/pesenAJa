// PesenAja di Vercel — pintu masuk Serverless Function.
// vercel.json mengarahkan semua request /api/* ke file ini; logika HTTP-nya
// sama persis dengan server Node biasa (server/handler.mjs), jadi perilaku
// API di Vercel identik dengan di VPS/Docker.
//
// CATATAN DATA: filesystem serverless bersifat sementara — data runtime
// disimpan di /tmp (lihat server/db.mjs) dan bisa hilang saat instance
// Vercel di-restart / redeploy. Untuk operasional restoran harian, jalur
// produksi tetap VPS/Docker atau backend Supabase. Lihat PANDUAN-VERCEL.md.
import { handleRequest } from "../server/handler.mjs";

export default function handler(req, res) {
  return handleRequest(req, res);
}
