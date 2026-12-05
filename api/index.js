// PesenAja di Vercel — pintu masuk Serverless Function.
// vercel.json mengarahkan semua request /api/* ke file ini; logika HTTP-nya
// sama persis dengan server Node biasa (server/handler.mjs), jadi perilaku
// API di Vercel identik dengan di VPS/Docker.
//
// CATATAN DATA: filesystem serverless bersifat sementara — TANPA Supabase,
// data runtime disimpan di /tmp (lihat server/db.mjs) dan bisa hilang saat
// instance Vercel di-restart / redeploy. Sejak v1.3.0, isi env SUPABASE_URL
// + SUPABASE_SERVICE_ROLE_KEY di Vercel (dan jalankan migration 008 sekali)
// supaya data tersimpan PERMANEN di Supabase — token QR & pesanan tidak
// hilang lagi. Lihat PANDUAN-VERCEL.md bagian "Penyimpanan Permanen".
import { handleRequest } from "../server/handler.mjs";

export default function handler(req, res) {
  return handleRequest(req, res);
}
