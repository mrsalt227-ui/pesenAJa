// PesenAja standalone — penyimpanan data server.
// Mode bawaan (tanpa setup apa pun): file JSON di data/db.json, ditulis ulang
// setiap ada perubahan. Cukup untuk 1 server / 1 restoran.
// Untuk skala produksi multi-instance, skema PostgreSQL yang setara ada di
// folder supabase/migrations/ (001–007) untuk proyek Supabase kamu.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// Di Vercel (serverless), filesystem proyek bersifat read-only & sementara —
// satu-satunya lokasi yang bisa ditulis adalah /tmp, jadi di sana db.json
// disimpan di /tmp/pesenaja/db.json. Isinya BISA HILANG saat instance
// di-restart/redeploy (lihat PANDUAN-VERCEL.md). Di luar Vercel, lokasi
// bawaan adalah data/db.json di folder proyek; bisa diganti lewat DATA_FILE.
export const DATA_FILE =
  process.env.DATA_FILE ||
  (process.env.VERCEL ? "/tmp/pesenaja/db.json" : join(here, "..", "data", "db.json"));

const emptyDb = () => ({
  settings: null,
  categories: [],
  products: [],
  tables: [],
  sessions: [],
  orders: [],
  orderItems: [],
  payments: [],
  employees: [],
  history: [],
});

let cache = null;

export function loadDb() {
  if (cache) return cache;
  if (existsSync(DATA_FILE)) {
    try {
      cache = { ...emptyDb(), ...JSON.parse(readFileSync(DATA_FILE, "utf8")) };
      return cache;
    } catch {
      // file rusak → mulai dari kosong daripada server gagal start
      cache = emptyDb();
      return cache;
    }
  }
  cache = emptyDb();
  return cache;
}

export function saveDb() {
  if (!cache) return;
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  writeFileSync(DATA_FILE, JSON.stringify(cache, null, 2));
}

export const uid = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
