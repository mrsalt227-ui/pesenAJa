// PesenAja standalone — penyimpanan data server (v1.4.0: dua mode).
//
// MODE SUPABASE (permanen — disarankan untuk operasional):
//   Bila env SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY terisi, SELURUH state
//   aplikasi disimpan sebagai satu dokumen JSON di tabel `app_state`
//   (migration 008) pada proyek Supabase kamu, diakses lewat PostgREST API
//   dengan service role key (server saja — key ini TIDAK PERNAH masuk
//   frontend). Data TIDAK hilang saat server/Vercel restart atau redeploy:
//   token QR meja tetap, pesanan & laporan tetap tersimpan.
//   Cara aktif: jalankan supabase/migrations/008_app_state.sql sekali di
//   SQL Editor, lalu isi dua env itu (di Vercel: Settings → Environment
//   Variables) dan redeploy. Lihat README.md & PANDUAN-VERCEL.md.
//
// MODE FILE (bawaan, tanpa setup apa pun):
//   File JSON di data/db.json, ditulis ulang setiap ada perubahan. Cukup
//   untuk 1 server / 1 restoran (VPS/Docker). Di Vercel file ini jatuh ke
//   /tmp yang SEMENTARA — bisa hilang saat restart/redeploy; karena itu di
//   Vercel aktifkan mode Supabase di atas.
//
// Catatan mode Supabase: state dibaca ulang dari Supabase di awal setiap
// request API dan ditulis kembali (upsert) setiap ada perubahan, dan
// handler menunggu tulisan selesai (flushDb) sebelum membalas — jadi
// balasan sukses = data sudah tersimpan permanen. Bila dua instance
// server menulis di detik yang sama persis, tulisan terakhir yang menang
// (dokumen tunggal) — aman untuk skala satu restoran.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// Di Vercel (serverless), filesystem proyek bersifat read-only & sementara —
// satu-satunya lokasi yang bisa ditulis adalah /tmp, jadi di sana db.json
// disimpan di /tmp/pesenaja/db.json. Isinya BISA HILANG saat instance
// di-restart/redeploy (lihat PANDUAN-VERCEL.md). Di luar Vercel, lokasi
// bawaan adalah data/db.json di folder proyek; bisa diganti lewat DATA_FILE.
// (Di Vercel, mode Supabase di atas adalah jalan keluar dari batas ini.)
export const DATA_FILE =
  process.env.DATA_FILE ||
  (process.env.VERCEL ? "/tmp/pesenaja/db.json" : join(here, "..", "data", "db.json"));

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
export const STORAGE_MODE = SUPABASE_URL && SUPABASE_KEY ? "supabase" : "file";
const STATE_ID = "pesenaja-main";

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
  serviceCalls: [],
  reviews: [],
});

let cache = null;

/* ---------- Mode file ---------- */
function loadFromFile() {
  if (existsSync(DATA_FILE)) {
    try {
      return { ...emptyDb(), ...JSON.parse(readFileSync(DATA_FILE, "utf8")) };
    } catch {
      // file rusak → mulai dari kosong daripada server gagal start
      return emptyDb();
    }
  }
  return emptyDb();
}

function saveToFile() {
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  writeFileSync(DATA_FILE, JSON.stringify(cache, null, 2));
}

/* ---------- Mode Supabase (PostgREST, service role) ---------- */
function sbHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "content-type": "application/json",
    ...extra,
  };
}

async function sbFetch(path, init = {}) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: sbHeaders(init.headers),
    });
  } catch {
    throw new Error(
      "Tidak bisa terhubung ke Supabase. Periksa SUPABASE_URL dan koneksi server.",
    );
  }
  if (res.status === 404) {
    throw new Error(
      "Tabel app_state belum ada di proyek Supabase kamu. Jalankan file supabase/migrations/008_app_state.sql sekali di Dashboard Supabase → SQL Editor, lalu coba lagi.",
    );
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Supabase menolak permintaan (${res.status}). Periksa SUPABASE_SERVICE_ROLE_KEY di pengaturan server. ${detail.slice(0, 160)}`,
    );
  }
  return res;
}

async function loadFromSupabase() {
  const res = await sbFetch(
    `app_state?id=eq.${STATE_ID}&select=data`,
    { method: "GET" },
  );
  const rows = await res.json().catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || row.data == null) return emptyDb();
  return { ...emptyDb(), ...row.data };
}

let pendingSave = null;
let saveDirty = false;

function scheduleSupabaseSave() {
  saveDirty = true;
  if (pendingSave) return pendingSave;
  pendingSave = (async () => {
    while (saveDirty) {
      saveDirty = false;
      const snapshot = JSON.stringify(cache);
      await sbFetch("app_state", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          id: STATE_ID,
          data: JSON.parse(snapshot),
          updated_at: new Date().toISOString(),
        }),
      });
    }
  })();
  // Kegagalan tulis dilaporkan lewat flushDb(); cegah unhandled rejection
  // bila tidak ada yang menunggu (mis. saveDb dari jalur non-handler).
  pendingSave.catch(() => {});
  return pendingSave;
}

/* ---------- API untuk actions.mjs & handler.mjs ---------- */

// Dipanggil handler sebelum menjalankan action apa pun.
// Mode file: muat dari disk (sekali, lalu cache).
// Mode Supabase: baca ulang state terbaru dari Supabase (murah — satu baris),
// supaya instance serverless yang baru bangun / instance lain tidak
// menyajikan data basi. Gagal baca saat cache sudah ada → pakai cache
// terakhir dan catat peringatan, jangan jatuhkan seluruh aplikasi.
export async function ensureDb() {
  if (STORAGE_MODE === "supabase") {
    try {
      cache = await loadFromSupabase();
    } catch (err) {
      if (cache) {
        console.warn(`[pesenaja] gagal menyegarkan data dari Supabase: ${err.message}`);
        return cache;
      }
      throw err;
    }
    return cache;
  }
  return loadDb();
}

export function loadDb() {
  if (cache) return cache;
  cache = loadFromFile();
  return cache;
}

export function saveDb() {
  if (!cache) return;
  if (STORAGE_MODE === "supabase") {
    scheduleSupabaseSave();
    return;
  }
  saveToFile();
}

// Dipanggil handler setelah action selesai: pastikan semua tulisan mode
// Supabase benar-benar terkirim sebelum respons dibalas. Mode file: no-op
// (saveDb sudah menulis sinkron).
export async function flushDb() {
  if (STORAGE_MODE !== "supabase") return;
  while (pendingSave) {
    const p = pendingSave;
    pendingSave = null;
    await p;
  }
}

export const uid = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
